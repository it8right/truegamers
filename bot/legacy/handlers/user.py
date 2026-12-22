"""Пользовательские команды и приём данных из Mini App."""
from __future__ import annotations

import json
import re
from urllib.parse import quote

from aiogram import Bot, F, Router
from aiogram.filters import CommandStart
from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    Message,
    WebAppInfo,
)

import database as db
from config import config

router = Router()


def miniapp_keyboard(code: str | None) -> InlineKeyboardMarkup:
    url = config.webapp_url
    if code:
        separator = "&" if "?" in url else "?"
        url = f"{url}{separator}code={quote(code)}"
    return InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(
            text="📲 Открыть приложение и активировать",
            web_app=WebAppInfo(url=url),
        )
    ]])


def normalize_phone(raw: str) -> str | None:
    digits = re.sub(r"\D", "", raw or "")
    if len(digits) == 11 and digits[0] in "78":
        digits = "7" + digits[1:]
    elif len(digits) == 10:
        digits = "7" + digits
    if len(digits) != 11 or not digits.startswith("7"):
        return None
    return "+" + digits


def mask_phone(phone: str) -> str:
    return f"{phone[:2]} {phone[2:5]} *** ** {phone[-2:]}"


@router.message(CommandStart())
async def cmd_start(message: Message) -> None:
    parts = message.text.split(maxsplit=1)
    payload = parts[1] if len(parts) > 1 else ""

    promo = None
    code = None
    if payload.startswith("code_"):
        candidate = payload[len("code_"):].strip().upper()
        promo = await db.get_promo(candidate)
        code = promo["code"] if promo else candidate
    else:
        promo = await db.get_latest_active_promo()
        code = promo["code"] if promo else None

    channel = f"https://t.me/{config.bot_username}"
    if promo:
        left = max(0, promo["limit_activations"] - promo["used"])
        text = (
            "🎮 <b>Добро пожаловать в TrueGamers!</b>\n\n"
            "📍 Тюмень, ул. Заречная, 14\n\n"
            f"🎟 Ваш промокод: <code>{promo['code']}</code>\n"
            f"⚡ Осталось активаций: {left} из {promo['limit_activations']}\n\n"
            "Нажмите кнопку ниже, введите номер телефона — и код закрепится за вами. "
            "После этого назовите код администратору на стойке."
        )
    else:
        text = (
            "🎮 <b>Добро пожаловать в TrueGamers!</b>\n\n"
            "📍 Тюмень, ул. Заречная, 14\n\n"
            "Сейчас активных промокодов нет. Загляните в наш канал — "
            "мы публикуем новые коды регулярно.\n\n"
            f"👉 {channel}\n\n"
            "Если у вас уже есть код, откройте приложение и введите его вручную."
        )

    await message.answer(text, reply_markup=miniapp_keyboard(code))


@router.message(F.web_app_data)
async def on_webapp_data(message: Message) -> None:
    raw = message.web_app_data.data if message.web_app_data else ""
    try:
        data = json.loads(raw)
    except (TypeError, json.JSONDecodeError):
        await message.answer("❌ Не удалось прочитать данные приложения. Попробуйте ещё раз.")
        return

    code = str(data.get("code", "")).strip().upper()
    phone = normalize_phone(str(data.get("phone", "")))

    if not code:
        await message.answer("❌ Укажите промокод.")
        return
    if not phone:
        await message.answer("❌ Номер телефона не выглядит правильным. Введите его ещё раз.")
        return

    status, promo = await db.activate(
        code, phone, message.from_user.id, message.from_user.username
    )

    if status == "ok":
        left = max(0, promo["limit_activations"] - promo["used"])
        await message.answer(
            "✅ <b>Промокод активирован!</b>\n\n"
            f"🎟 Код: <code>{promo['code']}</code>\n"
            f"📱 Номер: {mask_phone(phone)}\n"
            f"⚡ Осталось активаций: {left}\n\n"
            "Покажите этот код администратору на стойке клуба. "
            "📍 Тюмень, ул. Заречная, 14"
        )
    elif status == "duplicate":
        await message.answer(
            "⚠️ Этот номер уже активировал данный промокод. "
            "Попробуйте другой код из канала."
        )
    elif status == "full":
        await message.answer(
            "😔 Все активации по этому коду уже использованы. "
            "Следите за каналом — скоро будет новый промокод."
        )
    elif status == "not_found":
        await message.answer(
            "❌ Промокод не найден. Проверьте, что вы скопировали его целиком.")
    else:
        await message.answer("❌ Этот промокод больше не активен.")


@router.message(F.text == "ℹ️ О клубе")
async def about_club(message: Message, bot: Bot) -> None:
    await message.answer(
        "🎮 <b>TrueGamers</b> — компьютерный клуб в Тюмени.\n\n"
        "📍 Адрес: г. Тюмень, ул. Заречная, 14\n"
        "🕒 Режим работы и цены — уточняйте у администратора.\n\n"
        "Хотите промокод? Нажмите /start."
    )
