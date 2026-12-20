@echo off
setlocal
cd /d "%~dp0"
title PdfCraft - budowanie pliku EXE
set "T0=%time%"

echo.
echo [1/5] Zaleznosci (z systemu: %LOCALAPPDATA%\PdfCraft\toolchain - instalacja tylko gdy brakuje lub zmienil sie package.json)...
call "%~dp0scripts\env.cmd" app desktop
if errorlevel 1 goto :fail
if not exist "node_modules\vite\bin\vite.js" goto :fail

echo.
echo [2/5] Kontrola ikony (musi byc ta wlasciwa - czerwona kartka z P i olowkiem)...
node scripts\check-icon.mjs
if errorlevel 1 goto :fail

echo.
echo [3/5] Budowanie aplikacji (Vite)...
call npx vite build
if errorlevel 1 goto :fail

echo.
echo [4/5] Kopiowanie aplikacji do projektu desktopowego...
if exist "desktop\app" rmdir /s /q "desktop\app"
mkdir "desktop\app"
copy /y "dist\index.html" "desktop\app\index.html" >nul
if errorlevel 1 goto :fail

echo.
echo [5/5] Budowanie PdfCraft.exe (Electron). Pliki Electrona sa pobierane tylko raz i trzymane w systemie...
pushd desktop
call npx electron-builder --win portable --x64
if errorlevel 1 ( popd & goto :fail )
popd
if not exist "release\PdfCraft.exe" goto :fail

echo.
echo ================================================================
echo  GOTOWE!  Plik EXE:  %~dp0release\PdfCraft.exe
echo  Start: %T0%   Koniec: %time%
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
echo Wskazowka: uruchom przygotuj-srodowisko.bat, a potem debuguj-exe.bat (DevTools w oknie aplikacji).
pause
exit /b 1
