# Деплой TrueGamers

Скрипты сами выкладывают уже закоммиченные файлы. Секреты в эту папку не класть.

Площадки:

- сайт и Mini App: GitHub Pages, workflow `.github/workflows/pages.yml`
- API: Railway `https://truegamers-production.up.railway.app`
- бот: Railway worker

## Один раз

1. Закоммить изменения в `main`.
2. Создай token на [railway.com/account/tokens](https://railway.com/account/tokens).
3. Сохрани его в файл `.deploy/railway.token` (папка уже в `.gitignore`) или задай `RAILWAY_TOKEN`.

## Команды

Двойной клик по `deploy.bat` в корне репозитория: коммит сайта, push, GitHub Pages.

Из корня репозитория:

```powershell
powershell -ExecutionPolicy Bypass -File deploy\all.ps1
powershell -ExecutionPolicy Bypass -File deploy\pages.ps1
powershell -ExecutionPolicy Bypass -File deploy\api.ps1
powershell -ExecutionPolicy Bypass -File deploy\bot.ps1
powershell -ExecutionPolicy Bypass -File deploy\check.ps1
```

`pages.ps1` пушит `main`, ждёт Actions и проверяет сайт с Mini App.
`api.ps1` и `bot.ps1` перезапускают сервисы Railway.
`check.ps1` только проверяет живые адреса.
`all.ps1` делает всё по очереди.

Если дерево грязное, скрипт остановится и покажет файлы. Коммит он сам не делает.
