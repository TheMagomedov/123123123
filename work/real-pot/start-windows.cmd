@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
if exist ".venv\Scripts\python.exe" goto ready
where py >nul 2>nul
if errorlevel 1 goto pythonpath
py -3 -m venv .venv
if errorlevel 1 goto failed
goto ready
:pythonpath
python -m venv .venv
if errorlevel 1 goto failed
:ready
.venv\Scripts\python.exe -m pip install --no-index --find-links lib pyserial==3.5
if errorlevel 1 goto failed
.venv\Scripts\python.exe app.py --lan
if errorlevel 1 goto failed
exit /b
:failed
echo Install Python 3.10+ and check that this folder is writable.
pause
