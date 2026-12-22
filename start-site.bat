@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [TrueGamers] Node.js was not found in PATH.
  echo Install Node.js from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)

set "PORT=%~1"
if "%PORT%"=="" set "PORT=8123"

echo [TrueGamers] Starting local site server on port %PORT% ...
start "TrueGamers server" cmd /k node "%~dp0tools\serve.js" %PORT%

echo [TrueGamers] Waiting for the server to start ...
timeout /t 2 /nobreak >nul

echo [TrueGamers] Creating a public link via Cloudflare ...
echo [TrueGamers] (first run downloads cloudflared once, about 55 MB)
echo.
node "%~dp0tools\tunnel.js" %PORT%

echo.
echo [TrueGamers] Tunnel stopped.
echo Close the "TrueGamers server" window to stop the local server too.
pause
endlocal
