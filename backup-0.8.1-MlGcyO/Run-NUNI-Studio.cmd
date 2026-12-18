@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
where node >nul 2>&1 || goto fail
if not exist "node_modules\electron\dist\electron.exe" (
  call npm ci || goto fail
)
call npm start
if errorlevel 1 goto fail
exit /b
:fail
echo Please check Node.js 24 LTS, npm and internet access.
pause
