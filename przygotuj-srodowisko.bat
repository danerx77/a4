@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

echo === Sprawdzam Rust ===
where cargo >nul 2>nul
if errorlevel 1 (
  echo [blad] Brak Rusta. Zainstaluj z https://rustup.rs i uruchom ten plik ponownie.
  exit /b 1
)
cargo --version

echo.
echo === Dodaje cel wasm32-unknown-unknown ===
rustup target add wasm32-unknown-unknown
if errorlevel 1 echo [uwaga] Nie udalo sie dodac celu - jesli jest juz zainstalowany, to OK.

echo.
echo === Sprawdzam Node.js ===
where npm >nul 2>nul
if errorlevel 1 (
  echo [blad] Brak Node.js/npm. Zainstaluj z https://nodejs.org
  exit /b 1
)
node --version

echo.
echo === Instaluje narzedzia [Tailwind CSS + Lucide + jsdom] ===
pushd tools
call npm install --no-audit --no-fund
set "NPM_ERR=%errorlevel%"
popd
if not "%NPM_ERR%"=="0" exit /b 1

echo.
echo Srodowisko gotowe. Teraz uruchom: buduj.bat
exit /b 0
