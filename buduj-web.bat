@echo off
rem  PdfForge - buduje tylko wersje webowa (wasm + CSS) do katalogu web\
if /i "%~1"=="__run" goto :run
if /i "%~1"=="nopause" goto :run
cmd /k ""%~f0" __run %*"
exit /b

:run
if /i "%~1"=="__run" shift
setlocal EnableExtensions
cd /d "%~dp0"
title PdfForge - budowanie wersji web

where cargo >nul 2>nul
if errorlevel 1 goto :no_cargo

echo [1/2] Kompiluje wasm...
cargo build --release -p pdfcraft --target wasm32-unknown-unknown
if errorlevel 1 goto :build_failed
if not exist "web" mkdir "web"
copy /y "target\wasm32-unknown-unknown\release\pdfcraft.wasm" "web\pdfcraft.wasm" >nul
if errorlevel 1 goto :build_failed
echo        OK: web\pdfcraft.wasm

echo [2/2] Buduje style (Tailwind)...
if not exist "tools\node_modules\.bin\tailwindcss.cmd" goto :no_tools
call npm --prefix tools run css
if errorlevel 1 goto :css_failed
echo        OK: web\app.css
goto :done

:no_tools
echo        UWAGA: brak tools\node_modules - zostawiam obecny web\app.css

:done
echo.
echo Gotowe: katalog web\ (uruchom-web.bat)
goto :end

:no_cargo
echo [BLAD] Nie znaleziono cargo - zainstaluj Rust: https://rustup.rs
goto :fail
:build_failed
echo [BLAD] Kompilacja wasm nie powiodla sie - uruchom przygotuj-srodowisko.bat
goto :fail
:css_failed
echo [BLAD] Tailwind nie zbudowal CSS - uruchom: npm --prefix tools install
goto :fail

:end
exit /b 0
:fail
echo.
exit /b 1
