from __future__ import annotations

import hashlib
import hmac
import re


def normalize_phone(raw: str) -> str:
    digits = re.sub(r"\D+", "", raw or "")
    if digits.startswith("8") and len(digits) == 11:
        digits = "7" + digits[1:]
    if not digits.startswith("7") and len(digits) == 10:
        digits = "7" + digits
    if len(digits) < 11:
        raise ValueError("invalid phone")
    return "+" + digits


def verify_webapp_contact(
    *,
    bot_token: str,
    phone_number: str,
    contact_user_id: int,
    expected_tg_id: int,
    contact_hash: str,
) -> str:
    """Проверка hash контакта из Telegram.WebApp.requestContact."""
    if int(contact_user_id) != int(expected_tg_id):
        raise ValueError("contact user mismatch")

    secret = hashlib.sha256(bot_token.encode()).digest()
    candidates = (
        f"{phone_number}:{contact_user_id}",
        f"{phone_number}{contact_user_id}",
    )
    ok = any(
        hmac.compare_digest(
            hmac.new(secret, payload.encode(), hashlib.sha256).hexdigest(),
            contact_hash,
        )
        for payload in candidates
    )
    if not ok:
        raise ValueError("invalid contact hash")

    return normalize_phone(phone_number)