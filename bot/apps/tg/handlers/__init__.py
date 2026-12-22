from aiogram import Router

from apps.tg.handlers import admin, claims, user


def setup_routers() -> Router:
    root = Router()
    root.include_router(user.router)
    root.include_router(admin.router)
    root.include_router(claims.router)
    return root