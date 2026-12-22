# TrueGamers — сайт + Telegram-бот с промокодами

📁 Расположение проекта: `C:\Users\admin\Desktop\PROJECTS\TrueGamers`

**Актуальная система (v2):** [`bot/README.md`](bot/README.md) + контракт [`docs/CONCEPT.md`](docs/CONCEPT.md).

- **Лендинг** `site/` — страница клуба.
- **Бот v2** `bot/` — FastAPI + Aiogram 3 + React Mini App + Postgres/Redis.
- Начисление баллов: **админ вручную в LANGAME** (очередь `pending` → «Выдано»).
- Старый SQLite-MVP: `bot/legacy/`.

Ниже — устаревшая инструкция к legacy-MVP (для справки).

---

## 1. Установка (Windows)

Нужен Python 3.10 или новее. Если `python` не находится, скачайте с https://www.python.org/downloads/ и при установке отметьте **Add Python to PATH**.

Откройте PowerShell в папке проекта и выполните:

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Если PowerShell ругается на политику выполнения, временно разрешите скрипты:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

## 2. Создайте бота в Telegram

1. Напишите [@BotFather](https://t.me/BotFather) → `/newbot`, придумайте имя и username (например `TrueGamersBot`).
2. Скопируйте выданный токен.
3. Создайте канал (например `@truegamers_tyumen`), добавьте туда бота как **администратора** с правом «Опубликовать сообщения».
4. Узнайте свой Telegram ID — например, через [@userinfobot](https://t.me/userinfobot).
5. **Обязательно для прямых ссылок:** напишите [@BotFather](https://t.me/BotFather) → `/mybots` → ваш бот → **Bot Settings → Configure Mini App → Main App**, и укажите URL Mini App. Без этого ссылки вида `t.me/<bot>?startapp=...` не откроют приложение.

## 3. Настройте `.env`

```powershell
copy .env.example .env
notepad .env
```

Заполните минимум:

```
BOT_TOKEN=...          # токен от BotFather
BOT_USERNAME=...       # username бота без @
CHANNEL_ID=...         # @канал или -100...
ADMIN_IDS=...          # ваш ID, можно пока оставить пустым
```

`POST_INTERVAL_HOURS=24` означает: новый промокод каждые 24 часа. Первый автопост произойдёт через 15 секунд после запуска бота.

## 4. Запустите Mini App по HTTPS

Telegram принимает Mini App только по HTTPS. Для локальной разработки удобно использовать ngrok:

```powershell
# Терминал 1 — раздаём файлы проекта
python -m http.server 8000

# Терминал 2 — делаем HTTPS-туннель
ngrok http 8000
```

Скачать ngrok: https://ngrok.com/download (нужна бесплатная регистрация).

В `.env` впишите выданный адрес:

```
WEBAPP_URL=https://xxxx-xx-xx.ngrok-free.app/webapp/index.html
```

Перезапустите бота после изменения `.env`.

Лендинг можно посмотреть локально: http://localhost:8000/site/index.html

Не забудьте заменить `TrueGamersBot` в `site/config.js` на свой username — все кнопки на сайте обновятся автоматически.

В `site/config.js` есть поле `promoCode`: впишите туда текущий код, и он станет кликабельным на сайте (ссылка `t.me/<bot>?startapp=code_<код>` откроет Mini App напрямую). Если оставить поле пустым, посетитель сможет ввести код вручную в блоке «Промокод на руках?» — кнопка всё равно откроет Mini App.

### Требование к дизайну (важно)

Лендинг делается **строгим, чистым и неоновым**, с выразительными анимациями, а не статичной вёрсткой.

Визуальный язык снят с референсов **Active Theory / atlab.io** и биотех-сайтов, но **без «ИИ-слопа»**: никаких эмодзи-иконок, дефолтных карточек и системных шрифтов. Только неон, моноширинный HUD, сетка, линии и движение.

Логотип (`site/assets/logo-mark.svg`) собран по фирменному знаку клуба: неоновое кольцо, crosshair-риски и шевроны `»`. Палитра — почти чёрный фон + электрик-синий неон `#2f7bff` и голубой `#7fd4ff`.

Текущая реализация:

- **WebGL-фон** `site/webgl.js` — лёгкий фрагментный шейдер (небула + неоновое кольцо-эмблема с crosshair-рисками + частицы пыли). Реагирует на скролл и курсор. На телефонах/планшетах кольцо отключается, остаётся мягкое свечение. Без библиотек, есть откат в CSS-фон, если WebGL недоступен.
- **Нелинейный (инерционный) скролл** в `site/script.js` — плавное докручивание через `lerp` (только desktop и без `prefers-reduced-motion`), плюс параллакс и ревилы секций по скроллу.
- **HUD-система**: fixed-рейл с индексом секций, прогресс прокрутки, бегущая строка, кастомный crosshair-курсор, прелоадер с эмблемой.
- **Типографика**: локальные шрифты (self-hosted, latin+cyrillic) — `Russo One` (дисплей), `Exo 2` (текст), `JetBrains Mono` (HUD). Пропорциональные буквы и контурные (outline) заголовки.
- Неон, градиенты, сетка, мягкое свечение и постоянное движение через `transform`/`opacity`.

Все анимации отключаются при `prefers-reduced-motion: reduce`. При добавлении новых блоков сохраняйте этот стиль: тёмный фон, синий неон, моно-HUD, движение и «глубина», но без тяжёлых слоёв.

## 5. Запуск бота

```powershell
python main.py
```

В логах должно появиться «Автопостинг включён». Через 15 секунд в канал уйдёт первый промокод с кнопкой «Активировать промокод».

### Команды бота

| Команда | Что делает |
|---|---|
| `/start` | Приветствие и кнопка Mini App с текущим кодом |
| `/promo [лимит]` | Создать код и сразу постить в канал (например `/promo 10`) |
| `/stats` | Список последних кодов: использовано / лимит |
| `/activations TG-XXXX-XXXX` | Список номеров, активировавших код |
| `/stop TG-XXXX-XXXX` | Отключить промокод досрочно |
| `/help_admin` | Справка по командам |

---

## Как выглядит пользовательский путь

1. В канале появляется пост: **сам код кликабельный** (ссылка `?startapp=code_TG-XXXX-XXXX`) плюс кнопка «Открыть приложение и активировать».
2. По клику сразу открывается Mini App бота — без лишнего шага через `/start`. Код уже подставлен в форму.
3. На сайте промо-блок работает так же: код из `site/config.js` кликабелен, либо посетитель вводит код вручную и жмёт «Открыть в Mini App».
4. Пользователь вводит номер телефона.
5. `Telegram.WebApp.sendData(...)` отправляет `{code, phone}` боту.
6. Бот проверяет: код существует, лимит не исчерпан, номер ещё не использован → сохраняет активацию и пишет подтверждение.
7. Пользователь называет код администратору на стойке клуба.

Если у бота не настроен Main App, fallback остаётся: кнопка «Инструкция в боте» ведёт в личку через `?start=code_...` и бот показывает код с обычной кнопкой Mini App.

## Структура файлов

```
TrueGamers/
├── main.py              # запуск бота и планировщика
├── config.py            # настройки из .env
├── database.py          # SQLite: промокоды и активации
├── handlers/
│   ├── user.py          # /start и приём данных из Mini App
│   └── admin.py         # /promo, /stats
├── services/
│   ├── promo.py         # генерация и публикация кодов
│   └── scheduler.py     # авто-постинг по расписанию
├── webapp/              # Mini App (HTML/CSS/JS)
├── site/                # лендинг клуба
│   ├── index.html
│   ├── style.css        # дизайн-система
│   ├── script.js        # инерционный скролл, ревилы, HUD, промокод
│   ├── webgl.js         # лёгкий WebGL-фон
│   ├── config.js        # username бота и текущий промокод
│   ├── assets/          # logo-mark.svg
│   └── fonts/           # локальные шрифты (latin + cyrillic)
├── tools/               # serve.js, fetch-fonts.ps1, computer-use.ps1
├── .env.example
└── requirements.txt
```

### Как посмотреть лендинг локально

Шрифты self-hosted, поэтому открывать нужно через сервер (не `file://`):

```powershell
node tools/serve.js 8123
# затем http://localhost:8123/site/index.html
```

Подойдёт и любой другой статический сервер (`python -m http.server 8000` → `http://localhost:8000/site/index.html`).

Шрифты можно перекачать в `site/fonts` командой:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\fetch-fonts.ps1
```

## Частые вопросы

**Бот не постит в канал.** Убедитесь, что `CHANNEL_ID` указан верно (@username или `-100...`) и бот добавлен в канал как администратор с правом публикации. Ошибка будет видна в логах.

**Mini App не открывается.** Нужна именно ссылка `https://`, доступная извне (ngrok). Проверьте `WEBAPP_URL` и что сервер `python -m http.server 8000` запущен.

**Кнопка в посте канала не реагирует.** Это нормально: inline-кнопки в каналах не присылают callback боту. Поэтому используется переход в личку через `t.me/<bot>?start=code_...`.

**Где хранятся данные?** В `truegamers.db` рядом с проектом. Удалите файл, чтобы начать с чистого листа (бот создаст таблицы заново).

**Как поменять лимит по умолчанию?** `PROMO_LIMIT` в `.env` или команда `/promo 20` для конкретного кода.

---

## Доступ к Telegram

Боту нужен доступ к `api.telegram.org`. Если Telegram у вас ограничен, используйте уже
имеющийся у вас zapret/прокси (например Happ): либо включите его перед запуском бота,
либо задайте прокси для aiogram через `Bot(..., session=AiohttpSession(proxy=...))`.
Сторонние бинарники с GitHub (zapret и т.п.) скачиваются и запускаются только по вашему
явному разрешению.

## Управление компьютером (computer use)

В `tools/computer-use.ps1` лежит локальный мост GUI-управления через PowerShell +
Win32 API + UI Automation. Примеры:

```powershell
# список окон
powershell -NoProfile -ExecutionPolicy Bypass -File tools\computer-use.ps1 -Action list

# активировать окно Chrome и сделать скриншот
powershell -NoProfile -ExecutionPolicy Bypass -File tools\computer-use.ps1 -Action activate -WindowTitle "Chrome"
powershell -NoProfile -ExecutionPolicy Bypass -File tools\computer-use.ps1 -Action screenshot -WindowTitle "Chrome" -Out "C:\temp\shot.png"

# дерево элементов окна с координатами
powershell -NoProfile -ExecutionPolicy Bypass -File tools\computer-use.ps1 -Action uia -WindowTitle "Chrome"

# клик по центру элемента с нужным именем
powershell -NoProfile -ExecutionPolicy Bypass -File tools\computer-use.ps1 -Action clickname -WindowTitle "Chrome" -Text "Как нас найти"
```

Действия: `list`, `activate`, `screenshot`, `click` (по координатам), `clickname`
(по имени элемента UIA), `type`, `key`, `open` (открыть URL в браузере), `uia`.

Правила безопасности: не трогать пароли, платежи, 2FA, личные вкладки; перед
действием проверять, какое окно в фокусе.

## Что можно добавить дальше

- Админку для просмотра активаций (сейчас есть только `/stats`).
- Реальное фото зала и логотип (в дизайне пока использована заглушка TG).
- Регистрацию через номер с подтверждением SMS (сейчас номер просто сохраняется).
- Хранение в PostgreSQL и запуск на VPS/Docker вместо локального SQLite.
