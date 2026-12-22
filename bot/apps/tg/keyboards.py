from __future__ import annotations

from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, WebAppInfo

from shared.config import Settings
from shared.db.models import Promocode


def bot_start_url(settings: Settings, code: str) -> str:
    return f"https://t.me/{settings.bot_username}?start=code_{code}"


def miniapp_open_url(settings: Settings, code: str | None = None) -> str:
    raw = settings.webapp_url
    if not code:
        return raw
    parts = urlsplit(raw)
    query = dict(parse_qsl(parts.query, keep_blank_values=True))
    query["code"] = code
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))


def channel_post_kb(settings: Settings, code: str) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="Забрать бонус",
                    url=bot_start_url(settings, code),
                )
            ]
        ]
    )


def admin_menu_kb() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="Создать промокод", callback_data="adm:create")],
            [InlineKeyboardButton(text="Активные промо", callback_data="adm:list")],
            [InlineKeyboardButton(text="Очередь LANGAME", callback_data="adm:claims")],
            [InlineKeyboardButton(text="Восстановления", callback_data="adm:recover")],
        ]
    )


def after_create_kb(code: str) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="Опубликовать в канал", callback_data=f"adm:post:{code}")],
            [InlineKeyboardButton(text="В меню", callback_data="adm:menu")],
        ]
    )


def claim_kb(ticket: str) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="Выдано в LANGAME", callback_data=f"adm:ok:{ticket}"),
                InlineKeyboardButton(text="Отклонить", callback_data=f"adm:no:{ticket}"),
            ]
        ]
    )


def recovery_kb(request_id: int) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="Подтвердить вход", callback_data=f"adm:rok:{request_id}"),
                InlineKeyboardButton(text="Отклонить", callback_data=f"adm:rno:{request_id}"),
            ]
        ]
    )


def promo_row_kb(promo: Promocode) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="Деактивировать" if promo.active else "Уже выкл",
                    callback_data=f"adm:off:{promo.code}" if promo.active else "adm:noop",
                ),
                InlineKeyboardButton(text="Пост", callback_data=f"adm:post:{promo.code}"),
            ]
        ]
    )


def user_start_kb(settings: Settings, code: str | None = None, *, registered: bool = False) -> InlineKeyboardMarkup | None:
    url = miniapp_open_url(settings, code)
    https = url.lower().startswith("https://")
    if not https:
        return None
    label = "Открыть кабинет" if registered else "Пройти регистрацию"
    if code and registered:
        label = "Забрать бонус"
    elif code:
        label = "Пройти регистрацию"
    return InlineKeyboardMarkup(
        inline_keyboard=[[InlineKeyboardButton(text=label, web_app=WebAppInfo(url=url))]]
    )
