from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from apps.api.deps import db_session, settings_dep
from apps.api.schemas import SessionOut
from shared.config import Settings
from shared.security.guard import require_miniapp_user
from shared.services.account import get_user, session_payload

router = APIRouter(prefix="/api")


class SessionIn(BaseModel):
    init_data: str = Field(..., alias="initData")
    model_config = {"populate_by_name": True}


@router.post("/session", response_model=SessionOut)
async def create_session(
    body: SessionIn,
    session: AsyncSession = Depends(db_session),
    settings: Settings = Depends(settings_dep),
):
    user = require_miniapp_user(body.init_data, settings)
    db_user = await get_user(session, user.id)
    return SessionOut(**session_payload(user, db_user, is_admin=user.id in settings.admin_id_set))
