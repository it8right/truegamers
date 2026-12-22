# Публикует сайт и Mini App на GitHub Pages.
# Запуск из корня репо:
#   powershell -ExecutionPolicy Bypass -File deploy\pages.ps1
param(
  [switch]$SkipPush
)

. "$PSScriptRoot\_common.ps1"
Assert-Repo
Assert-MainBranch

$afterUtc = [datetime]::UtcNow.AddSeconds(-20)
if (-not $SkipPush) {
  Assert-CleanTree
  Write-Step "git push origin main"
  git -C $RepoRoot push origin main
}

Write-Step "Жду GitHub Actions pages"
Wait-PagesWorkflow $afterUtc

Write-Step "Проверяю живые адреса"
Wait-HttpOk $PagesUrl | Out-Null
Wait-HttpOk $MiniAppUrl | Out-Null
Write-Host "Сайт: $PagesUrl"
Write-Host "Mini App: $MiniAppUrl"
