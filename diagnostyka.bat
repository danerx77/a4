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
  echo   cargo: BRAK  ^(zainstaluj: https://rustup.rs^)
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
    echo   cel wasm32: BRAK ^(uruchom: przygotuj-srodowisko.bat^)
  ) else (
    echo   cel wasm32: OK
  )
)
where rc.exe >nul 2>nul
if errorlevel 1 (
  echo   rc.exe ^(ikona EXE^): BRAK - opcjonalne, EXE dostanie domyslna ikone
) else (
  echo   rc.exe ^(ikona EXE^): OK
)
echo.

echo [Node.js]
where node >nul 2>nul
if errorlevel 1 (
  echo   node: BRAK ^(tylko CSS/testy - https://nodejs.org^)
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
if exist "dist\PdfForge.exe" (
  for %%A in ("dist\PdfForge.exe") do echo   dist\PdfForge.exe: jest ^(%%~zA bajtow^)
) else (
  echo   dist\PdfForge.exe: BRAK ^(uruchom: buduj.bat^)
)
echo.

echo [Przegladarka do okna aplikacji]
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" echo   Edge: OK
if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" echo   Edge ^(64^): OK
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" echo   Chrome: OK
if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" echo   Chrome ^(x86^): OK
echo.

echo Log ostatniego uruchomienia: %LOCALAPPDATA%\PdfForge\last-run.log
echo.
echo Kolejnosc: przygotuj-srodowisko.bat -^> buduj.bat -^> uruchom.bat

if "%~1"=="" pause
exit /b 0
