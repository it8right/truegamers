# Проверяет живые адреса без нового деплоя.
# Запуск:
#   powershell -ExecutionPolicy Bypass -File deploy\check.ps1

. "$PSScriptRoot\_common.ps1"
Write-Step "Сайт"
Wait-HttpOk $PagesUrl 3 2 | Out-Null
Write-Step "Mini App"
Wait-HttpOk $MiniAppUrl 3 2 | Out-Null
Write-Step "API"
$health = Wait-HttpOk $ApiHealthUrl 3 2
Write-Host $health.Content
