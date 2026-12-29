@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0" 2>nul || exit /b 1
set "mode="
set "profile=--vulkan"
if not "%~3"=="" goto usage
if /i "%~1"=="--check" set "mode=--check"
if /i "%~1"=="--ai" set "mode=--open"
if /i "%~1"=="--test" set "mode=--serve"
if /i "%~1"=="--course" if "%~2"=="" goto course
if /i "%~1"=="--readback" if "%~2"=="" (
    set "mode=--open"
    set "profile=--readback"
    goto run
)
if "%~1%~2"=="" goto interactive
if not defined mode goto usage
if "%~2"=="" goto run
if /i "%~2"=="--vulkan" goto run
if /i "%~2"=="--cpu" set "profile=--cpu"
if /i "%~2"=="--cpu" goto run
if /i "%~2"=="--course" if "%mode%"=="--check" set "profile=--course"
if "%profile%"=="--course" goto run
if /i "%~2"=="--readback" if not "%mode%"=="--open" set "profile=--readback"
if "%profile%"=="--readback" goto run
:usage
echo Start.cmd --course ^| --readback ^| --ai [--cpu ^| --vulkan] ^| --test [--cpu ^| --vulkan ^| --readback] ^| --check [--course ^| --cpu ^| --vulkan ^| --readback]
exit /b 2

:interactive
set "oldPage="
for /f "tokens=2 delims=:" %%P in ('chcp') do set "oldPage=%%P"
if not defined oldPage exit /b 1
chcp 65001 >nul || exit /b 1
call :menu
set "result=%errorlevel%"
chcp %oldPage% >nul
exit /b %result%

:menu
echo [1] 只练课程，无需 Python 和模型
echo [2] Vulkan 对话，使用显卡和显存
echo [3] 只检查课程和 AI 环境，不加载模型
echo [4] CPU 对话，推理较慢，仍需模型和系统内存
echo [5] 餐厅跟读复核，只用本机英语识别，无需对话模型
choice /c 12345 /n /m "请选择 1 / 2 / 3 / 4 / 5 "
if errorlevel 6 exit /b 1
if errorlevel 5 goto readback
if errorlevel 4 goto cpu
if errorlevel 3 goto inspect
if errorlevel 2 goto ai
if errorlevel 1 goto course
exit /b 1

:inspect
set "mode=--check"
call :run
if errorlevel 1 goto fallback
pause
exit /b 0
:readback
set "profile=--readback"
goto ai
:cpu
set "profile=--cpu"
:ai
set "mode=--open"
call :run
if not errorlevel 1 exit /b 0
:fallback
echo 请参考 README.md 检查项目 .venv、模型和对应版本的 DLL。
choice /c YN /n /m "改为只练课程？[Y/N] "
if errorlevel 2 exit /b 1
if not errorlevel 1 exit /b 1
:course
call :staticFiles
if errorlevel 1 exit /b 1
start "" "%CD%\index.html"
exit /b %errorlevel%

:staticFiles
for %%F in (index.html course.js catalog.js restaurant.js study.js app.js) do if not exist "%%F" (
    echo Missing course file %%F. Restore the course files first.
    exit /b 1
)
exit /b 0

:run
if not exist "preflight.py" goto minimal
if not exist ".venv\Scripts\python.exe" goto systemCheck
".venv\Scripts\python.exe" -I -S -B -c "pass" >nul 2>nul
if errorlevel 1 goto systemCheck
if "%mode%"=="--check" goto projectCheck
".venv\Scripts\python.exe" -I -B -X utf8 -u preflight.py %mode% %profile% 2>nul
if errorlevel 3 goto failed
exit /b %errorlevel%

:projectCheck
".venv\Scripts\python.exe" -I -S -B -X utf8 -u preflight.py --check %profile% 2>nul
if errorlevel 3 goto systemCheck
exit /b %errorlevel%

:systemCheck
rem Never run the AI on a fallback interpreter or request installation from a launcher.
set "PYLAUNCHER_ALLOW_INSTALL="
set "PYTHON_MANAGER_AUTOMATIC_INSTALL=false"
set "NoDefaultCurrentDirectoryInExePath=1"
for %%P in (py.exe) do set "launcher=%%~$PATH:P"
for %%P in (python.exe) do set "python=%%~$PATH:P"
if not defined launcher goto tryPython
if /i not "%launcher:\WindowsApps\=%"=="%launcher%" goto tryPython
"%launcher%" -3 -I -S -B -X utf8 -u preflight.py --check %profile% 2>nul
if not errorlevel 3 goto fallbackResult
:tryPython
if not defined python goto minimal
if /i not "%python:\WindowsApps\=%"=="%python%" goto minimal
"%python%" -I -S -B -X utf8 -u preflight.py --check %profile% 2>nul
if errorlevel 3 goto minimal
:fallbackResult
if not "%profile%"=="--course" goto failed
exit /b %errorlevel%

:minimal
echo Python or preflight.py unavailable. Checking course file names only.
call :staticFiles
if errorlevel 1 exit /b 1
echo Course files found. Use Start.cmd --course.
if "%profile%"=="--course" exit /b 0
if "%profile%"=="--readback" goto failed
if not exist "llama\llama-server.exe" echo Missing model server.
if not exist "models\Qwen3-4B-Q4_K_M.gguf" echo Missing conversation model.
:failed
echo AI unavailable. Check project .venv and README.md or use Start.cmd --course.
exit /b 1
