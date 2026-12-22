from aiogram import Router

from apps.tg.handlers import admin, user


def setup_routers() -> Router:
    root = Router()
    root.include_router(user.router)
    root.include_router(admin.router)
    return root
