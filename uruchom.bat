@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

if not exist "web\pdfcraft.wasm" (
  echo Brak web\pdfcraft.wasm - najpierw buduje...
  call buduj.bat
  if errorlevel 1 exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
  echo [blad] Brak Node.js. Zainstaluj: https://nodejs.org
  exit /b 1
)

echo Otwieram http://localhost:8000 ...
start "" http://localhost:8000
node tools\serve.mjs --port 8000 --host 127.0.0.1
