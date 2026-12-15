@echo off
setlocal
cd /d "%~dp0"
title PdfCraft - budowanie pliku EXE

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Nie znaleziono Node.js. Zainstaluj go ze strony https://nodejs.org i uruchom ten plik ponownie.
  pause
  exit /b 1
)

echo.
echo [1/4] Instalacja zaleznosci aplikacji...
call npm install
if errorlevel 1 goto :fail

echo.
echo [2/4] Budowanie aplikacji (Vite)...
call npm run build
if errorlevel 1 goto :fail

echo.
echo [3/4] Kopiowanie aplikacji do projektu desktopowego...
if not exist "desktop\app" mkdir "desktop\app"
copy /y "dist\index.html" "desktop\app\index.html" >nul
if errorlevel 1 goto :fail

echo.
echo [4/4] Budowanie PdfCraft.exe (Electron). Pierwsze budowanie pobiera Electron (~100 MB)...
pushd desktop
call npm install
if errorlevel 1 ( popd & goto :fail )
set CSC_IDENTITY_AUTO_DISCOVERY=false
call npx electron-builder --win portable --x64
if errorlevel 1 ( popd & goto :fail )
popd

echo.
echo ================================================================
echo  GOTOWE!  Plik EXE:  %~dp0release\PdfCraft.exe
echo  To jest wersja przenosna - nie wymaga instalacji.
echo ================================================================
echo.
if exist "release" explorer "release"
pause
exit /b 0

:fail
echo.
echo ***** BLAD - budowanie przerwane. Przewin okno w gore, aby zobaczyc przyczyne. *****
echo Wskazowka: uruchom plik debuguj-exe.bat, aby zobaczyc aplikacje z konsola DevTools.
pause
exit /b 1
