@echo off
setlocal EnableExtensions
title PdfForge - diagnostyka srodowiska
cd /d "%~dp0"

echo ================================================
echo  PdfForge - diagnostyka srodowiska
echo ================================================
echo Katalog projektu: %CD%
echo.

echo [Rust]
where cargo >nul 2>nul
if errorlevel 1 (
  echo   cargo: BRAK
) else (
  for /f "delims=" %%v in ('cargo --version 2^>nul') do echo   %%v
)
where rustc >nul 2>nul
if errorlevel 1 (
  echo   rustc: BRAK
) else (
  for /f "delims=" %%v in ('rustc --version 2^>nul') do echo   %%v
)
where rustup >nul 2>nul
if errorlevel 1 (
  echo   rustup: BRAK
) else (
  for /f "delims=" %%v in ('rustup --version 2^>nul') do echo   %%v
  rustup target list --installed 2>nul | findstr /i wasm32 >nul
  if errorlevel 1 (
    echo   cel wasm32: BRAK ^(uruchom: rustup target add wasm32-unknown-unknown^)
  ) else (
    echo   cel wasm32: OK
  )
)
echo.

echo [Node.js]
where node >nul 2>nul
if errorlevel 1 (
  echo   node: BRAK
) else (
  for /f "delims=" %%v in ('node --version 2^>nul') do echo   Node %%v
)
if exist "tools\node_modules\.bin\tailwindcss.cmd" (
  echo   narzedzia w tools\node_modules: OK
) else (
  echo   narzedzia w tools\node_modules: BRAK ^(uruchom: przygotuj-srodowisko.bat^)
)
echo.

echo [Pliki aplikacji]
if exist "web\pdfcraft.wasm" (
  echo   web\pdfcraft.wasm: jest
) else (
  echo   web\pdfcraft.wasm: BRAK ^(uruchom: buduj.bat^)
)
if exist "web\app.css" (
  echo   web\app.css: jest
) else (
  echo   web\app.css: BRAK
)
echo.

echo Gotowe. Jesli cos jest BRAK - uruchom przygotuj-srodowisko.bat, potem buduj.bat.
echo.

if "%~1"=="" pause
exit /b 0
