from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from apps.api.deps import settings_dep
from shared.config import Settings
from shared.security.guard import issue_challenge, require_miniapp_user

router = APIRouter(prefix="/api")


class GuardIn(BaseModel):
    init_data: str = Field(..., alias="initData")
    model_config = {"populate_by_name": True}


@router.post("/guard")
async def create_guard(body: GuardIn, settings: Settings = Depends(settings_dep)):
    user = require_miniapp_user(body.init_data, settings)
    return await issue_challenge(user, settings)
