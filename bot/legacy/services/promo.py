"""Генерация промокодов и публикация их в канале."""
from __future__ import annotations

import logging
import secrets

from aiogram import Bot
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup

import database as db
from config import config

log = logging.getLogger(__name__)

# Без похожих друг на друга символов (0/O, 1/I)
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def generate_code() -> str:
    raw = "".join(secrets.choice(ALPHABET) for _ in range(8))
    return f"TG-{raw[:4]}-{raw[4:]}"


def miniapp_link(code: str) -> str:
    """Прямая ссылка: по клику сразу открывается Mini App бота."""
    return f"https://t.me/{config.bot_username}?startapp=code_{code}"


def channel_keyboard(code: str) -> InlineKeyboardMarkup:
    # Кнопки в посте канала callback-запросы боту не присылают,
    # поэтому ведём пользователя сразу в Mini App через startapp.
    return InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text="🎟 Открыть приложение и активировать", url=miniapp_link(code))],
        [InlineKeyboardButton(
            text="ℹ️ Инструкция в боте",
            url=f"https://t.me/{config.bot_username}?start=code_{code}",
        )],
    ])


async def create_and_post_promo(bot: Bot, limit: int | None = None) -> tuple[str, bool]:
    """Создаёт промокод и пытается опубликовать его в канале.

    Возвращает (код, опубликовано_ли).
    """
    limit = limit or config.promo_limit
    code = generate_code()
    promo_id = await db.create_promo(code, limit)

    text = (
        "🎮 <b>TRUEGAMERS — промокод!</b>\n\n"
        f'🎟 Код: <a href="{miniapp_link(code)}"><code>{code}</code></a> — нажми, чтобы открыть приложение\n'
        f"⚡ Доступно активаций: {limit}\n\n"
        f"🎁 {config.promo_description}\n\n"
        "Как получить:\n"
        "1️⃣ Нажми на код или кнопку ниже — откроется Mini App\n"
        "2️⃣ Введи номер телефона и отправь\n"
        "3️⃣ Назови код администратору на стойке\n\n"
        "📍 Тюмень, ул. Заречная, 14"
    )

    posted = False
    try:
        if not config.channel_id:
            raise RuntimeError("CHANNEL_ID не задан в .env")
        message = await bot.send_message(
            chat_id=config.channel_id,
            text=text,
            reply_markup=channel_keyboard(code),
        )
        await db.set_message_id(promo_id, message.message_id)
        posted = True
    except Exception:
        log.exception("Не удалось опубликовать промокод в канале (код %s)", code)

    return code, posted
