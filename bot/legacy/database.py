"""Работа с SQLite: промокоды и активации."""
from __future__ import annotations

import aiosqlite

from config import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS promos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    limit_activations INTEGER NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    message_id INTEGER
);
CREATE TABLE IF NOT EXISTS activations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    promo_id INTEGER NOT NULL,
    phone TEXT NOT NULL,
    user_id INTEGER,
    username TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(promo_id, phone),
    FOREIGN KEY(promo_id) REFERENCES promos(id)
);
CREATE INDEX IF NOT EXISTS idx_activations_promo ON activations(promo_id);
"""


async def init_db() -> None:
    async with aiosqlite.connect(config.db_path) as db:
        await db.executescript(SCHEMA)
        await db.commit()


async def create_promo(code: str, limit: int) -> int:
    async with aiosqlite.connect(config.db_path) as db:
        cur = await db.execute(
            "INSERT INTO promos (code, limit_activations) VALUES (?, ?)",
            (code, limit),
        )
        await db.commit()
        return cur.lastrowid


async def set_message_id(promo_id: int, message_id: int) -> None:
    async with aiosqlite.connect(config.db_path) as db:
        await db.execute(
            "UPDATE promos SET message_id = ? WHERE id = ?", (message_id, promo_id)
        )
        await db.commit()


async def get_promo(code: str):
    async with aiosqlite.connect(config.db_path) as db:
        db.row_factory = aiosqlite.Row
        cur = await db.execute("SELECT * FROM promos WHERE code = ?", (code.strip().upper(),))
        return await cur.fetchone()


async def get_latest_active_promo():
    async with aiosqlite.connect(config.db_path) as db:
        db.row_factory = aiosqlite.Row
        cur = await db.execute(
            "SELECT * FROM promos WHERE active = 1 AND used < limit_activations "
            "ORDER BY id DESC LIMIT 1"
        )
        return await cur.fetchone()


async def activate(code: str, phone: str, user_id: int | None, username: str | None):
    """Активирует код. Возвращает (статус, строка промокода).

    Статусы: ok, not_found, inactive, full, duplicate.
    """
    db = await aiosqlite.connect(config.db_path)
    db.row_factory = aiosqlite.Row
    try:
        await db.execute("BEGIN IMMEDIATE")
        cur = await db.execute("SELECT * FROM promos WHERE code = ?", (code,))
        promo = await cur.fetchone()

        if promo is None:
            await db.rollback()
            return "not_found", None
        if not promo["active"]:
            await db.rollback()
            return "inactive", promo
        if promo["used"] >= promo["limit_activations"]:
            await db.rollback()
            return "full", promo

        cur = await db.execute(
            "SELECT 1 FROM activations WHERE promo_id = ? AND phone = ?",
            (promo["id"], phone),
        )
        if await cur.fetchone():
            await db.rollback()
            return "duplicate", promo

        await db.execute(
            "INSERT INTO activations (promo_id, phone, user_id, username) VALUES (?, ?, ?, ?)",
            (promo["id"], phone, user_id, username),
        )
        await db.execute(
            "UPDATE promos SET used = used + 1 WHERE id = ?", (promo["id"],)
        )
        await db.commit()

        cur = await db.execute("SELECT * FROM promos WHERE id = ?", (promo["id"],))
        return "ok", await cur.fetchone()
    finally:
        await db.close()


async def get_activations(code: str):
    async with aiosqlite.connect(config.db_path) as db:
        db.row_factory = aiosqlite.Row
        cur = await db.execute(
            "SELECT a.phone, a.user_id, a.username, a.created_at "
            "FROM activations a JOIN promos p ON p.id = a.promo_id "
            "WHERE p.code = ? ORDER BY a.id",
            (code.strip().upper(),),
        )
        return await cur.fetchall()


async def deactivate(code: str) -> bool:
    async with aiosqlite.connect(config.db_path) as db:
        cur = await db.execute(
            "UPDATE promos SET active = 0 WHERE code = ?", (code.strip().upper(),)
        )
        await db.commit()
        return cur.rowcount > 0


async def get_stats(limit: int = 20):
    async with aiosqlite.connect(config.db_path) as db:
        db.row_factory = aiosqlite.Row
        cur = await db.execute(
            "SELECT code, limit_activations, used, active, created_at "
            "FROM promos ORDER BY id DESC LIMIT ?",
            (limit,),
        )
        return await cur.fetchall()
