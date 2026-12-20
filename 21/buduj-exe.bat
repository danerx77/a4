@echo off
rem ===========================================================================================
rem  PdfForge - budowanie EXE z WYBOREM METODY.
rem  Okno NIE zamyka sie samo (cmd /k) - zawsze widac wynik. Mozna podac numer metody jako argument:  buduj-exe.bat 2
rem ===========================================================================================
if /i not "%~1"=="__run" (
  cmd /k ""%~f0" __run %*"
  exit /b
)
shift
setlocal EnableExtensions
cd /d "%~dp0"
title PdfForge - budowanie
where node >nul 2>nul && node "%~dp0scripts\preflight.mjs"
set "T0=%time%"
set "CHOICE_ARG=%~1"

if defined CHOICE_ARG goto :dispatch

:menu
echo.
echo  ================================================================
echo   PdfForge - wybierz sposob budowania
echo  ================================================================
echo   [1] SZYBKA (zalecana, a4/16)
echo       zaleznosci raz w systemie (%LOCALAPPDATA%\PdfForge\toolchain),
echo       w projekcie tylko dowiazania. Kolejne budowania: kilkadziesiat sekund.
echo   [2] KLASYCZNA (a4/14)
echo       npm install w projekcie i w desktop\, npm run build, electron-builder.
echo   [3] KLASYCZNA + NAPRAWA (a4/15)
echo       jak 2, ale przy bledzie kasuje node_modules i instaluje od nowa.
echo   [4] LOKALNA (awaryjna)
echo       zwykle node_modules w projekcie, bez wspolnego skladowiska w systemie.
echo   [5] FOLDER bez pakowania (najszybszy EXE)
echo       release\win-unpacked\PdfForge.exe - bez jednego pliku przenosnego.
echo   [6] TYLKO APLIKACJA (bez EXE)
echo       powstaje dist\index.html - jeden plik, otwierany w przegladarce.
echo   [7] AUTOMAT - probuje kolejno 1, 4, 2, 3 az sie uda
echo   [Q] Wyjscie
echo  ================================================================
choice /c 1234567Q /n /m "Wybierz 1-7 albo Q: "
set "CH=%errorlevel%"
if "%CH%"=="8" goto :quit
set "CHOICE_ARG=%CH%"

:dispatch
if "%CHOICE_ARG%"=="1" ( call :m1 & goto :after )
if "%CHOICE_ARG%"=="2" ( call :m2 & goto :after )
if "%CHOICE_ARG%"=="3" ( call :m3 & goto :after )
if "%CHOICE_ARG%"=="4" ( call :m4 & goto :after )
if "%CHOICE_ARG%"=="5" ( call :m5 & goto :after )
if "%CHOICE_ARG%"=="6" ( call :m6 & goto :after )
if "%CHOICE_ARG%"=="7" goto :auto
echo Nieznana metoda "%CHOICE_ARG%".
set "CHOICE_ARG="
goto :menu

:auto
for %%M in (1 4 2 3) do (
  echo.
  echo ---------- AUTOMAT: probuje metode %%M ----------
  call :m%%M
  if not errorlevel 1 goto :ok
  echo ---------- metoda %%M nie powiodla sie, probuje nastepna ----------
)
goto :fail

:after
if errorlevel 1 goto :fail
goto :ok

:ok
echo.
echo ================================================================
echo  GOTOWE!
if exist "release\PdfForge.exe" echo  Plik EXE (przenosny):  %~dp0release\PdfForge.exe
if exist "release\win-unpacked\PdfForge.exe" echo  Plik EXE (folder):     %~dp0release\win-unpacked\PdfForge.exe
if exist "dist\index.html" echo  Aplikacja (1 plik):    %~dp0dist\index.html
echo  Start: %T0%   Koniec: %time%
echo  PDF mozesz otworzyc w programie: przeciagnij plik na PdfForge.exe
echo  albo prawy przycisk - Otworz za pomoca - PdfForge.exe.
echo  Jesli Windows pokazuje stara ikone, odswiez ikony (zmien nazwe pliku EXE).
echo ================================================================
if exist "release" explorer "release"
goto :end

:fail
echo.
echo ***** BLAD - budowanie przerwane. Przewin okno w gore, aby zobaczyc przyczyne. *****
echo Co dalej:
echo   - uruchom ten plik ponownie i wybierz inna metode (np. 4 = lokalna, 7 = automat),
echo   - albo uruchom przygotuj-srodowisko.bat, a potem debuguj-exe.bat (DevTools w oknie aplikacji).
goto :end

:end
echo.
echo Okno zostaje otwarte. Aby je zamknac wpisz  exit  albo kliknij X. Aby zbudowac ponownie wpisz  buduj-exe.bat
exit /b 0

:quit
exit /b 0

rem ---------------------------------------------------------------------------------------------
rem  Wspolne kroki (kazdy zwraca errorlevel 0 = OK, 1 = blad)
rem ---------------------------------------------------------------------------------------------

:need_node
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Nie znaleziono Node.js. Uruchom przygotuj-srodowisko.bat albo zainstaluj Node.js ze strony https://nodejs.org
  exit /b 1
)
exit /b 0

:icon
echo.
echo [ikona] Kontrola ikony (musi byc ta wlasciwa - czerwona kartka z P i olowkiem)...
node scripts\check-icon.mjs
if errorlevel 1 exit /b 1
exit /b 0

:copyapp
if exist "desktop\app" rmdir /s /q "desktop\app"
mkdir "desktop\app"
copy /y "dist\index.html" "desktop\app\index.html" >nul
if errorlevel 1 exit /b 1
exit /b 0

:pack
rem %1 = parametry electron-builder
pushd desktop
set "CSC_IDENTITY_AUTO_DISCOVERY=false"
call npx electron-builder %~1
if errorlevel 1 ( popd & exit /b 1 )
popd
exit /b 0

rem ---------------------------------------------------------------------------------------------
rem  [1] SZYBKA - zaleznosci z systemu (a4/16)
rem ---------------------------------------------------------------------------------------------
:m1
call :need_node
if errorlevel 1 exit /b 1
echo.
echo [1/5] Zaleznosci z systemu (%LOCALAPPDATA%\PdfForge\toolchain - instalacja tylko gdy brakuje lub zmienil sie package.json)...
call "%~dp0scripts\env.cmd" app desktop
if errorlevel 1 exit /b 1
if not exist "node_modules\vite\bin\vite.js" exit /b 1
call :icon
if errorlevel 1 exit /b 1
echo.
echo [3/5] Budowanie aplikacji (Vite)...
call npx vite build
if errorlevel 1 exit /b 1
echo.
echo [4/5] Kopiowanie aplikacji do projektu desktopowego...
call :copyapp
if errorlevel 1 exit /b 1
echo.
echo [5/5] Budowanie PdfForge.exe (Electron). Pliki Electrona sa pobierane tylko raz i trzymane w systemie...
call :pack "--win portable --x64"
if errorlevel 1 exit /b 1
if not exist "release\PdfForge.exe" exit /b 1
exit /b 0

rem ---------------------------------------------------------------------------------------------
rem  [2] KLASYCZNA (a4/14) - npm install w projekcie
rem ---------------------------------------------------------------------------------------------
:m2
call :need_node
if errorlevel 1 exit /b 1
call node scripts\toolchain.mjs --unlink
echo.
echo [1/4] Instalacja zaleznosci aplikacji (npm install w projekcie)...
call npm install --no-audit --no-fund
if errorlevel 1 exit /b 1
if not exist "node_modules\vite\bin\vite.js" (
  echo Brakuje node_modules\vite - czyszcze node_modules i instaluje od nowa...
  rmdir /s /q "node_modules"
  call npm install --no-audit --no-fund
  if errorlevel 1 exit /b 1
)
if not exist "node_modules\vite\bin\vite.js" exit /b 1
echo.
echo [2/4] Budowanie aplikacji (npm run build:app)...
call npm run build:app
if errorlevel 1 exit /b 1
echo.
echo [3/4] Kopiowanie aplikacji do projektu desktopowego...
call :copyapp
if errorlevel 1 exit /b 1
echo.
echo [4/4] Budowanie PdfForge.exe (Electron). Pierwsze budowanie pobiera Electron ^(~100 MB^)...
pushd desktop
call npm install --no-audit --no-fund
if errorlevel 1 ( popd & exit /b 1 )
popd
call node scripts\check-icon.mjs
if errorlevel 1 exit /b 1
call :pack "--win portable --x64"
if errorlevel 1 exit /b 1
if not exist "release\PdfForge.exe" exit /b 1
exit /b 0

rem ---------------------------------------------------------------------------------------------
rem  [3] KLASYCZNA + NAPRAWA (a4/15) - przy bledzie czysci node_modules i powtarza raz
rem ---------------------------------------------------------------------------------------------
:m3
call :need_node
if errorlevel 1 exit /b 1
call node scripts\toolchain.mjs --unlink
set "TRY=1"
:m3_try
echo.
echo [podejscie %TRY%/2] Instalacja i budowanie (npx vite build + electron-builder)...
call npm install --no-audit --no-fund
if errorlevel 1 goto :m3_retry
if not exist "node_modules\vite\bin\vite.js" goto :m3_retry
call :icon
if errorlevel 1 exit /b 1
call npx vite build
if errorlevel 1 goto :m3_retry
call :copyapp
if errorlevel 1 exit /b 1
pushd desktop
call npm install --no-audit --no-fund
if errorlevel 1 ( popd & goto :m3_retry )
popd
call :pack "--win portable --x64"
if errorlevel 1 goto :m3_retry
if not exist "release\PdfForge.exe" goto :m3_retry
exit /b 0
:m3_retry
if "%TRY%"=="2" exit /b 1
set "TRY=2"
echo.
echo Blad - kasuje node_modules (aplikacji i desktop) i probuje jeszcze raz od zera...
if exist "node_modules" rmdir /s /q "node_modules"
if exist "desktop\node_modules" rmdir /s /q "desktop\node_modules"
call npm cache verify
goto :m3_try

rem ---------------------------------------------------------------------------------------------
rem  [4] LOKALNA (awaryjna) - zwykle node_modules w projekcie, bez skladowiska w systemie
rem ---------------------------------------------------------------------------------------------
:m4
call :need_node
if errorlevel 1 exit /b 1
echo.
echo [1/4] Zaleznosci - zwykle node_modules w projekcie (tryb --local)...
call node scripts\toolchain.mjs --local
if errorlevel 1 exit /b 1
if not exist "node_modules\vite\bin\vite.js" exit /b 1
call :icon
if errorlevel 1 exit /b 1
echo.
echo [2/4] Budowanie aplikacji (Vite)...
call npx vite build
if errorlevel 1 exit /b 1
echo.
echo [3/4] Kopiowanie aplikacji do projektu desktopowego...
call :copyapp
if errorlevel 1 exit /b 1
echo.
echo [4/4] Budowanie PdfForge.exe (Electron)...
call :pack "--win portable --x64"
if errorlevel 1 exit /b 1
if not exist "release\PdfForge.exe" exit /b 1
exit /b 0

rem ---------------------------------------------------------------------------------------------
rem  [5] FOLDER bez pakowania - release\win-unpacked\PdfForge.exe
rem ---------------------------------------------------------------------------------------------
:m5
call :need_node
if errorlevel 1 exit /b 1
echo.
echo [1/4] Zaleznosci z systemu...
call "%~dp0scripts\env.cmd" app desktop
if errorlevel 1 exit /b 1
if not exist "node_modules\vite\bin\vite.js" exit /b 1
call :icon
if errorlevel 1 exit /b 1
echo.
echo [2/4] Budowanie aplikacji (Vite)...
call npx vite build
if errorlevel 1 exit /b 1
echo.
echo [3/4] Kopiowanie aplikacji do projektu desktopowego...
call :copyapp
if errorlevel 1 exit /b 1
echo.
echo [4/4] Electron Builder w trybie folderu (bez pakowania do jednego pliku)...
call :pack "--win --x64 --dir"
if errorlevel 1 exit /b 1
if not exist "release\win-unpacked\PdfForge.exe" exit /b 1
exit /b 0

rem ---------------------------------------------------------------------------------------------
rem  [6] TYLKO APLIKACJA - dist\index.html
rem ---------------------------------------------------------------------------------------------
:m6
call :need_node
if errorlevel 1 exit /b 1
echo.
echo [1/2] Zaleznosci z systemu...
call "%~dp0scripts\env.cmd" app
if errorlevel 1 exit /b 1
if not exist "node_modules\vite\bin\vite.js" exit /b 1
echo.
echo [2/2] Budowanie aplikacji (Vite)...
call npx vite build
if errorlevel 1 exit /b 1
if not exist "dist\index.html" exit /b 1
exit /b 0
