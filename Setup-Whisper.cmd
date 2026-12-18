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
echo Whisper ready.
pause
exit /b
:fail
echo Check Python 3.12 and internet access.
pause
