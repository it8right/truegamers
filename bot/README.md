# TrueGamers Bot + Mini App

Контракт: [`docs/CONCEPT.md`](../docs/CONCEPT.md).  
Старый SQLite-MVP: [`legacy/`](legacy/).

## Состав

| Сервис | Путь | Порт |
|--------|------|------|
| FastAPI | `apps/api` | 8080 |
| Aiogram | `apps/tg` | — |
| Mini App | `miniapp/` | 5173 (dev) / nginx в compose |
| Postgres / Redis | docker-compose | 5432 / 6379 |

Начисление баллов: **админ вручную в LANGAME** → кнопка «Выдано» в `/admin` → очередь.

## Быстрый старт (локально)

```powershell
cd bot
copy .env.example .env
# заполни BOT_TOKEN, BOT_USERNAME, CHANNEL_ID, ADMIN_IDS, WEBAPP_URL

python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

docker compose up -d postgres redis

# API
$env:PYTHONPATH="."
uvicorn apps.api.main:app --reload --port 8080

# Bot (второй терминал)
python -m apps.tg.main

# Mini App
cd miniapp
npm install
$env:VITE_API_URL="http://localhost:8080"
npm run dev
```

HTTPS для Telegram: `ngrok http 5173` → `WEBAPP_URL=https://….ngrok-free.app/`  
В BotFather: Main Mini App URL = этот HTTPS. Short name = `MINIAPP_SHORT_NAME` (default `app`).

## Docker (всё вместе)

```powershell
cd bot
copy .env.example .env
# собери miniapp
cd miniapp; npm i; npm run build; cd ..
docker compose up --build
```

Перед продом: `WEBAPP_URL` на публичный HTTPS, webhook опционально вместо polling.

## Админ

1. `/admin` → создать промокод (FSM) → «Опубликовать в канал»
2. «Очередь LANGAME» — pending заявки → «Выдано в LANGAME» после ручного начисления

## API

- `GET /health`
- `POST /api/session` `{ "initData": "..." }`
- `POST /api/activate` — initData + verified contact + code + device_hash

## Антиабьюз (кратко)

phone UNIQUE на промо · tg_id UNIQUE · подписка канала · device/IP window · Redis lock + `FOR UPDATE` · admin credit финал.  
Wi‑Fi клуба: `CLUB_WIFI_IP_WHITELIST=1.2.3.4,5.6.7.8`
