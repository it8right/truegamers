from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.deps import db_session, settings_dep
from apps.api.schemas import ActivateIn, ActivateOut
from shared.config import Settings
from shared.services.account import get_user
from shared.services.activate import activate_promo
from shared.services.channel import is_channel_member
from shared.security.guard import rate_limit, require_miniapp_user, verify_guard

router = APIRouter(prefix="/api")


@router.post("/activate", response_model=ActivateOut)
async def activate(
    body: ActivateIn,
    request: Request,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    user = require_miniapp_user(body.init_data, settings)
    await rate_limit(f"rl:act:tg:{user.id}", 8, 600)
    await verify_guard(
        settings=settings,
        user=user,
        token=body.guard_token,
        answer=body.guard_answer,
        honeypot=body.honeypot,
    )
    if not body.device_hash:
        raise HTTPException(status_code=400, detail="Не удалось проверить устройство")

    db_user = await get_user(session, user.id)
    if db_user is None or not db_user.phone:
        raise HTTPException(status_code=403, detail="Сначала пройди регистрацию в Mini App")

    ip = request.headers.get("x-forwarded-for", "").split(",")[0].strip() or (
        request.client.host if request.client else None
    )
    ua = request.headers.get("user-agent")
    member_ok = await is_channel_member(settings, user.id)

    result = await activate_promo(
        session,
        settings=settings,
        user=user,
        code=body.code,
        phone=db_user.phone,
        device_hash=body.device_hash,
        ip=ip,
        user_agent=ua,
        channel_member_ok=member_ok,
    )
    return ActivateOut(
        ok=result.ok,
        code=result.code,
        message=result.message,
        ticket=result.ticket,
        reward_points=result.reward_points,
        status=result.status,
    )
