@echo off
setlocal EnableExtensions
title PdfForge - przygotowanie srodowiska
cd /d "%~dp0"

echo ================================================
echo  PdfForge - przygotowanie srodowiska
echo  (Rust + cel wasm32 + narzedzia z katalogu tools)
echo ================================================
echo.

echo [1/4] Sprawdzam Rust...
where cargo >nul 2>nul
if errorlevel 1 goto :no_cargo
for /f "delims=" %%v in ('cargo --version 2^>nul') do echo        %%v
for /f "delims=" %%v in ('rustc --version 2^>nul') do echo        %%v
echo.

echo [2/4] Dodaje cel wasm32-unknown-unknown...
where rustup >nul 2>nul
if errorlevel 1 goto :no_rustup
rustup target add wasm32-unknown-unknown
if errorlevel 1 goto :target_failed
echo        OK
goto :node

:no_rustup
echo        UWAGA: nie znaleziono rustup.
echo        Sprawdz recznie, czy masz cel wasm32:
echo            rustc --print target-list ^| findstr wasm32
echo.

:node
echo [3/4] Sprawdzam Node.js...
where npm >nul 2>nul
if errorlevel 1 goto :no_node
for /f "delims=" %%v in ('node --version 2^>nul') do echo        Node %%v
echo.

echo [4/4] Instaluje narzedzia (Tailwind CSS, Lucide, jsdom)...
call npm --prefix tools install --no-audit --no-fund
if errorlevel 1 goto :npm_failed
echo        OK
echo.
echo Gotowe. Teraz uruchom: buduj.bat
goto :end

:no_cargo
echo.
echo [BLAD] Nie znaleziono cargo (Rust).
echo        1. Zainstaluj Rust ze strony https://rustup.rs
echo        2. Uruchom ponownie: przygotuj-srodowisko.bat
goto :fail

:target_failed
echo.
echo [BLAD] Nie udalo sie dodac celu wasm32-unknown-unknown.
echo        Sprobuj recznie: rustup target add wasm32-unknown-unknown
goto :fail

:no_node
echo.
echo [BLAD] Nie znaleziono Node.js / npm.
echo        Zainstaluj Node.js 18+ ze strony https://nodejs.org
echo        (Node jest potrzebny tylko do zbudowania CSS i testow.)
goto :fail

:npm_failed
echo.
echo [BLAD] npm install nie powiodl sie.
echo        Sprawdz polaczenie z internetem i uruchom ponownie.
goto :fail

:end
if "%~1"=="" pause
exit /b 0

:fail
echo.
if "%~1"=="" pause
exit /b 1
