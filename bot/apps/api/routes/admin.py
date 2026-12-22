from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.deps import db_session, settings_dep
from shared.config import Settings
from shared.db.models import Activation, PhoneBan, Promocode, User
from shared.security.contact import mask_phone, normalize_phone
from shared.security.guard import require_miniapp_user
from shared.services.account import list_pending_recoveries, resolve_recovery
from shared.services.promo_admin import (
    create_promocode,
    list_pending_claims,
    list_promos,
    mark_credited,
    mark_rejected,
    set_promo_active,
)

router = APIRouter(prefix="/api/admin")


class AdminIn(BaseModel):
    init_data: str = Field(..., alias="initData")
    model_config = {"populate_by_name": True}


class TicketIn(AdminIn):
    ticket: str


class SearchIn(AdminIn):
    query: str


class BanIn(AdminIn):
    phone: str
    reason: str | None = None


class PromoToggleIn(AdminIn):
    code: str
    active: bool


class PromoCreateIn(AdminIn):
    code: str | None = None
    max_uses: int = 50
    reward_points: int = 300
    ttl_hours: int | None = None
    require_channel: bool = True
    only_new: bool = False
    strict_accounts: bool = False


class PromoPostIn(AdminIn):
    code: str


class RecoverResolveIn(AdminIn):
    request_id: int
    approve: bool


def _admin_or_403(init_data: str, settings: Settings):
    user = require_miniapp_user(init_data, settings)
    if user.id not in settings.admin_id_set:
        raise HTTPException(status_code=403, detail="Только для администратора")
    return user


@router.post("/claims")
async def admin_claims(
    body: AdminIn,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    _admin_or_403(body.init_data, settings)
    rows = await list_pending_claims(session, 30)
    items = []
    for act in rows:
        promo = await session.get(Promocode, act.promo_id)
        items.append(
            {
                "ticket": act.ticket,
                "phone": act.phone,
                "tg_id": act.tg_id,
                "reward_points": act.reward_points,
                "code": promo.code if promo else "?",
                "status": act.status.value,
            }
        )
    return {"ok": True, "items": items}


@router.post("/claims/credit")
async def admin_credit(
    body: TicketIn,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    admin = _admin_or_403(body.init_data, settings)
    act = await mark_credited(session, body.ticket, admin.id)
    if not act:
        raise HTTPException(status_code=404, detail="Заявка уже обработана или не найдена")
    return {"ok": True}


@router.post("/claims/reject")
async def admin_reject(
    body: TicketIn,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    admin = _admin_or_403(body.init_data, settings)
    act = await mark_rejected(session, body.ticket, admin.id)
    if not act:
        raise HTTPException(status_code=404, detail="Заявка уже обработана или не найдена")
    return {"ok": True}


@router.post("/search")
async def admin_search(
    body: SearchIn,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    _admin_or_403(body.init_data, settings)
    raw = body.query.strip()
    user = None
    phone = None
    if raw.isdigit() and len(raw) >= 5 and not raw.startswith("7") and len(raw) < 10:
        user = await session.get(User, int(raw))
    else:
        try:
            phone = normalize_phone(raw)
        except ValueError:
            if raw.isdigit():
                user = await session.get(User, int(raw))
            else:
                raise HTTPException(status_code=400, detail="Введи номер или Telegram ID") from None
        if phone:
            user = (await session.execute(select(User).where(User.phone == phone))).scalar_one_or_none()
    if user is None and phone is None:
        raise HTTPException(status_code=404, detail="Гость не найден")
    lookup_phone = user.phone if user else phone
    banned = bool(lookup_phone and await session.get(PhoneBan, lookup_phone))
    claims = []
    if user:
        rows = (
            await session.execute(
                select(Activation).where(Activation.tg_id == user.tg_id).order_by(Activation.id.desc()).limit(10)
            )
        ).scalars().all()
        claims = [
            {"ticket": a.ticket, "reward_points": a.reward_points, "status": a.status.value}
            for a in rows
        ]
    return {
        "ok": True,
        "found": user is not None,
        "tg_id": user.tg_id if user else None,
        "phone": lookup_phone,
        "phone_masked": mask_phone(lookup_phone) if lookup_phone else None,
        "username": user.username if user else None,
        "banned": banned,
        "claims": claims,
    }


@router.post("/bans")
async def admin_bans(
    body: AdminIn,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    _admin_or_403(body.init_data, settings)
    rows = (await session.execute(select(PhoneBan).order_by(PhoneBan.created_at.desc()).limit(50))).scalars().all()
    return {
        "ok": True,
        "items": [{"phone": r.phone, "reason": r.reason, "created_at": r.created_at.isoformat() if r.created_at else None} for r in rows],
    }


@router.post("/bans/add")
async def admin_ban_add(
    body: BanIn,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    admin = _admin_or_403(body.init_data, settings)
    try:
        phone = normalize_phone(body.phone)
    except ValueError as e:
        raise HTTPException(status_code=400, detail="Введи номер в формате +7XXXXXXXXXX") from e
    reason = (body.reason or "").strip()
    if len(reason) < 3:
        raise HTTPException(status_code=400, detail="Напиши причину бана")
    row = await session.get(PhoneBan, phone)
    if row is None:
        session.add(PhoneBan(phone=phone, reason=reason[:256], banned_by=admin.id))
        await session.commit()
    return {"ok": True, "phone": phone}


@router.post("/bans/remove")
async def admin_ban_remove(
    body: BanIn,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    _admin_or_403(body.init_data, settings)
    try:
        phone = normalize_phone(body.phone)
    except ValueError as e:
        raise HTTPException(status_code=400, detail="Введи номер в формате +7XXXXXXXXXX") from e
    row = await session.get(PhoneBan, phone)
    if row is not None:
        await session.delete(row)
        await session.commit()
    return {"ok": True}


@router.post("/promos")
async def admin_promos(
    body: AdminIn,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    _admin_or_403(body.init_data, settings)
    rows = await list_promos(session, 20)
    return {
        "ok": True,
        "items": [
            {
                "code": p.code,
                "reward_points": p.reward_points,
                "used_count": p.used_count,
                "max_uses": p.max_uses,
                "active": p.active,
            }
            for p in rows
        ],
    }


@router.post("/promos/toggle")
async def admin_promo_toggle(
    body: PromoToggleIn,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    admin = _admin_or_403(body.init_data, settings)
    ok = await set_promo_active(session, body.code, admin.id, active=body.active)
    if not ok:
        raise HTTPException(status_code=404, detail="Акция не найдена")
    return {"ok": True, "active": body.active}


@router.post("/promos/create")
async def admin_promo_create(
    body: PromoCreateIn,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    admin = _admin_or_403(body.init_data, settings)
    promo = await create_promocode(
        session,
        code=(body.code or "").strip() or None,
        max_uses=max(1, min(body.max_uses, 100_000)),
        reward_points=max(1, min(body.reward_points, 1_000_000)),
        created_by=admin.id,
        description=settings.promo_description,
        ttl_hours=body.ttl_hours,
        require_channel=body.require_channel,
        only_new=body.only_new,
        strict_accounts=body.strict_accounts,
    )
    return {
        "ok": True,
        "code": promo.code,
        "reward_points": promo.reward_points,
        "max_uses": promo.max_uses,
    }


@router.post("/promos/post")
async def admin_promo_post(
    body: PromoPostIn,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    _admin_or_403(body.init_data, settings)
    from apps.api.services_post import post_promo_to_channel

    try:
        message_id = await post_promo_to_channel(session, settings, body.code)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    return {"ok": True, "message_id": message_id}


@router.post("/recoveries")
async def admin_recoveries(
    body: AdminIn,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    _admin_or_403(body.init_data, settings)
    rows = await list_pending_recoveries(session, 20)
    return {
        "ok": True,
        "items": [
            {
                "id": r.id,
                "tg_id": r.tg_id,
                "phone": r.phone,
                "username": r.username,
            }
            for r in rows
        ],
    }


@router.post("/recoveries/resolve")
async def admin_recovery_resolve(
    body: RecoverResolveIn,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    admin = _admin_or_403(body.init_data, settings)
    req = await resolve_recovery(session, body.request_id, admin.id, approve=body.approve)
    if not req:
        raise HTTPException(status_code=404, detail="Заявка уже обработана или не найдена")
    if settings.bot_token:
        import httpx

        text = (
            "Администратор подтвердил вход. Открой Mini App с этого Telegram-аккаунта — "
            "кабинет доступен без повторной привязки номера."
            if body.approve
            else "Заявку на восстановление отклонили. Если это ошибка, подойди на стойку клуба."
        )
        try:
            async with httpx.AsyncClient(timeout=8) as client:
                await client.post(
                    f"https://api.telegram.org/bot{settings.bot_token}/sendMessage",
                    json={"chat_id": req.tg_id, "text": text},
                )
        except httpx.HTTPError:
            pass
    return {"ok": True}
