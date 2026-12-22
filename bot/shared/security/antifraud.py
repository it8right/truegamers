from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from shared.config import Settings
from shared.db.models import DeviceLog
from shared.security.init_data import InitDataUser


class AntifraudError(Exception):
    def __init__(self, code: str, message: str):
        self.code = code
        self.message = message
        super().__init__(message)


async def check_device_ip(
    session: AsyncSession,
    *,
    promo_id: int,
    tg_id: int,
    device_hash: str | None,
    ip: str | None,
    settings: Settings,
) -> None:
    whitelist = settings.wifi_whitelist
    if ip and ip in whitelist:
        return

    since = datetime.now(timezone.utc) - timedelta(hours=settings.device_ip_window_hours)

    if device_hash:
        q = await session.execute(
            select(DeviceLog.tg_id).where(
                DeviceLog.promo_id == promo_id,
                DeviceLog.device_hash == device_hash,
                DeviceLog.created_at >= since,
                DeviceLog.tg_id != tg_id,
            ).limit(1)
        )
        if q.scalar_one_or_none() is not None:
            raise AntifraudError(
                "multi_account",
                "Обнаружена подозрительная активность / мультиаккаунт",
            )

    if ip and ip not in whitelist:
        q = await session.execute(
            select(DeviceLog.tg_id).where(
                DeviceLog.promo_id == promo_id,
                DeviceLog.ip == ip,
                DeviceLog.created_at >= since,
                DeviceLog.tg_id != tg_id,
            ).limit(1)
        )
        if q.scalar_one_or_none() is not None:
            raise AntifraudError(
                "multi_account",
                "Обнаружена подозрительная активность / мультиаккаунт",
            )


def check_fake_signals(user: InitDataUser, settings: Settings, *, strict: bool) -> None:
    if not (strict or settings.strict_account_checks):
        return
    if settings.min_tg_id and user.id < settings.min_tg_id:
        raise AntifraudError("fresh_account", "Аккаунт слишком новый для этой акции")
    if not user.username:
        raise AntifraudError("no_username", "Нужен публичный @username в Telegram")
    if not user.photo_url:
        raise AntifraudError("no_photo", "Нужно фото профиля в Telegram")
