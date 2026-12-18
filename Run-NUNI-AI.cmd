@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  py -3.12 -m venv .venv || python -m venv .venv || goto fail
)
if not exist ".venv\nuni-asr-03.ok" (
  ".venv\Scripts\python.exe" -m pip install -r engine\requirements.txt || goto fail
  echo OK > ".venv\nuni-asr-03.ok"
)
".venv\Scripts\python.exe" engine\studio.py
if errorlevel 1 goto fail
exit /b
:fail
echo Check Python 3.12, internet access and port 18763.
pause
