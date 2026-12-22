"""Настройки проекта. Все значения берутся из .env (см. .env.example)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field

from dotenv import load_dotenv

load_dotenv()


def _as_int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)))
    except (TypeError, ValueError):
        return default


@dataclass
class Config:
    bot_token: str = os.getenv("BOT_TOKEN", "")
    channel_id: str = os.getenv("CHANNEL_ID", "")
    bot_username: str = os.getenv("BOT_USERNAME", "TrueGamersBot")
    webapp_url: str = os.getenv("WEBAPP_URL", "http://localhost:8000/webapp/index.html")
    promo_description: str = os.getenv(
        "PROMO_DESCRIPTION", "Скидка на игровой сеанс — уточните детали у администратора"
    )
    promo_limit: int = _as_int("PROMO_LIMIT", 10)
    post_interval_hours: int = _as_int("POST_INTERVAL_HOURS", 24)
    db_path: str = os.getenv("DB_PATH", "truegamers.db")
    admin_ids: tuple[int, ...] = field(default_factory=lambda: tuple(
        int(x.strip()) for x in os.getenv("ADMIN_IDS", "").split(",")
        if x.strip().isdigit()
    ))


config = Config()
