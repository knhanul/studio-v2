@echo off
setlocal
chcp 65001 >nul
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON "%~dp0engine\export.mjs" "%~1" "%~2"
pause
