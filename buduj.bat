@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

where cargo >nul 2>nul
if errorlevel 1 (
  echo [blad] Nie znaleziono cargo. Zainstaluj Rust: https://rustup.rs
  exit /b 1
)

echo === 1/3  Kompilacja WebAssembly [release] ===
cargo build --offline --release -p pdfcraft --target wasm32-unknown-unknown
if errorlevel 1 (
  echo.
  echo Ponawiam bez --offline ...
  cargo build --release -p pdfcraft --target wasm32-unknown-unknown
  if errorlevel 1 goto :error
)
if not exist web mkdir web
copy /y "target\wasm32-unknown-unknown\release\pdfcraft.wasm" "web\pdfcraft.wasm" >nul
if errorlevel 1 goto :error

echo.
echo === 2/3  Style i ikony [Tailwind + Lucide] ===
if exist "tools\node_modules\.bin\tailwindcss.cmd" (
  pushd tools
  call npm run css --silent
  set "CSS_ERR=%errorlevel%"
  popd
  if not "%CSS_ERR%"=="0" goto :error
) else (
  echo [uwaga] Brak tools\node_modules - uruchom przygotuj-srodowisko.bat
  echo         Zostawiam obecny web\app.css.
)

echo.
echo === 3/3  Test dymny ===
where node >nul 2>nul
if errorlevel 1 (
  echo [uwaga] Brak Node.js - pomijam test dymny.
) else (
  node tools\smoke.mjs
  if errorlevel 1 goto :error
)

echo.
echo Gotowe. Uruchom: uruchom.bat
exit /b 0

:error
echo.
echo [blad] Budowanie nie powiodlo sie.
exit /b 1
