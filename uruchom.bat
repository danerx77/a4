@echo off
setlocal EnableExtensions
title PdfForge - serwer lokalny
cd /d "%~dp0"

if exist "web\pdfcraft.wasm" goto :pick_server
echo Brak web\pdfcraft.wasm - najpierw buduje...
call "%~dp0buduj.bat" nopause
if errorlevel 1 goto :fail
echo.

:pick_server
where node >nul 2>nul
if errorlevel 1 goto :try_python

echo Uruchamiam serwer (Node) na http://localhost:8000
start "" http://localhost:8000
node tools\serve.mjs --port 8000 --host 127.0.0.1
echo.
echo Serwer zatrzymany.
goto :end

:try_python
where python >nul 2>nul
if errorlevel 1 goto :try_py
echo Uruchamiam serwer (Python) na http://localhost:8000
start "" http://localhost:8000
python -m http.server 8000 --directory web
echo.
echo Serwer zatrzymany.
goto :end

:try_py
where py >nul 2>nul
if errorlevel 1 goto :no_server
echo Uruchamiam serwer (Python) na http://localhost:8000
start "" http://localhost:8000
py -m http.server 8000 --directory web
echo.
echo Serwer zatrzymany.
goto :end

:no_server
echo [BLAD] Nie znaleziono Node.js ani Pythona.
echo        Zainstaluj Node.js 18+ (https://nodejs.org) albo Python 3.
echo        Mozesz tez otworzyc plik web\index.html bez serwera,
echo        ale czesc funkcji (wczytywanie plikow) moze nie dzialac.
goto :fail

:end
if "%~1"=="" pause
exit /b 0

:fail
echo.
if "%~1"=="" pause
exit /b 1
