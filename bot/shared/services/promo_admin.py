from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from shared.db.models import Activation, ActivationStatus, AdminAction, Promocode

ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def generate_code() -> str:
    raw = "".join(secrets.choice(ALPHABET) for _ in range(8))
    return f"TG-{raw[:4]}-{raw[4:]}"


async def create_promocode(
    session: AsyncSession,
    *,
    code: str | None,
    max_uses: int,
    reward_points: int,
    created_by: int,
    description: str | None = None,
    ttl_hours: int | None = None,
    require_channel: bool = True,
    only_new: bool = False,
    strict_accounts: bool = False,
    campaign_id: str | None = None,
) -> Promocode:
    expires_at = None
    if ttl_hours and ttl_hours > 0:
        expires_at = datetime.now(timezone.utc) + timedelta(hours=ttl_hours)

    promo = Promocode(
        code=(code or generate_code()).strip().upper(),
        campaign_id=campaign_id,
        reward_points=reward_points,
        max_uses=max_uses,
        used_count=0,
        expires_at=expires_at,
        require_channel=require_channel,
        only_new=only_new,
        strict_accounts=strict_accounts,
        active=True,
        description=description,
        created_by=created_by,
    )
    session.add(promo)
    session.add(
        AdminAction(
            admin_tg_id=created_by,
            action="create_promo",
            payload=promo.code,
        )
    )
    await session.commit()
    await session.refresh(promo)
    return promo


async def list_promos(session: AsyncSession, limit: int = 20) -> list[Promocode]:
    q = await session.execute(
        select(Promocode).order_by(Promocode.id.desc()).limit(limit)
    )
    return list(q.scalars().all())


async def deactivate_promo(session: AsyncSession, code: str, admin_id: int) -> bool:
    return await set_promo_active(session, code, admin_id, active=False)


async def set_promo_active(session: AsyncSession, code: str, admin_id: int, *, active: bool) -> bool:
    promo = (
        await session.execute(select(Promocode).where(Promocode.code == code.strip().upper()))
    ).scalar_one_or_none()
    if not promo:
        return False
    promo.active = active
    session.add(
        AdminAction(
            admin_tg_id=admin_id,
            action="activate" if active else "deactivate",
            payload=promo.code,
        )
    )
    await session.commit()
    return True


async def list_pending_claims(session: AsyncSession, limit: int = 20) -> list[Activation]:
    q = await session.execute(
        select(Activation)
        .where(Activation.status == ActivationStatus.pending)
        .order_by(Activation.id.asc())
        .limit(limit)
    )
    return list(q.scalars().all())


async def mark_credited(session: AsyncSession, ticket: str, admin_id: int) -> Activation | None:
    act = (
        await session.execute(select(Activation).where(Activation.ticket == ticket.upper()))
    ).scalar_one_or_none()
    if not act or act.status != ActivationStatus.pending:
        return None
    act.status = ActivationStatus.credited
    act.credited_by = admin_id
    act.credited_at = datetime.now(timezone.utc)
    session.add(
        AdminAction(admin_tg_id=admin_id, action="credit", payload=f"{ticket}:{act.phone}")
    )
    await session.commit()
    await session.refresh(act)
    return act


async def mark_rejected(
    session: AsyncSession, ticket: str, admin_id: int, reason: str = "rejected"
) -> Activation | None:
    act = (
        await session.execute(select(Activation).where(Activation.ticket == ticket.upper()))
    ).scalar_one_or_none()
    if not act or act.status != ActivationStatus.pending:
        return None
    act.status = ActivationStatus.rejected
    act.reject_reason = reason[:256]
    # возвращаем слот активации
    promo = await session.get(Promocode, act.promo_id)
    if promo and promo.used_count > 0:
        promo.used_count -= 1
    session.add(AdminAction(admin_tg_id=admin_id, action="reject", payload=ticket))
    await session.commit()
    await session.refresh(act)
    return act