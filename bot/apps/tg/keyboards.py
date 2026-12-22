from __future__ import annotations

from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, WebAppInfo

from shared.config import Settings
from shared.db.models import Promocode


def miniapp_url(settings: Settings, code: str) -> str:
    # Prefer direct Mini App deep link
    return f"https://t.me/{settings.bot_username}/{settings.miniapp_short_name}?startapp={code}"


def channel_post_kb(settings: Settings, code: str) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="Забрать бонус",
                    url=miniapp_url(settings, code),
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


def user_start_kb(settings: Settings, code: str | None = None) -> InlineKeyboardMarkup | None:
    url = settings.webapp_url
    https = url.lower().startswith("https://")
    if code:
        link = miniapp_url(settings, code)
        return InlineKeyboardMarkup(
            inline_keyboard=[[InlineKeyboardButton(text="Открыть Mini App", url=link)]]
        )
    if not https:
        return None
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="Открыть Mini App", web_app=WebAppInfo(url=url))]
        ]
    )