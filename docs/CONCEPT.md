# TrueGamers — CONCEPT (бот + Mini App + промокоды)

Статус: контракт v1. Начисление баллов — **вручную админом в LANGAME**, не через API клуба.

## Цель

Админ создаёт промокод в боте → пост в канал с кнопкой Mini App → гость одним тапом активирует код → система антиабьюза → заявка `pending` → админ на стойке начисляет в LANGAME и жмёт «Выдано».

## Репо

| Путь | Назначение |
|------|------------|
| `site/` | Лендинг клуба (не менять без нужды) |
| `bot/` | FastAPI + Aiogram 3 + React Mini App + Docker |
| `bot/legacy/` | Старый SQLite-MVP (архив) |

## Стек

- Python 3.11+, Aiogram 3.x, FastAPI, SQLAlchemy async, PostgreSQL, Redis
- Mini App: React + TypeScript + Vite + Tailwind, Telegram WebApp SDK
- Club adapter: `AdminManualLedger` (очередь заявок); LANGAME API — вне scope v1

## Потоки

### Админ

1. `/admin` → FSM: код / лимит / баллы / TTL / флаги (подписка, только новые)
2. «Опубликовать в канал» → пост + `t.me/<bot>/<app>?startapp=<CODE>`
3. Очередь `pending` → «Выдано в LANGAME» / «Отклонить»
4. Список промо, деактивация, статистика

### Гость (Mini App)

1. Открытие с `start_param` = код (подстановка)
2. Проверка `initData` (HMAC-SHA256) на бэкенде
3. Телефон только через `requestContact` / `requestPhoneAccess` (без ручного ввода)
4. `POST /api/activate` → при успехе экран «Покажи админу на стойке» + ticket id

## БД (инварианты)

- `UNIQUE(promo_id, phone)`, `UNIQUE(promo_id, tg_id)`
- опционально `UNIQUE(campaign_id, phone)` для серии акций
- `activations.status`: `pending` | `credited` | `rejected`
- Race: `SELECT … FOR UPDATE` + Redis lock `promo:{id}`
- `device_logs` + whitelist IP Wi‑Fi клуба

## Антиабьюз (порядок проверок)

1. Valid initData → tg_id
2. Промо активен, не истёк, `used_count < max_uses`
3. Подписка на канал (`getChatMember`), если флаг
4. Верифицированный phone (Telegram contact hash)
5. Нет дубля phone / tg_id на этот promo (и campaign)
6. Soft: device_hash / IP за N часов с другим tg_id → block (кроме IP whitelist)
7. Soft: нет username / нет фото / tg_id ниже порога → reject или `strict` flag
8. Lock → insert activation `pending` → `used_count += 1`

Fingerprint — доп. сетка; опора — phone + channel + locks + админский финал.

## UX / бренд Mini App

- Фон `#07090f`, акцент `#2f7bff`, soft `#7fd4ff` (как `site/`)
- 2–3 экрана, один крупный CTA / MainButton
- Не обещать «уже на балансе» — только «заявка принята, начислит админ»

## Адаптер клуба

```
lookup_by_phone(phone) -> ClubGuest | None   # mock: всегда ok
credit(guest, points, reason) -> CreditResult # v1: только смена status → credited
```

## Non-goals v1

- Автоначисление в LANGAME API
- FingerprintJS SaaS
- Редизайн лендинга `site/`
- Публичная веб-админка вне Telegram

## Деплой (кратко)

Docker Compose: `api`, `bot`, `postgres`, `redis`, static/nginx для Mini App.  
HTTPS обязателен для WebApp. Webhook или long polling. BotFather → Main Mini App URL.
