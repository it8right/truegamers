# Общие настройки деплоя TrueGamers. Секреты сюда не писать.
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$script:RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$script:PagesUrl = "https://it8right.github.io/truegamers/"
$script:MiniAppUrl = "https://it8right.github.io/truegamers/app/"
$script:ApiHealthUrl = "https://truegamers-production.up.railway.app/health"
$script:GitHubRepo = "it8right/truegamers"
$script:RailwayProjectId = "6614cf54-c0c9-4d2e-b5a2-fd8cd850bb70"
$script:RailwayEnvId = "00b02b26-27c0-4bea-bac7-3a18c04dd0aa"
$script:RailwayApiServiceId = "a25ef94b-bc32-48f3-9b61-8a4a4be234d7"
$script:RailwayBotServiceId = "58942026-3248-4cdf-a9c9-69a620b2b611"
$script:RailwayGraphql = "https://backboard.railway.com/graphql/v2"

function Write-Step([string]$Text) {
  Write-Host ""
  Write-Host "== $Text" -ForegroundColor Cyan
}

function Assert-Repo {
  Set-Location $script:RepoRoot
  if (-not (Test-Path (Join-Path $script:RepoRoot ".git"))) {
    throw "Это не git-репозиторий: $script:RepoRoot"
  }
}

function Get-GitStatus {
  git -C $script:RepoRoot status --porcelain
}

function Assert-CleanTree {
  $dirty = Get-GitStatus
  if ($dirty) {
    Write-Host "Есть незакоммиченные файлы. Сначала закоммить их, потом запускай деплой:" -ForegroundColor Yellow
    $dirty | ForEach-Object { Write-Host "  $_" }
    throw "Рабочее дерево не чистое."
  }
}

function Assert-MainBranch {
  $branch = (git -C $script:RepoRoot rev-parse --abbrev-ref HEAD).Trim()
  if ($branch -ne "main") {
    throw "Деплой идёт только с ветки main. Сейчас: $branch"
  }
}

function Get-RailwayToken {
  if ($env:RAILWAY_TOKEN) { return $env:RAILWAY_TOKEN.Trim() }
  $file = Join-Path $script:RepoRoot ".deploy\railway.token"
  if (Test-Path $file) {
    return (Get-Content -Raw -Path $file).Trim()
  }
  return $null
}

function Invoke-RailwayGraphql([string]$Query, [hashtable]$Variables) {
  $token = Get-RailwayToken
  if (-not $token) {
    throw "Нет Railway token. Положи его в .deploy\railway.token или задай переменную RAILWAY_TOKEN."
  }
  $payload = @{ query = $Query; variables = $Variables } | ConvertTo-Json -Depth 6 -Compress
  $headers = @{
    Authorization = "Bearer $token"
    "Content-Type" = "application/json"
  }
  $response = Invoke-RestMethod -Method Post -Uri $script:RailwayGraphql -Headers $headers -Body $payload
  if ($response.errors) {
    $msg = ($response.errors | ForEach-Object { $_.message }) -join "; "
    throw "Railway API: $msg"
  }
  return $response
}

function Publish-RailwayService([string]$Name, [string]$ServiceId) {
  Write-Step "Railway: $Name"
  $vars = @{
    environmentId = $script:RailwayEnvId
    serviceId     = $ServiceId
  }
  try {
    Invoke-RailwayGraphql @"
mutation(`$environmentId: String!, `$serviceId: String!) {
  serviceInstanceRedeploy(environmentId: `$environmentId, serviceId: `$serviceId)
}
"@ $vars | Out-Null
    Write-Host "Перезапуск $Name отправлен."
    return
  } catch {
    Write-Host "serviceInstanceRedeploy не сработал, пробую serviceInstanceDeployV2..." -ForegroundColor Yellow
  }

  Invoke-RailwayGraphql @"
mutation(`$environmentId: String!, `$serviceId: String!) {
  serviceInstanceDeployV2(environmentId: `$environmentId, serviceId: `$serviceId)
}
"@ $vars | Out-Null
  Write-Host "Деплой $Name отправлен."
}

function Wait-HttpOk([string]$Url, [int]$Tries = 20, [int]$DelaySec = 6) {
  for ($i = 1; $i -le $Tries; $i++) {
    try {
      $res = Invoke-WebRequest -Uri $Url -Method GET -UseBasicParsing -TimeoutSec 20
      if ($res.StatusCode -ge 200 -and $res.StatusCode -lt 400) {
        Write-Host "OK $($res.StatusCode) $Url"
        return $res
      }
    } catch {
      Write-Host "Жду $Url ($i/$Tries)"
    }
    Start-Sleep -Seconds $DelaySec
  }
  throw "Не дождался ответа: $Url"
}

function Wait-PagesWorkflow([datetime]$AfterUtc) {
  $api = "https://api.github.com/repos/$($script:GitHubRepo)/actions/runs?branch=main&per_page=8"
  $headers = @{ "User-Agent" = "truegamers-deploy"; Accept = "application/vnd.github+json" }
  for ($i = 1; $i -le 30; $i++) {
    $runs = Invoke-RestMethod -Uri $api -Headers $headers
    $run = $runs.workflow_runs |
      Where-Object {
        $_.name -eq "pages" -and ([datetime]$_.created_at).ToUniversalTime() -ge $AfterUtc
      } |
      Select-Object -First 1
    if ($run) {
      Write-Host ("Pages workflow: {0} / {1}" -f $run.status, $run.conclusion)
      if ($run.status -eq "completed") {
        if ($run.conclusion -ne "success") {
          throw "GitHub Pages workflow завершился со статусом $($run.conclusion). $($run.html_url)"
        }
        return
      }
    } else {
      Write-Host "Жду новый workflow pages ($i/30)"
    }
    Start-Sleep -Seconds 8
  }
  throw "GitHub Pages workflow не завершился вовремя."
}
