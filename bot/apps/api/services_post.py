from __future__ import annotations

import json
from pathlib import Path

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from apps.tg.keyboards import bot_start_url
from shared.config import Settings
from shared.db.models import Promocode


async def post_promo_to_channel(session: AsyncSession, settings: Settings, code: str) -> int:
    if not settings.channel_id:
        raise ValueError("CHANNEL_ID не задан")
    if not settings.bot_token:
        raise ValueError("BOT_TOKEN не задан")
    promo = (
        await session.execute(select(Promocode).where(Promocode.code == code.strip().upper()))
    ).scalar_one_or_none()
    if promo is None:
        raise ValueError("Акция не найдена")

    caption = (
        "<b>TRUEGAMERS — бонус!</b>\n\n"
        f"Баллы: <b>{promo.reward_points}</b>\n"
        f"Осталось активаций: {promo.max_uses - promo.used_count}\n\n"
        f"{promo.description or settings.promo_description}\n\n"
        "1) Жми кнопку — откроется Mini App\n"
        "2) Зарегистрируйся номером аккаунта LANGAME\n"
        "3) Покажи номер заявки админу на стойке\n\n"
        "📍 Тюмень, Заречный проезд, 14"
    )
    photo = Path(__file__).resolve().parents[2] / "assets" / "channel-card.png"
    markup = {
        "inline_keyboard": [[{"text": "Забрать бонус", "url": bot_start_url(settings, promo.code)}]]
    }
    async with httpx.AsyncClient(timeout=20) as client:
        with photo.open("rb") as fh:
            res = await client.post(
                f"https://api.telegram.org/bot{settings.bot_token}/sendPhoto",
                data={
                    "chat_id": settings.channel_id,
                    "caption": caption,
                    "parse_mode": "HTML",
                    "reply_markup": json.dumps(markup, ensure_ascii=False),
                },
                files={"photo": ("channel-card.png", fh, "image/png")},
            )
    payload = res.json()
    if not payload.get("ok"):
        raise ValueError(payload.get("description") or "Не удалось опубликовать пост")
    message_id = int(payload["result"]["message_id"])
    promo.channel_message_id = message_id
    await session.commit()
    return message_id
