@echo off
rem ===========================================================================================
rem  PdfForge - jednorazowe przygotowanie srodowiska budowania.
rem  Okno NIE zamyka sie samo (cmd /k) - po kazdym kroku widac, czy dzialalo, czy nie.
rem ===========================================================================================
if /i not "%~1"=="__run" (
  cmd /k ""%~f0" __run"
  exit /b
)
setlocal EnableExtensions
cd /d "%~dp0"
title PdfForge - przygotowanie srodowiska (jednorazowo)
where node >nul 2>nul && node "%~dp0scripts\preflight.mjs"
set "ERRORS=0"

echo.
echo  ================================================================
echo   PdfForge - jednorazowe przygotowanie srodowiska budowania
echo  ================================================================
echo   Instaluje w SYSTEMIE wszystko, czego potrzeba do budowy programu:
echo    - Node.js (jesli go brak - przez winget),
echo    - zaleznosci aplikacji i Electrona  -^>  %LOCALAPPDATA%\PdfForge\toolchain
echo    - pamiec podreczna npm / Electron   -^>  %LOCALAPPDATA%\PdfForge\cache
echo   Pozniej uruchom.bat / buduj-exe.bat / debuguj-exe.bat korzystaja z tych
echo   plikow i dzialaja w kilkadziesiat sekund.
echo.

echo [0/4] Sprawdzam Node.js...
where node >nul 2>nul
if errorlevel 1 goto :no_node
for /f "delims=" %%V in ('node --version') do echo        Node.js %%V - OK
goto :have_node

:no_node
echo        Brak Node.js - probuje zainstalowac przez winget...
where winget >nul 2>nul
if errorlevel 1 (
  echo.
  echo  [BLAD] Nie znaleziono winget. Zainstaluj Node.js LTS recznie ze strony https://nodejs.org
  echo         a potem uruchom ten plik ponownie.
  goto :finish
)
winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
echo.
echo  Node.js zainstalowany. ZAMKNIJ to okno i uruchom przygotuj-srodowisko.bat jeszcze raz (nowy PATH).
goto :finish

:have_node
if not defined PDFFORGE_HOME set "PDFFORGE_HOME=%LOCALAPPDATA%\PdfForge"
echo.
echo [1/4] Zapisuje zmienne srodowiskowe uzytkownika (pamiec podreczna w systemie)...
setx PDFFORGE_HOME "%PDFFORGE_HOME%" >nul
setx ELECTRON_CACHE "%PDFFORGE_HOME%\cache\electron" >nul
setx ELECTRON_BUILDER_CACHE "%PDFFORGE_HOME%\cache\electron-builder" >nul
echo        OK: %PDFFORGE_HOME%

echo.
echo [2/4] Instalacja zaleznosci (jednorazowo, kilka minut). Gdy skladowisko w systemie
echo        zawiedzie, skrypt sam przejdzie na zwykle node_modules w projekcie...
call "%~dp0scripts\env.cmd" app desktop
if errorlevel 1 (
  echo  [BLAD] Instalacja zaleznosci nie powiodla sie. Sprawdz internet i przewin okno w gore.
  set /a ERRORS+=1
) else (
  echo        OK: zaleznosci gotowe.
)

echo.
echo [3/4] Pobieranie Electrona do pamieci podrecznej systemu...
if exist "desktop\node_modules\electron\install.js" (
  pushd desktop
  node node_modules\electron\install.js
  if errorlevel 1 ( echo  [BLAD] Nie udalo sie pobrac Electrona. & set /a ERRORS+=1 ) else ( echo        OK: Electron pobrany. )
  popd
) else (
  echo  [uwaga] Brak desktop\node_modules\electron - krok pominiety.
  set /a ERRORS+=1
)

echo.
echo [4/4] Kontrola ikony...
node scripts\check-icon.mjs
if errorlevel 1 ( echo  [BLAD] Kontrola ikony nie powiodla sie. & set /a ERRORS+=1 ) else ( echo        OK: ikona poprawna. )

:finish
echo.
echo  ================================================================
if "%ERRORS%"=="0" (
  echo   WYNIK: wszystko dziala. Od teraz: uruchom.bat, buduj-exe.bat, debuguj-exe.bat
  echo   nie instaluja juz niczego od nowa ^(chyba ze zmieni sie package.json^).
) else (
  echo   WYNIK: wystapily bledy ^(%ERRORS%^). Przewin okno w gore - tam jest przyczyna.
  echo   Mozesz uruchomic buduj-exe.bat i wybrac metode 4 ^(lokalna^) albo 7 ^(automat^).
)
echo  ================================================================
echo.
echo  Okno zostaje otwarte. Aby je zamknac wpisz  exit  albo kliknij X.
exit /b 0
