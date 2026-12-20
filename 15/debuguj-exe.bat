@echo off
setlocal
cd /d "%~dp0"
title PdfCraft - debugowanie EXE

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Nie znaleziono Node.js. Zainstaluj go ze strony https://nodejs.org i uruchom ten plik ponownie.
  pause
  exit /b 1
)

echo.
echo  Tryb debug PdfCraft (okno Electron z otwartymi narzedziami DevTools)
echo  ---------------------------------------------------------------
echo   [1] Zbuduj aplikacje i uruchom w trybie debug  (bez tworzenia EXE - szybko)
echo   [2] Uruchom gotowy release\PdfCraft.exe w trybie debug
echo.
choice /c 12 /n /m "Wybierz 1 lub 2: "
if errorlevel 2 goto :exe
goto :src

:src
echo.
echo [1/3] Zaleznosci aplikacji...
call npm install --no-audit --no-fund
if errorlevel 1 goto :fail
if not exist "node_modules\vite\bin\vite.js" (
  echo Brakuje node_modules\vite - czyszcze node_modules i instaluje od nowa...
  rmdir /s /q "node_modules"
  call npm install --no-audit --no-fund
  if errorlevel 1 goto :fail
)
if not exist "node_modules\vite\bin\vite.js" goto :fail

echo.
echo [2/3] Budowanie aplikacji (Vite)...
call npx vite build
if errorlevel 1 goto :fail
if not exist "desktop\app" mkdir "desktop\app"
copy /y "dist\index.html" "desktop\app\index.html" >nul
if errorlevel 1 goto :fail

echo.
echo [3/3] Start Electron w trybie debug...
pushd desktop
call npm install --no-audit --no-fund
if errorlevel 1 ( popd & goto :fail )
echo.
echo  Logi konsoli aplikacji i bledy beda wypisywane ponizej.
echo  W aplikacji: F12 = DevTools, F5 = przeladuj.
echo.
call npx electron . --debug
popd
echo.
echo Aplikacja zostala zamknieta.
pause
exit /b 0

:exe
if not exist "release\PdfCraft.exe" (
  echo.
  echo Nie znaleziono release\PdfCraft.exe - najpierw uruchom buduj-exe.bat.
  pause
  exit /b 1
)
echo.
echo Uruchamiam release\PdfCraft.exe w trybie debug (F12 = DevTools)...
set PDFCRAFT_DEBUG=1
"release\PdfCraft.exe" --debug
echo.
echo Aplikacja zostala zamknieta.
pause
exit /b 0

:fail
echo.
echo ***** BLAD - przewin okno w gore, aby zobaczyc przyczyne. *****
pause
exit /b 1
