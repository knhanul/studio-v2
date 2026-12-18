@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
set "ELECTRON_RUN_AS_NODE="
where node >nul 2>&1 || goto missing
where npm >nul 2>&1 || goto missing
if not exist "node_modules\electron\dist\electron.exe" (
  call npm ci || goto installFail
)
call npm start
if errorlevel 1 goto startFail
exit /b 0
:missing
echo Node.js or npm was not found. Install Node.js 24 LTS and reopen this window.
goto fail
:installFail
echo Package installation failed. See npm ci output above.
goto fail
:startFail
echo Build or startup failed. Check the first error printed above.
:fail
pause
exit /b 1
