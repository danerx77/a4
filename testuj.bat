@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

echo === Testy silnika PDF ===
cargo test -p pdfcore
if errorlevel 1 goto :error

echo.
echo === Testy aplikacji [komendy UI] ===
cargo test -p pdfcraft
if errorlevel 1 goto :error

where node >nul 2>nul
if errorlevel 1 (
  echo [uwaga] Brak Node.js - pomijam testy dymne.
  exit /b 0
)

echo.
echo === Test dymny wasm ===
node tools\smoke.mjs
if errorlevel 1 goto :error

echo.
echo === Pokrycie komend UI ===
node tools\cmd-coverage.mjs
if errorlevel 1 goto :error

if exist "tools\node_modules\jsdom" (
  echo.
  echo === Test UI w jsdom ===
  node tools\dom-smoke.mjs
  if errorlevel 1 goto :error
) else (
  echo [uwaga] Brak jsdom - pomijam test UI [npm --prefix tools install].
)

echo.
echo Wszystkie testy zakonczone pomyslnie.
exit /b 0

:error
echo.
echo [blad] Testy nie powiodly sie.
exit /b 1
