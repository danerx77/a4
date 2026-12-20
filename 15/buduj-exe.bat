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
echo [2/4] Budowanie aplikacji (Vite)...
call npx vite build
if errorlevel 1 goto :fail

echo.
echo [3/4] Kopiowanie aplikacji do projektu desktopowego...
if exist "desktop\app" rmdir /s /q "desktop\app"
mkdir "desktop\app"
copy /y "dist\index.html" "desktop\app\index.html" >nul
if errorlevel 1 goto :fail

echo.
echo [4/4] Budowanie PdfCraft.exe (Electron) z nowa ikona. Pierwsze budowanie pobiera Electron (~100 MB)...
pushd desktop
call npm install
if errorlevel 1 ( popd & goto :fail )
set CSC_IDENTITY_AUTO_DISCOVERY=false
call npx electron-builder --win portable --x64
if errorlevel 1 ( popd & goto :fail )
popd
if not exist "release\PdfCraft.exe" goto :fail

echo.
echo ================================================================
echo  GOTOWE!  Plik EXE:  %~dp0release\PdfCraft.exe
echo  To jest wersja przenosna - nie wymaga instalacji.
echo  Pliki PDF mozesz otworzyc w programie: przeciagnij PDF na PdfCraft.exe
echo  lub kliknij PDF prawym przyciskiem - Otworz za pomoca - PdfCraft.exe.
echo  Jesli Windows nadal pokazuje stara ikone, odswiez ikony (zmien nazwe pliku EXE).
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
