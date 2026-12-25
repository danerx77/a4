@echo off
setlocal EnableExtensions
title PdfForge - testy
cd /d "%~dp0"

echo ================================================
echo  PdfForge - testy
echo ================================================
echo.

echo [1/5] Silnik PDF (cargo test -p pdfcore)...
cargo test -p pdfcore
if errorlevel 1 goto :error
echo.

echo [2/5] Aplikacja / komendy UI (cargo test -p pdfcraft)...
cargo test -p pdfcraft
if errorlevel 1 goto :error
echo.

where node >nul 2>nul
if errorlevel 1 goto :no_node

echo [3/5] Test dymny wasm (tools\smoke.mjs)...
node tools\smoke.mjs
if errorlevel 1 goto :error
echo.

echo [4/5] Pokrycie komend UI (tools\cmd-coverage.mjs)...
node tools\cmd-coverage.mjs
if errorlevel 1 goto :error
echo.

if not exist "tools\node_modules\jsdom" goto :no_jsdom

echo [5/5] Test UI w jsdom (tools\dom-smoke.mjs)...
node tools\dom-smoke.mjs
if errorlevel 1 goto :error
goto :ok

:no_jsdom
echo [5/5] UWAGA: brak jsdom - pomijam test UI
echo        (npm --prefix tools install)

:ok
echo.
echo Wszystkie testy zakonczone pomyslnie.
goto :end

:no_node
echo UWAGA: brak Node.js - pomijam testy dymne (3-5).
goto :end

:error
echo.
echo [BLAD] Testy nie powiodly sie - szczegoly powyzej.
goto :fail

:end
if "%~1"=="" pause
exit /b 0

:fail
echo.
if "%~1"=="" pause
exit /b 1
