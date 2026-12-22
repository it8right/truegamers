@echo off
cd /d "%~dp0"
echo Deploy TrueGamers...
git add site deploy deploy.bat
git diff --cached --quiet
if errorlevel 1 git commit -m "Deploy site and Mini App"
git push origin main
echo.
echo Wait 1-2 minutes, then open on the phone:
echo https://it8right.github.io/truegamers/
echo https://it8right.github.io/truegamers/app/
pause
