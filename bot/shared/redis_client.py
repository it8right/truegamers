from __future__ import annotations

from functools import lru_cache

import redis.asyncio as redis

from shared.config import get_settings


@lru_cache
def get_redis() -> redis.Redis:
    return redis.from_url(get_settings().redis_url, decode_responses=True)


class PromoLock:
    """Распределённая блокировка активации промокода."""

    def __init__(self, promo_id: int, ttl_sec: int = 8):
        self.key = f"lock:promo:{promo_id}"
        self.ttl = ttl_sec
        self._ok = False

    async def __aenter__(self) -> PromoLock:
        r = get_redis()
        self._ok = bool(await r.set(self.key, "1", nx=True, ex=self.ttl))
        if not self._ok:
            raise RuntimeError("busy")
        return self

    async def __aexit__(self, *_) -> None:
        if self._ok:
            await get_redis().delete(self.key)