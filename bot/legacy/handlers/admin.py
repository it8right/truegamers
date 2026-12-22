"""Команды для администратора клуба."""
from __future__ import annotations

from aiogram import Bot, Router
from aiogram.filters import Command
from aiogram.types import Message

import database as db
from config import config
from services.promo import create_and_post_promo

router = Router()


def is_admin(user_id: int) -> bool:
    # Если ADMIN_IDS не задан, команды доступны всем (удобно для первого запуска).
    return not config.admin_ids or user_id in config.admin_ids


@router.message(Command("promo", "post_now"))
async def cmd_promo(message: Message, bot: Bot) -> None:
    if not is_admin(message.from_user.id):
        await message.answer("⛔ Команда только для администратора.")
        return

    parts = message.text.split()
    limit = config.promo_limit
    if len(parts) > 1 and parts[1].isdigit():
        limit = max(1, min(int(parts[1]), 100_000))

    code, posted = await create_and_post_promo(bot, limit)
    if posted:
        await message.answer(
            f"✅ Промокод <code>{code}</code> создан и опубликован в канале. "
            f"Лимит активаций: {limit}."
        )
    else:
        await message.answer(
            f"⚠️ Промокод <code>{code}</code> создан, но не опубликован. "
            "Проверьте CHANNEL_ID и права бота в канале."
        )


@router.message(Command("stats"))
async def cmd_stats(message: Message) -> None:
    if not is_admin(message.from_user.id):
        await message.answer("⛔ Команда только для администратора.")
        return

    rows = await db.get_stats(15)
    if not rows:
        await message.answer("Промокодов пока нет. Создайте командой /promo.")
        return

    lines = ["📊 <b>Последние промокоды:</b>\n"]
    for row in rows:
        status = "активен" if row["active"] else "выключен"
        lines.append(
            f"<code>{row['code']}</code> — {row['used']}/{row['limit_activations']} "
            f"({status}), {row['created_at'][:16]}"
        )
    await message.answer("\n".join(lines))


@router.message(Command("activations"))
async def cmd_activations(message: Message) -> None:
    if not is_admin(message.from_user.id):
        await message.answer("⛔ Команда только для администратора.")
        return

    parts = message.text.split(maxsplit=1)
    if len(parts) < 2:
        await message.answer("Использование: /activations TG-XXXX-XXXX")
        return

    code = parts[1].strip().upper()
    rows = await db.get_activations(code)
    if not rows:
        await message.answer(f"По коду <code>{code}</code> активаций нет или код не найден.")
        return

    lines = [f"📋 <b>Активации кода <code>{code}</code>:</b>\n"]
    for row in rows:
        who = "@" + row["username"] if row["username"] else str(row["user_id"] or "—")
        lines.append(f"• {row['phone']} — {who} — {row['created_at'][:16]}")
    await message.answer("\n".join(lines[:30]))


@router.message(Command("stop"))
async def cmd_stop(message: Message) -> None:
    if not is_admin(message.from_user.id):
        await message.answer("⛔ Команда только для администратора.")
        return

    parts = message.text.split(maxsplit=1)
    if len(parts) < 2:
        await message.answer("Использование: /stop TG-XXXX-XXXX")
        return

    ok = await db.deactivate(parts[1])
    await message.answer(
        f"✅ Код <code>{parts[1].strip().upper()}</code> отключён."
        if ok else "❌ Код не найден."
    )


@router.message(Command("help_admin"))
async def cmd_help_admin(message: Message) -> None:
    if not is_admin(message.from_user.id):
        await message.answer("⛔ Команда только для администратора.")
        return
    await message.answer(
        "/promo [лимит] — создать промокод и постить в канал\n"
        "/stats — статистика по промокодам\n"
        "/activations TG-XXXX-XXXX — список активировавших\n"
        "/stop TG-XXXX-XXXX — отключить промокод\n"
        "Автопостинг настраивается переменной POST_INTERVAL_HOURS в .env"
    )
