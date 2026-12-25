@echo off
rem  PdfForge - wersja webowa: lokalny serwer + przegladarka
setlocal EnableExtensions
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto :try_python
if not exist "web\pdfcraft.wasm" goto :build

echo Serwer: http://localhost:8000
start "" http://localhost:8000
node tools\serve.mjs --port 8000 --host 127.0.0.1
echo.
echo Serwer zatrzymany.
if "%~1"=="" pause
exit /b 0

:build
echo Brak web\pdfcraft.wasm - buduje wersje web...
call "%~dp0buduj-web.bat" nopause
if errorlevel 1 goto :fail
goto :done

:try_python
where python >nul 2>nul
if errorlevel 1 goto :no_server
echo Serwer (Python): http://localhost:8000
start "" http://localhost:8000
python -m http.server 8000 --directory web
if "%~1"=="" pause
exit /b 0

:done
where node >nul 2>nul
if errorlevel 1 goto :try_python
start "" http://localhost:8000
node tools\serve.mjs --port 8000 --host 127.0.0.1
if "%~1"=="" pause
exit /b 0

:no_server
echo [BLAD] Nie znaleziono Node.js ani Pythona.
goto :fail

:fail
if "%~1"=="" pause
exit /b 1
