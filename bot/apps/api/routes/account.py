from __future__ import annotations

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.deps import db_session, settings_dep
from apps.api.schemas import ClaimItem, ClaimsOut, OfferIn, OfferOut, RecoverIn, RecoverOut, RegisterIn, SessionOut
from shared.config import Settings
from shared.db.models import Activation, Promocode
from shared.security.contact import normalize_phone
from shared.security.guard import rate_limit, require_miniapp_user, verify_guard
from shared.security.init_data import InitDataError, parse_and_validate_init_data
from shared.services.account import (
    create_recovery,
    get_user,
    list_user_claims,
    register_phone,
    session_payload,
)

router = APIRouter(prefix="/api")


class InitIn(BaseModel):
    init_data: str = Field(..., alias="initData")
    model_config = {"populate_by_name": True}


def _user_or_401(init_data: str, settings: Settings):
    return require_miniapp_user(init_data, settings)


def _client_ip(request: Request) -> str | None:
    return request.headers.get("x-forwarded-for", "").split(",")[0].strip() or (
        request.client.host if request.client else None
    )


@router.post("/register", response_model=SessionOut)
async def register(
    body: RegisterIn,
    request: Request,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    user = require_miniapp_user(body.init_data, settings)
    ip = _client_ip(request)
    await rate_limit(f"rl:reg:tg:{user.id}", 5, 600)
    if ip:
        await rate_limit(f"rl:reg:ip:{ip}", 20, 600)
    await verify_guard(
        settings=settings,
        user=user,
        token=body.guard_token,
        answer=body.guard_answer,
        honeypot=body.honeypot,
    )
    if not body.device_hash:
        raise HTTPException(status_code=400, detail="Не удалось проверить устройство")
    if not body.accepted_rules:
        raise HTTPException(
            status_code=400,
            detail="Нужно принять правила: любые виды абуза строго запрещены и ведут к бану",
        )
    try:
        phone = normalize_phone(body.phone)
    except ValueError as e:
        raise HTTPException(status_code=400, detail="Введи номер в формате +7XXXXXXXXXX") from e

    try:
        db_user = await register_phone(session, user, phone)
    except ValueError as e:
        code = str(e)
        if code == "phone_taken":
            raise HTTPException(
                status_code=409,
                detail="Этот номер уже привязан к другому Telegram-аккаунту",
            ) from e
        if code == "phone_locked":
            raise HTTPException(
                status_code=409,
                detail="Номер уже закреплён. Сменить его может только администратор",
            ) from e
        if code == "phone_banned":
            raise HTTPException(
                status_code=403,
                detail="Этот номер заблокирован. Обратись к администратору клуба",
            ) from e
        raise HTTPException(status_code=400, detail=code) from e
    return SessionOut(**session_payload(user, db_user, is_admin=user.id in settings.admin_id_set))


@router.post("/offer", response_model=OfferOut)
async def offer(
    body: OfferIn,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    user = _user_or_401(body.init_data, settings)
    promo = (
        await session.execute(select(Promocode).where(Promocode.code == body.code.strip().upper()))
    ).scalar_one_or_none()
    if promo is None:
        return OfferOut(ok=False, available=False, message="Акция не найдена")
    if not promo.active:
        return OfferOut(ok=False, reward_points=promo.reward_points, available=False, message="Акция выключена")
    if promo.expires_at and promo.expires_at < datetime.now(timezone.utc):
        return OfferOut(ok=False, reward_points=promo.reward_points, available=False, message="Срок акции истёк")
    if promo.used_count >= promo.max_uses:
        return OfferOut(ok=False, reward_points=promo.reward_points, available=False, message="Активации закончились")
    existing = (
        await session.execute(
            select(Activation.id).where(Activation.promo_id == promo.id, Activation.tg_id == user.id).limit(1)
        )
    ).scalar_one_or_none()
    if existing is not None:
        return OfferOut(
            ok=False,
            reward_points=promo.reward_points,
            available=False,
            message="Этот бонус уже закреплён за аккаунтом",
        )
    return OfferOut(ok=True, reward_points=promo.reward_points, available=True)


@router.post("/claims", response_model=ClaimsOut)
async def my_claims(
    body: InitIn,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    user = _user_or_401(body.init_data, settings)
    rows = await list_user_claims(session, user.id)
    items: list[ClaimItem] = []
    for act in rows:
        items.append(
            ClaimItem(
                ticket=act.ticket,
                reward_points=act.reward_points,
                status=act.status.value if hasattr(act.status, "value") else str(act.status),
                created_at=act.created_at.isoformat() if act.created_at else None,
            )
        )
    return ClaimsOut(ok=True, items=items)


@router.post("/recover", response_model=RecoverOut)
async def recover(
    body: RecoverIn,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    user = require_miniapp_user(body.init_data, settings)
    await rate_limit(f"rl:recover:{user.id}", 3, 3600)
    await verify_guard(
        settings=settings,
        user=user,
        token=body.guard_token,
        answer=body.guard_answer,
        honeypot=body.honeypot,
    )
    db_user = await get_user(session, user.id)
    req, created = await create_recovery(session, user)
    if created:
        await _notify_admins(settings, req.id, user.id, user.username, db_user.phone if db_user else None)
    if db_user and db_user.phone:
        message = (
            "Заявка отправлена администратору. Он сверит тебя на стойке и подтвердит вход "
            "в этот Telegram-аккаунт."
        )
    else:
        message = (
            "Заявка отправлена. Для регистрации укажи номер аккаунта LANGAME. "
            "Администратор подскажет, что делать на стойке."
        )
    return RecoverOut(ok=True, message=message, request_id=req.id)


async def _notify_admins(
    settings: Settings,
    request_id: int,
    tg_id: int,
    username: str | None,
    phone: str | None,
) -> None:
    if not settings.bot_token or not settings.admin_id_set:
        return
    name = f"@{username}" if username else "без username"
    text = (
        f"Восстановление <code>{request_id}</code>\n"
        f"tg: <code>{tg_id}</code> · {name}\n"
        f"Тел: <code>{phone or 'номер ещё не привязан'}</code>\n"
        "Открой Mini App → Админка → Вход"
    )
    async with httpx.AsyncClient(timeout=8) as client:
        for admin_id in settings.admin_id_set:
            try:
                await client.post(
                    f"https://api.telegram.org/bot{settings.bot_token}/sendMessage",
                    json={"chat_id": admin_id, "text": text, "parse_mode": "HTML"},
                )
            except httpx.HTTPError:
                pass
