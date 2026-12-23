@echo off
setlocal
cd /d "%~dp0"
set PYTHONUTF8=1
if not exist ".venv\Scripts\python.exe" (
  py -3.12 -m venv .venv 2>nul
  if not exist ".venv\Scripts\python.exe" python -m venv .venv
)
if not exist ".venv\Scripts\python.exe" (
  echo Python 3.12 x64 est necessaire.
  pause
  exit /b 1
)
".venv\Scripts\python.exe" -c "import numpy, onnxruntime, tokenizers" >nul 2>&1
if errorlevel 1 (
  echo Installation des dependances ATLAS...
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt
  if errorlevel 1 (
    echo L'installation a echoue. Verifiez votre connexion Internet.
    pause
    exit /b 1
  )
)
if /i "%~1"=="--eval" (
  ".venv\Scripts\python.exe" evaluate.py
  pause
  exit /b %errorlevel%
)
".venv\Scripts\python.exe" app.py --port 8766
if errorlevel 1 pause
