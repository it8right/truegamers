from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.deps import db_session, settings_dep
from apps.api.schemas import ActivateIn, ActivateOut
from shared.config import Settings
from shared.security.contact import verify_webapp_contact
from shared.security.init_data import InitDataError, parse_and_validate_init_data
from shared.services.activate import activate_promo
from shared.services.channel import is_channel_member

router = APIRouter(prefix="/api")


@router.post("/activate", response_model=ActivateOut)
async def activate(
    body: ActivateIn,
    request: Request,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    try:
        user = parse_and_validate_init_data(body.init_data, settings.bot_token)
    except InitDataError as e:
        raise HTTPException(status_code=401, detail=str(e)) from e

    try:
        phone = verify_webapp_contact(
            bot_token=settings.bot_token,
            phone_number=body.phone_number,
            contact_user_id=body.contact_user_id,
            expected_tg_id=user.id,
            contact_hash=body.contact_hash,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e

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
        phone=phone,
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