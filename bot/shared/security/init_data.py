from __future__ import annotations

import hashlib
import hmac
import json
import time
from dataclasses import dataclass
from urllib.parse import parse_qsl


@dataclass(frozen=True)
class InitDataUser:
    id: int
    username: str | None
    first_name: str | None
    last_name: str | None
    language_code: str | None
    is_premium: bool
    photo_url: str | None
    start_param: str | None


class InitDataError(ValueError):
    pass


def verify_webapp_signature(
    raw: str,
    bot_token: str,
    *,
    max_age_sec: int = 86400,
) -> dict[str, str]:
    """Проверка подписи Mini App: initData и сырой response от requestContact."""
    if not raw or not bot_token:
        raise InitDataError("missing initData or bot token")

    pairs = dict(parse_qsl(raw, keep_blank_values=True))
    received_hash = pairs.pop("hash", None)
    if not received_hash:
        raise InitDataError("hash missing")

    data_check = "\n".join(f"{k}={v}" for k, v in sorted(pairs.items()))
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    calculated = hmac.new(secret, data_check.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(calculated, received_hash):
        raise InitDataError("invalid hash")

    auth_date = int(pairs.get("auth_date", "0") or "0")
    if auth_date and max_age_sec and time.time() - auth_date > max_age_sec:
        raise InitDataError("initData expired")
    return pairs


def parse_and_validate_init_data(
    init_data: str,
    bot_token: str,
    *,
    max_age_sec: int = 86400,
) -> InitDataUser:
    pairs = verify_webapp_signature(init_data, bot_token, max_age_sec=max_age_sec)

    user_raw = pairs.get("user")
    if not user_raw:
        raise InitDataError("user missing")
    user = json.loads(user_raw)

    return InitDataUser(
        id=int(user["id"]),
        username=user.get("username"),
        first_name=user.get("first_name"),
        last_name=user.get("last_name"),
        language_code=user.get("language_code"),
        is_premium=bool(user.get("is_premium")),
        photo_url=user.get("photo_url"),
        start_param=pairs.get("start_param"),
    )