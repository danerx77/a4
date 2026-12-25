@echo off
setlocal EnableExtensions
title PdfForge - budowanie
cd /d "%~dp0"

echo ================================================
echo  PdfForge - budowanie wersji Rust (WebAssembly)
echo ================================================
echo.

echo [1/4] Sprawdzam Rust...
where cargo >nul 2>nul
if errorlevel 1 goto :no_cargo
echo.

echo [2/4] Kompiluje wasm (moze potrwac kilka minut)...
cargo build --release -p pdfcraft --target wasm32-unknown-unknown
if errorlevel 1 goto :build_failed

if not exist "web" mkdir "web"
copy /y "target\wasm32-unknown-unknown\release\pdfcraft.wasm" "web\pdfcraft.wasm" >nul
if errorlevel 1 goto :copy_failed
echo        OK: web\pdfcraft.wasm
echo.

echo [3/4] Buduje style (Tailwind)...
if not exist "tools\node_modules\.bin\tailwindcss.cmd" goto :no_tools
call npm --prefix tools run css
if errorlevel 1 goto :css_failed
echo        OK: web\app.css
goto :tests

:no_tools
echo        UWAGA: brak tools\node_modules - zostawiam obecny web\app.css
echo        Aby zbudowac CSS od nowa: przygotuj-srodowisko.bat

:tests
echo.
echo [4/4] Test dymny (prawdziwy wasm)...
where node >nul 2>nul
if errorlevel 1 goto :no_node_test
node tools\smoke.mjs
if errorlevel 1 goto :test_failed
echo        OK
goto :done

:no_node_test
echo        UWAGA: brak Node.js - pomijam test

:done
echo.
echo Gotowe. Uruchom aplikacje: uruchom.bat
goto :end

:no_cargo
echo.
echo [BLAD] Nie znaleziono cargo (Rust).
echo        1. Zainstaluj Rust: https://rustup.rs
echo        2. Uruchom: przygotuj-srodowisko.bat
echo        3. Potem: buduj.bat
goto :fail

:build_failed
echo.
echo [BLAD] Kompilacja nie powiodla sie.
echo        Najczestsza przyczyna: brak celu wasm32-unknown-unknown.
echo        Uruchom: przygotuj-srodowisko.bat
goto :fail

:copy_failed
echo.
echo [BLAD] Nie udalo sie skopiowac pliku wasm do katalogu web.
goto :fail

:css_failed
echo.
echo [BLAD] Tailwind nie zbudowal CSS.
echo        Sprobuj: npm --prefix tools install
goto :fail

:test_failed
echo.
echo [BLAD] Test dymny nie powiodl sie - szczegoly powyzej.
goto :fail

:end
if "%~1"=="" pause
exit /b 0

:fail
echo.
if "%~1"=="" pause
exit /b 1
