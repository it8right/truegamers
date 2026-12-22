from __future__ import annotations

from aiogram import Router
from aiogram.filters import Command, CommandObject, CommandStart
from aiogram.types import Message

from apps.tg.keyboards import user_start_kb
from shared.config import get_settings
from shared.db.session import get_session_factory
from shared.services.account import get_user

router = Router()


def _promo_code(args: str | None) -> str | None:
    if not args:
        return None
    raw = args.removeprefix("code_") if args.startswith("code_") else args
    code = raw.strip().upper()
    return code or None


@router.message(CommandStart())
async def cmd_start(message: Message, command: CommandObject) -> None:
    settings = get_settings()
    code = _promo_code(command.args)
    registered = False
    if message.from_user:
        factory = get_session_factory()
        async with factory() as session:
            db_user = await get_user(session, message.from_user.id)
            registered = bool(db_user and db_user.phone)

    if registered:
        text = (
            "<b>TRUEGAMERS</b>\n\n"
            "Кабинет уже привязан к этому Telegram.\n"
            "Все бонусы, регистрация и заявки — только в Mini App."
        )
    else:
        text = (
            "<b>TRUEGAMERS</b>\n\n"
            "Чтобы пользоваться бонусами, открой Mini App и пройди регистрацию.\n"
            "Номер телефона должен быть <b>таким же, как в аккаунте LANGAME</b>."
        )
    if code:
        text += "\n\nАкция из канала откроется внутри Mini App."
    kb = user_start_kb(settings, code, registered=registered)
    if kb is None:
        text += "\n\nMini App пока без HTTPS — кнопка появится после публикации по HTTPS."
    await message.answer(text, reply_markup=kb)


@router.message(Command("help"))
async def cmd_help(message: Message) -> None:
    await message.answer(
        "Весь функционал клуба — только в Mini App.\n"
        "Гость: /start\nАдмин: /admin"
    )
