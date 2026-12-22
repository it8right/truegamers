from __future__ import annotations

from pydantic import BaseModel, Field


class GuardFields(BaseModel):
    guard_token: str | None = Field(None, alias="guardToken")
    guard_answer: str | None = Field(None, alias="guardAnswer")
    honeypot: str | None = None


class ActivateIn(GuardFields):
    init_data: str = Field(..., alias="initData")
    code: str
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
    registered: bool = False
    phone_masked: str | None = None
    is_admin: bool = False


class RegisterIn(GuardFields):
    init_data: str = Field(..., alias="initData")
    phone: str
    accepted_rules: bool = Field(False, alias="acceptedRules")
    device_hash: str | None = Field(None, alias="deviceHash")

    model_config = {"populate_by_name": True}


class ClaimItem(BaseModel):
    ticket: str
    reward_points: int
    status: str
    created_at: str | None = None


class OfferIn(BaseModel):
    init_data: str = Field(..., alias="initData")
    code: str

    model_config = {"populate_by_name": True}


class OfferOut(BaseModel):
    ok: bool
    reward_points: int | None = None
    available: bool = False
    message: str | None = None


class ClaimsOut(BaseModel):
    ok: bool
    items: list[ClaimItem]


class RecoverIn(GuardFields):
    init_data: str = Field(..., alias="initData")
    model_config = {"populate_by_name": True}


class RecoverOut(BaseModel):
    ok: bool
    message: str
    request_id: int | None = None
