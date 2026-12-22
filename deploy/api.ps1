# Перевыкладывает FastAPI на Railway.
# Нужен token: .deploy\railway.token или переменная RAILWAY_TOKEN.
# Запуск:
#   powershell -ExecutionPolicy Bypass -File deploy\api.ps1

. "$PSScriptRoot\_common.ps1"
Assert-Repo
Publish-RailwayService "api" $RailwayApiServiceId
Write-Step "Проверяю /health"
Wait-HttpOk $ApiHealthUrl | Out-Null
