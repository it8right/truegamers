from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from apps.api.deps import settings_dep
from apps.api.schemas import SessionOut
from shared.config import Settings
from shared.security.init_data import InitDataError, parse_and_validate_init_data

router = APIRouter(prefix="/api")


class SessionIn(BaseModel):
    init_data: str = Field(..., alias="initData")
    model_config = {"populate_by_name": True}


@router.post("/session", response_model=SessionOut)
async def create_session(body: SessionIn, settings: Settings = Depends(settings_dep)):
    try:
        user = parse_and_validate_init_data(body.init_data, settings.bot_token)
    except InitDataError as e:
        raise HTTPException(status_code=401, detail=str(e)) from e
    return SessionOut(
        ok=True,
        tg_id=user.id,
        start_param=user.start_param,
        username=user.username,
    )