from __future__ import annotations

from aiogram import Router
from aiogram.filters import Command
from aiogram.fsm.context import FSMContext
from aiogram.types import Message

from apps.tg.keyboards import user_start_kb
from shared.config import get_settings

router = Router()


def _is_admin(uid: int) -> bool:
    ids = get_settings().admin_id_set
    return (not ids) or (uid in ids)


@router.message(Command("admin"))
async def cmd_admin(message: Message, state: FSMContext) -> None:
    if not message.from_user or not _is_admin(message.from_user.id):
        await message.answer("⛔ Только для администраторов")
        return
    await state.clear()
    settings = get_settings()
    kb = user_start_kb(settings, registered=True)
    text = (
        "Админка TrueGamers работает только в Mini App.\n"
        "Открой кабинет и нажми «Админка»: заявки, поиск, баны, акции и восстановления."
    )
    if kb is None:
        text += "\n\nMini App пока без HTTPS — кнопка появится после публикации по HTTPS."
    await message.answer(text, reply_markup=kb)
