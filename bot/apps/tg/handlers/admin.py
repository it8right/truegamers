from __future__ import annotations

from aiogram import Bot, F, Router
from aiogram.filters import Command
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, Message

from apps.tg.keyboards import (
    after_create_kb,
    admin_menu_kb,
    channel_post_kb,
    promo_row_kb,
)
from apps.tg.states import CreatePromo
from shared.config import get_settings
from shared.db.session import get_session_factory
from shared.services.promo_admin import create_promocode, deactivate_promo, list_promos

router = Router()


def _is_admin(uid: int) -> bool:
    ids = get_settings().admin_id_set
    return (not ids) or (uid in ids)


@router.message(Command("admin"))
async def cmd_admin(message: Message, state: FSMContext) -> None:
    if not _is_admin(message.from_user.id):
        await message.answer("⛔ Только для администраторов")
        return
    await state.clear()
    await message.answer("Админ-панель TrueGamers", reply_markup=admin_menu_kb())


@router.callback_query(F.data == "adm:menu")
async def cb_menu(cq: CallbackQuery, state: FSMContext) -> None:
    if not _is_admin(cq.from_user.id):
        return
    await state.clear()
    await cq.message.edit_text("Админ-панель TrueGamers", reply_markup=admin_menu_kb())
    await cq.answer()


@router.callback_query(F.data == "adm:create")
async def cb_create(cq: CallbackQuery, state: FSMContext) -> None:
    if not _is_admin(cq.from_user.id):
        return
    await state.set_state(CreatePromo.code)
    await cq.message.edit_text(
        "Введи код (например CYBER2026) или отправь <code>-</code> для автогенерации"
    )
    await cq.answer()


@router.message(CreatePromo.code)
async def st_code(message: Message, state: FSMContext) -> None:
    if not _is_admin(message.from_user.id):
        return
    raw = message.text.strip()
    await state.update_data(code=None if raw == "-" else raw.upper())
    await state.set_state(CreatePromo.max_uses)
    await message.answer(f"Лимит активаций? (по умолчанию {get_settings().default_promo_limit})")


@router.message(CreatePromo.max_uses)
async def st_uses(message: Message, state: FSMContext) -> None:
    if not _is_admin(message.from_user.id):
        return
    settings = get_settings()
    text = message.text.strip()
    limit = settings.default_promo_limit if text == "-" else int(text)
    await state.update_data(max_uses=max(1, min(limit, 100_000)))
    await state.set_state(CreatePromo.reward)
    await message.answer(f"Сколько баллов начислить? (по умолчанию {settings.default_reward_points})")


@router.message(CreatePromo.reward)
async def st_reward(message: Message, state: FSMContext) -> None:
    if not _is_admin(message.from_user.id):
        return
    settings = get_settings()
    text = message.text.strip()
    pts = settings.default_reward_points if text == "-" else int(text)
    await state.update_data(reward=max(1, min(pts, 1_000_000)))
    await state.set_state(CreatePromo.ttl)
    await message.answer("TTL в часах? (число или <code>-</code> без срока)")


@router.message(CreatePromo.ttl)
async def st_ttl(message: Message, state: FSMContext) -> None:
    if not _is_admin(message.from_user.id):
        return
    text = message.text.strip()
    ttl = None if text == "-" else max(1, int(text))
    await state.update_data(ttl_hours=ttl)
    await state.set_state(CreatePromo.flags)
    await message.answer(
        "Флаги одной строкой:\n"
        "<code>channel</code> — нужна подписка\n"
        "<code>new</code> — только новые\n"
        "<code>strict</code> — жёсткая проверка аккаунта\n"
        "Пример: <code>channel</code> или <code>channel new</code> или <code>-</code>"
    )


@router.message(CreatePromo.flags)
async def st_flags(message: Message, state: FSMContext) -> None:
    if not _is_admin(message.from_user.id):
        return
    text = (message.text or "").lower()
    flags = set(text.split()) if text != "-" else {"channel"}
    data = await state.get_data()
    await state.update_data(
        require_channel="channel" in flags or text == "-",
        only_new="new" in flags,
        strict_accounts="strict" in flags,
    )
    data = await state.get_data()
    await state.set_state(CreatePromo.confirm)
    await message.answer(
        "Подтверди создание:\n"
        f"Код: <code>{data.get('code') or 'AUTO'}</code>\n"
        f"Лимит: {data['max_uses']}\n"
        f"Баллы: {data['reward']}\n"
        f"TTL: {data.get('ttl_hours') or '∞'}\n"
        f"channel={data['require_channel']} new={data['only_new']} strict={data['strict_accounts']}\n\n"
        "Отправь <b>ok</b> или /admin для отмены"
    )


@router.message(CreatePromo.confirm, F.text.lower() == "ok")
async def st_confirm(message: Message, state: FSMContext) -> None:
    if not _is_admin(message.from_user.id):
        return
    data = await state.get_data()
    settings = get_settings()
    factory = get_session_factory()
    async with factory() as session:
        promo = await create_promocode(
            session,
            code=data.get("code"),
            max_uses=data["max_uses"],
            reward_points=data["reward"],
            created_by=message.from_user.id,
            description=settings.promo_description,
            ttl_hours=data.get("ttl_hours"),
            require_channel=data["require_channel"],
            only_new=data["only_new"],
            strict_accounts=data["strict_accounts"],
        )
    await state.clear()
    await message.answer(
        f"✅ Промокод <code>{promo.code}</code> создан ({promo.reward_points} баллов, "
        f"лимит {promo.max_uses})",
        reply_markup=after_create_kb(promo.code),
    )


@router.callback_query(F.data == "adm:list")
async def cb_list(cq: CallbackQuery) -> None:
    if not _is_admin(cq.from_user.id):
        return
    factory = get_session_factory()
    async with factory() as session:
        rows = await list_promos(session, 10)
    if not rows:
        await cq.message.edit_text("Промокодов пока нет", reply_markup=admin_menu_kb())
        await cq.answer()
        return
    lines = ["Активные / последние:\n"]
    for p in rows:
        st = "ON" if p.active else "OFF"
        lines.append(
            f"<code>{p.code}</code> {p.used_count}/{p.max_uses} · {p.reward_points}б · {st}"
        )
    await cq.message.edit_text("\n".join(lines), reply_markup=promo_row_kb(rows[0]))
    await cq.answer()


@router.callback_query(F.data.startswith("adm:off:"))
async def cb_off(cq: CallbackQuery) -> None:
    if not _is_admin(cq.from_user.id):
        return
    code = cq.data.split(":", 2)[2]
    factory = get_session_factory()
    async with factory() as session:
        ok = await deactivate_promo(session, code, cq.from_user.id)
    await cq.answer("Выключен" if ok else "Не найден")
    await cq.message.answer(f"Промокод <code>{code}</code>: {'деактивирован' if ok else 'не найден'}")


@router.callback_query(F.data.startswith("adm:post:"))
async def cb_post(cq: CallbackQuery, bot: Bot) -> None:
    if not _is_admin(cq.from_user.id):
        return
    code = cq.data.split(":", 2)[2]
    settings = get_settings()
    if not settings.channel_id:
        await cq.answer("CHANNEL_ID не задан", show_alert=True)
        return

    factory = get_session_factory()
    async with factory() as session:
        from sqlalchemy import select
        from shared.db.models import Promocode

        promo = (
            await session.execute(select(Promocode).where(Promocode.code == code))
        ).scalar_one_or_none()
        if not promo:
            await cq.answer("Не найден", show_alert=True)
            return
        text = (
            "<b>TRUEGAMERS — бонус!</b>\n\n"
            f"Промокод: <code>{promo.code}</code>\n"
            f"Баллы: <b>{promo.reward_points}</b>\n"
            f"Осталось активаций: {promo.max_uses - promo.used_count}\n\n"
            f"{promo.description or settings.promo_description}\n\n"
            "1) Жми кнопку → Mini App\n"
            "2) Подтверди номер через Telegram\n"
            "3) Покажи код админу — начислим в LANGAME\n\n"
            "📍 Тюмень, Заречный проезд, 14"
        )
        msg = await bot.send_message(
            chat_id=settings.channel_id,
            text=text,
            reply_markup=channel_post_kb(settings, promo.code),
        )
        promo.channel_message_id = msg.message_id
        await session.commit()
    await cq.answer("Опубликовано")
    await cq.message.answer(f"Пост с <code>{code}</code> ушёл в канал")


@router.callback_query(F.data == "adm:noop")
async def cb_noop(cq: CallbackQuery) -> None:
    await cq.answer()
