@echo off
rem  PdfForge - uruchamia wersje debug (widac logi w konsoli)
setlocal EnableExtensions
cd /d "%~dp0"
title PdfForge - debug

where cargo >nul 2>nul
if errorlevel 1 (
  echo [BLAD] Nie znaleziono cargo - zainstaluj Rust: https://rustup.rs
  pause
  exit /b 1
)

if not exist "web\pdfcraft.wasm" (
  echo Brak web\pdfcraft.wasm - buduje wersje web...
  call "%~dp0buduj-web.bat" nopause
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

echo Uruchamiam PdfForge (debug, logi ponizej)...
cargo run -p pdfcraft-desktop -- %*
echo.
echo Proces zakonczony (kod %errorlevel%).
pause
exit /b 0
