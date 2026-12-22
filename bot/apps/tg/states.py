from aiogram.fsm.state import State, StatesGroup


class CreatePromo(StatesGroup):
    code = State()
    max_uses = State()
    reward = State()
    ttl = State()
    flags = State()
    confirm = State()