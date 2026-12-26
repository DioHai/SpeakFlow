@echo off
cd /d "%~dp0"
echo SpeakFlow - Loading local models...
if /i "%~1"=="--test" goto test
".venv\Scripts\python.exe" -X utf8 -u dialog.py --open
goto end
:test
".venv\Scripts\python.exe" -X utf8 -u dialog.py
:end
if errorlevel 1 pause
