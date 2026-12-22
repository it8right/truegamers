from __future__ import annotations

from aiogram import F, Router
from aiogram.types import CallbackQuery

from apps.tg.keyboards import admin_menu_kb, claim_kb
from shared.config import get_settings
from shared.db.models import Promocode
from shared.db.session import get_session_factory
from shared.services.promo_admin import list_pending_claims, mark_credited, mark_rejected

router = Router()


def _is_admin(uid: int) -> bool:
    ids = get_settings().admin_id_set
    return (not ids) or (uid in ids)


@router.callback_query(F.data == "adm:claims")
async def cb_claims(cq: CallbackQuery) -> None:
    if not _is_admin(cq.from_user.id):
        return
    factory = get_session_factory()
    async with factory() as session:
        claims = await list_pending_claims(session, 15)
        if not claims:
            await cq.message.edit_text(
                "Очередь пуста — все заявки обработаны.",
                reply_markup=admin_menu_kb(),
            )
            await cq.answer()
            return
        await cq.message.edit_text(f"Очередь LANGAME: {len(claims)} шт. (показываю до 15)")
        for act in claims:
            promo = await session.get(Promocode, act.promo_id)
            code = promo.code if promo else "?"
            await cq.message.answer(
                f"🎟 <code>{act.ticket}</code>\n"
                f"Код: <code>{code}</code> · {act.reward_points} б\n"
                f"Тел: <code>{act.phone}</code>\n"
                f"tg: <code>{act.tg_id}</code>",
                reply_markup=claim_kb(act.ticket),
            )
    await cq.answer()


@router.callback_query(F.data.startswith("adm:ok:"))
async def cb_ok(cq: CallbackQuery) -> None:
    if not _is_admin(cq.from_user.id):
        return
    ticket = cq.data.split(":", 2)[2]
    factory = get_session_factory()
    async with factory() as session:
        act = await mark_credited(session, ticket, cq.from_user.id)
    if not act:
        await cq.answer("Уже обработан или не найден", show_alert=True)
        return
    await cq.message.edit_text(
        cq.message.html_text + "\n\n✅ Выдано в LANGAME",
        reply_markup=None,
    )
    await cq.answer("Готово")


@router.callback_query(F.data.startswith("adm:no:"))
async def cb_no(cq: CallbackQuery) -> None:
    if not _is_admin(cq.from_user.id):
        return
    ticket = cq.data.split(":", 2)[2]
    factory = get_session_factory()
    async with factory() as session:
        act = await mark_rejected(session, ticket, cq.from_user.id)
    if not act:
        await cq.answer("Уже обработан или не найден", show_alert=True)
        return
    await cq.message.edit_text(
        cq.message.html_text + "\n\n⛔ Отклонено, слот возвращён",
        reply_markup=None,
    )
    await cq.answer("Отклонено")