# Перевыкладывает Telegram-бота на Railway.
# Нужен token: .deploy\railway.token или переменная RAILWAY_TOKEN.
# Запуск:
#   powershell -ExecutionPolicy Bypass -File deploy\bot.ps1

. "$PSScriptRoot\_common.ps1"
Assert-Repo
Publish-RailwayService "bot" $RailwayBotServiceId
Write-Host "Бот перезапущен. Проверь в Telegram, что он отвечает на /start."
