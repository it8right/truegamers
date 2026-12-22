from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from shared.db.models import Activation, PhoneBan, RecoveryRequest, RecoveryStatus, User
from shared.security.contact import mask_phone
from shared.security.init_data import InitDataUser


async def get_user(session: AsyncSession, tg_id: int) -> User | None:
    return await session.get(User, tg_id)


async def register_phone(
    session: AsyncSession,
    user: InitDataUser,
    phone: str,
) -> User:
    if await session.get(PhoneBan, phone) is not None:
        raise ValueError("phone_banned")

    taken = (
        await session.execute(select(User).where(User.phone == phone, User.tg_id != user.id))
    ).scalar_one_or_none()
    if taken is not None:
        raise ValueError("phone_taken")

    db_user = await session.get(User, user.id)
    if db_user is None:
        db_user = User(
            tg_id=user.id,
            phone=phone,
            username=user.username,
            has_photo=bool(user.photo_url),
        )
        session.add(db_user)
    else:
        if db_user.phone and db_user.phone != phone:
            raise ValueError("phone_locked")
        db_user.phone = phone
        db_user.username = user.username
        db_user.has_photo = bool(user.photo_url)

    try:
        await session.commit()
    except IntegrityError as e:
        await session.rollback()
        raise ValueError("phone_taken") from e
    await session.refresh(db_user)
    return db_user


async def list_user_claims(session: AsyncSession, tg_id: int, limit: int = 20) -> list[Activation]:
    rows = await session.execute(
        select(Activation)
        .where(Activation.tg_id == tg_id)
        .order_by(Activation.created_at.desc())
        .limit(limit)
    )
    return list(rows.scalars().all())


async def create_recovery(
    session: AsyncSession,
    user: InitDataUser,
) -> tuple[RecoveryRequest, bool]:
    existing = (
        await session.execute(
            select(RecoveryRequest)
            .where(
                RecoveryRequest.tg_id == user.id,
                RecoveryRequest.status == RecoveryStatus.pending,
            )
            .limit(1)
        )
    ).scalar_one_or_none()
    if existing is not None:
        return existing, False

    db_user = await session.get(User, user.id)
    req = RecoveryRequest(
        tg_id=user.id,
        phone=db_user.phone if db_user else None,
        username=user.username,
        status=RecoveryStatus.pending,
    )
    session.add(req)
    await session.commit()
    await session.refresh(req)
    return req, True


async def list_pending_recoveries(session: AsyncSession, limit: int = 15) -> list[RecoveryRequest]:
    rows = await session.execute(
        select(RecoveryRequest)
        .where(RecoveryRequest.status == RecoveryStatus.pending)
        .order_by(RecoveryRequest.created_at.asc())
        .limit(limit)
    )
    return list(rows.scalars().all())


async def resolve_recovery(
    session: AsyncSession,
    request_id: int,
    admin_tg_id: int,
    *,
    approve: bool,
) -> RecoveryRequest | None:
    req = await session.get(RecoveryRequest, request_id)
    if req is None or req.status != RecoveryStatus.pending:
        return None
    req.status = RecoveryStatus.approved if approve else RecoveryStatus.rejected
    req.resolved_by = admin_tg_id
    req.resolved_at = datetime.now(timezone.utc)
    await session.commit()
    await session.refresh(req)
    return req


def session_payload(user: InitDataUser, db_user: User | None, *, is_admin: bool = False) -> dict:
    phone = db_user.phone if db_user else None
    return {
        "ok": True,
        "tg_id": user.id,
        "start_param": user.start_param,
        "username": user.username,
        "registered": bool(phone),
        "phone_masked": mask_phone(phone) if phone else None,
        "is_admin": is_admin,
    }


async def is_phone_banned(session: AsyncSession, phone: str) -> bool:
    return await session.get(PhoneBan, phone) is not None
