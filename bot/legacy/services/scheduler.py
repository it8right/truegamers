"""Периодическая публикация промокодов в канал."""
from __future__ import annotations

import logging
from datetime import datetime, timedelta

from aiogram import Bot
from apscheduler.schedulers.asyncio import AsyncIOScheduler

from config import config
from services.promo import create_and_post_promo

log = logging.getLogger(__name__)

scheduler = AsyncIOScheduler()


async def _post_job(bot: Bot) -> None:
    code, ok = await create_and_post_promo(bot)
    log.info("Автопубликация промокода %s: %s", code, "успешно" if ok else "ошибка")


def start_scheduler(bot: Bot) -> None:
    if not config.channel_id:
        log.warning("CHANNEL_ID пустой — автопубликация отключена")
        return
    scheduler.add_job(
        _post_job,
        trigger="interval",
        hours=max(1, config.post_interval_hours),
        args=[bot],
        next_run_time=datetime.now() + timedelta(seconds=15),
        id="auto_promo_post",
        replace_existing=True,
    )
    scheduler.start()
    log.info(
        "Автопостинг включён: каждые %s ч (первый запуск через 15 сек)",
        config.post_interval_hours,
    )
