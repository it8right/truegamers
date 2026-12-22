from __future__ import annotations

import json
import re

from shared.security.init_data import InitDataError, verify_webapp_signature


def normalize_phone(raw: str) -> str:
    digits = re.sub(r"\D+", "", raw or "")
    if digits.startswith("8") and len(digits) == 11:
        digits = "7" + digits[1:]
    if not digits.startswith("7") and len(digits) == 10:
        digits = "7" + digits
    if len(digits) < 11:
        raise ValueError("invalid phone")
    return "+" + digits


def mask_phone(phone: str) -> str:
    digits = re.sub(r"\D+", "", phone or "")
    if len(digits) < 4:
        return "номер скрыт"
    return f"+{digits[0]} *** ***-{digits[-4:-2]}-{digits[-2:]}"


def verify_webapp_contact(
    *,
    bot_token: str,
    contact_response: str,
    expected_tg_id: int,
) -> str:
    """Проверка сырого response из Telegram.WebApp.requestContact."""
    try:
        pairs = verify_webapp_signature(contact_response, bot_token)
    except InitDataError as e:
        raise ValueError("invalid contact hash") from e

    raw_contact = pairs.get("contact")
    if not raw_contact:
        raise ValueError("contact missing")
    try:
        contact = json.loads(raw_contact)
    except json.JSONDecodeError as e:
        raise ValueError("contact missing") from e

    contact_user_id = contact.get("user_id")
    if contact_user_id is None or int(contact_user_id) != int(expected_tg_id):
        raise ValueError("contact user mismatch")

    phone = contact.get("phone_number")
    if not phone:
        raise ValueError("invalid phone")
    return normalize_phone(str(phone))
