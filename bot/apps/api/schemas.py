from __future__ import annotations

from pydantic import BaseModel, Field


class ActivateIn(BaseModel):
    init_data: str = Field(..., alias="initData")
    code: str
    phone_number: str
    contact_user_id: int
    contact_hash: str
    device_hash: str | None = None

    model_config = {"populate_by_name": True}


class ActivateOut(BaseModel):
    ok: bool
    code: str
    message: str
    ticket: str | None = None
    reward_points: int | None = None
    status: str | None = None


class SessionOut(BaseModel):
    ok: bool
    tg_id: int
    start_param: str | None = None
    username: str | None = None