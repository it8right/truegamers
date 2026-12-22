from __future__ import annotations

import httpx

from shared.config import Settings


async def is_channel_member(settings: Settings, tg_id: int) -> bool:
    if not settings.channel_id or not settings.bot_token:
        return True
    url = f"https://api.telegram.org/bot{settings.bot_token}/getChatMember"
    async with httpx.AsyncClient(timeout=10) as client:
        r = await client.get(url, params={"chat_id": settings.channel_id, "user_id": tg_id})
        data = r.json()
    if not data.get("ok"):
        return False
    status = data.get("result", {}).get("status")
    return status in {"creator", "administrator", "member", "restricted"}