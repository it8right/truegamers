# Полный деплой: GitHub Pages, затем Railway API и бот, затем проверка.
# Запуск из корня репо:
#   powershell -ExecutionPolicy Bypass -File deploy\all.ps1

. "$PSScriptRoot\_common.ps1"
Assert-Repo
Assert-MainBranch
Assert-CleanTree

Write-Step "1/4 GitHub Pages"
& "$PSScriptRoot\pages.ps1"

Write-Step "2/4 Railway API"
& "$PSScriptRoot\api.ps1"

Write-Step "3/4 Railway bot"
& "$PSScriptRoot\bot.ps1"

Write-Step "4/4 Проверка"
& "$PSScriptRoot\check.ps1"

Write-Host ""
Write-Host "Готово." -ForegroundColor Green
