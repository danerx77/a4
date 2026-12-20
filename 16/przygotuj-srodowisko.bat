@echo off
setlocal
cd /d "%~dp0"
title PdfCraft - przygotowanie srodowiska (jednorazowo)
echo.
echo  ================================================================
echo   PdfCraft - jednorazowe przygotowanie srodowiska budowania
echo  ================================================================
echo   Instaluje w SYSTEMIE wszystko, czego potrzeba do budowy programu:
echo    - Node.js (jesli go brak - przez winget),
echo    - zaleznosci aplikacji i Electrona  ->  %LOCALAPPDATA%\PdfCraft\toolchain
echo    - pamiec podreczna npm / Electron   ->  %LOCALAPPDATA%\PdfCraft\cache
echo   Pozniej uruchom.bat / buduj-exe.bat / debuguj-exe.bat korzystaja z tych
echo   plikow (takze w nowych wersjach programu) i dzialaja w kilkadziesiat sekund.
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [0/3] Brak Node.js - probuje zainstalowac przez winget...
  where winget >nul 2>nul
  if errorlevel 1 (
    echo Nie znaleziono winget. Zainstaluj Node.js LTS recznie: https://nodejs.org  i uruchom ten plik ponownie.
    pause
    exit /b 1
  )
  winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
  echo.
  echo Node.js zainstalowany. ZAMKNIJ to okno i uruchom przygotuj-srodowisko.bat jeszcze raz (nowy PATH).
  pause
  exit /b 0
)

if not defined PDFCRAFT_HOME set "PDFCRAFT_HOME=%LOCALAPPDATA%\PdfCraft"
echo [1/3] Zapisuje zmienne srodowiskowe uzytkownika (pamiec podreczna w systemie)...
setx PDFCRAFT_HOME "%PDFCRAFT_HOME%" >nul
setx ELECTRON_CACHE "%PDFCRAFT_HOME%\cache\electron" >nul
setx ELECTRON_BUILDER_CACHE "%PDFCRAFT_HOME%\cache\electron-builder" >nul

echo.
echo [2/3] Instalacja zaleznosci (jednorazowo, kilka minut)...
call "%~dp0scripts\env.cmd" app desktop
if errorlevel 1 goto :fail

echo.
echo [3/3] Pobieranie Electrona do pamieci podrecznej systemu...
if exist "desktop\node_modules\electron\install.js" (
  pushd desktop
  node node_modules\electron\install.js
  popd
)
node scripts\check-icon.mjs

echo.
echo  ================================================================
echo   GOTOWE. Od teraz: uruchom.bat, buduj-exe.bat, debuguj-exe.bat
echo   nie instaluja juz niczego od nowa (chyba ze zmieni sie package.json).
echo  ================================================================
pause
exit /b 0

:fail
echo.
echo ***** BLAD - przewin okno w gore, aby zobaczyc przyczyne. *****
pause
exit /b 1
