from __future__ import annotations

import hashlib
import hmac
import secrets
import time
from urllib.parse import parse_qsl

from fastapi import HTTPException

from shared.config import Settings
from shared.redis_client import get_redis
from shared.security.init_data import InitDataError, InitDataUser, parse_and_validate_init_data, verify_webapp_signature

MIN_DWELL_SEC = 2
CHALLENGE_TTL_SEC = 180
MUTATING_MAX_AGE_SEC = 7200


def require_miniapp_user(init_data: str, settings: Settings) -> InitDataUser:
    try:
        pairs = verify_webapp_signature(init_data, settings.bot_token, max_age_sec=MUTATING_MAX_AGE_SEC)
        user = parse_and_validate_init_data(init_data, settings.bot_token, max_age_sec=MUTATING_MAX_AGE_SEC)
    except InitDataError as e:
        raise HTTPException(status_code=401, detail=str(e)) from e
    if not pairs.get("query_id"):
        raise HTTPException(status_code=401, detail="Открой Mini App из Telegram")
    raw_user = dict(parse_qsl(init_data, keep_blank_values=True)).get("user") or ""
    if '"is_bot":true' in raw_user.replace(" ", "").lower():
        raise HTTPException(status_code=403, detail="Ботам регистрация недоступна")
    return user


async def rate_limit(key: str, limit: int, window_sec: int) -> None:
    redis = get_redis()
    n = await redis.incr(key)
    if n == 1:
        await redis.expire(key, window_sec)
    if n > limit:
        raise HTTPException(status_code=429, detail="Слишком много попыток, подожди немного")


def _sign(settings: Settings, payload: str) -> str:
    return hmac.new(settings.bot_token.encode(), payload.encode(), hashlib.sha256).hexdigest()


def _svg(code: str) -> str:
    rng = secrets.SystemRandom()
    parts = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="220" height="72" viewBox="0 0 220 72">',
        '<rect width="220" height="72" rx="12" fill="#10182a"/>',
    ]
    for _ in range(7):
        x1, y1, x2, y2 = rng.randint(0, 220), rng.randint(0, 72), rng.randint(0, 220), rng.randint(0, 72)
        parts.append(
            f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="#2f7bff" stroke-opacity="0.35" stroke-width="1.4"/>'
        )
    for i, ch in enumerate(code):
        x = 28 + i * 46
        y = 46 + rng.randint(-6, 6)
        rot = rng.randint(-18, 18)
        parts.append(
            f'<text x="{x}" y="{y}" fill="#d7e6ff" font-size="32" font-family="Manrope, sans-serif" '
            f'font-weight="800" transform="rotate({rot} {x} {y})">{ch}</text>'
        )
    parts.append("</svg>")
    return "".join(parts)


async def issue_challenge(user: InitDataUser, settings: Settings) -> dict:
    await rate_limit(f"rl:guard:{user.id}", 20, 600)
    code = "".join(secrets.choice("23456789") for _ in range(4))
    nonce = secrets.token_hex(8)
    issued = int(time.time())
    answer_hash = hashlib.sha256(f"{nonce}:{code}".encode()).hexdigest()
    payload = f"{user.id}:{nonce}:{issued}:{answer_hash}"
    token = f"{payload}:{_sign(settings, payload)}"
    await get_redis().set(f"guard:{nonce}", token, ex=CHALLENGE_TTL_SEC)
    return {"ok": True, "token": token, "svg": _svg(code), "ttl": CHALLENGE_TTL_SEC}


async def verify_guard(
    *,
    settings: Settings,
    user: InitDataUser,
    token: str | None,
    answer: str | None,
    honeypot: str | None,
) -> None:
    if (honeypot or "").strip():
        raise HTTPException(status_code=400, detail="Проверка не пройдена")
    if not token or not answer:
        raise HTTPException(status_code=400, detail="Пройди проверку, что ты не бот")
    parts = token.split(":")
    if len(parts) != 5:
        raise HTTPException(status_code=400, detail="Проверка устарела, обнови её")
    tg_id, nonce, issued_s, answer_hash, sig = parts
    payload = f"{tg_id}:{nonce}:{issued_s}:{answer_hash}"
    if not hmac.compare_digest(sig, _sign(settings, payload)):
        raise HTTPException(status_code=400, detail="Проверка недействительна")
    if int(tg_id) != user.id:
        raise HTTPException(status_code=400, detail="Проверка недействительна")
    issued = int(issued_s)
    now = int(time.time())
    if now - issued < MIN_DWELL_SEC:
        raise HTTPException(status_code=400, detail="Подожди секунду и пройди проверку ещё раз")
    if now - issued > CHALLENGE_TTL_SEC:
        raise HTTPException(status_code=400, detail="Проверка устарела, обнови её")
    stored = await get_redis().get(f"guard:{nonce}")
    if stored != token:
        raise HTTPException(status_code=400, detail="Проверка уже использована, обнови её")
    guess = hashlib.sha256(f"{nonce}:{answer.strip()}".encode()).hexdigest()
    if not hmac.compare_digest(guess, answer_hash):
        await get_redis().delete(f"guard:{nonce}")
        raise HTTPException(status_code=400, detail="Неверные цифры с картинки")
    await get_redis().delete(f"guard:{nonce}")
