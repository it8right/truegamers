from __future__ import annotations

from collections.abc import AsyncIterator
from functools import lru_cache
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine

from shared.config import get_settings
from shared.db.models import Base


def _engine_args(url: str) -> tuple[str, dict]:
    """Neon отдаёт postgresql://...?sslmode=require; asyncpg ждёт ssl в connect_args."""
    raw = url.replace("postgresql+asyncpg://", "postgresql://", 1)
    parts = urlsplit(raw)
    query = dict(parse_qsl(parts.query, keep_blank_values=True))
    sslmode = query.pop("sslmode", "")
    query.pop("channel_binding", None)
    connect_args: dict = {}
    if sslmode and sslmode != "disable":
        connect_args["ssl"] = True
    if "pooler" in (parts.hostname or ""):
        connect_args["statement_cache_size"] = 0
    clean = urlunsplit(("postgresql+asyncpg", parts.netloc, parts.path, urlencode(query), parts.fragment))
    return clean, connect_args


@lru_cache
def get_engine() -> AsyncEngine:
    url, connect_args = _engine_args(get_settings().database_url)
    return create_async_engine(url, pool_pre_ping=True, connect_args=connect_args)


@lru_cache
def get_session_factory() -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(get_engine(), expire_on_commit=False, class_=AsyncSession)


async def init_db() -> None:
    async with get_engine().begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


async def session_scope() -> AsyncIterator[AsyncSession]:
    factory = get_session_factory()
    async with factory() as session:
        yield session