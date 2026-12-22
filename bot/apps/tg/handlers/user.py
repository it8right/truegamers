from __future__ import annotations

from aiogram import Router
from aiogram.filters import Command, CommandObject, CommandStart
from aiogram.types import Message

from apps.tg.keyboards import user_start_kb
from shared.config import get_settings

router = Router()


@router.message(CommandStart())
async def cmd_start(message: Message, command: CommandObject) -> None:
    settings = get_settings()
    code = None
    if command.args and command.args.startswith("code_"):
        code = command.args.removeprefix("code_")
    elif command.args:
        code = command.args

    text = (
        "<b>TRUEGAMERS</b>\n\n"
        "Открой Mini App, подтверди номер через Telegram и забери бонус.\n"
        "Баллы начислит администратор в LANGAME на стойке."
    )
    if code:
        text += f"\n\nПромокод: <code>{code.upper()}</code>"
    kb = user_start_kb(settings, code)
    if kb is None:
        text += "\n\nMini App пока без HTTPS — кнопка появится после публикации по HTTPS."
    await message.answer(text, reply_markup=kb)


@router.message(Command("help"))
async def cmd_help(message: Message) -> None:
    await message.answer(
        "Гость: /start\nАдмин: /admin\n"
        "Активация только через Mini App + верифицированный контакт."
    )