@echo off
rem ==========================================================================
rem  PdfForge - pelne budowanie: wasm + CSS + EXE (dist\PdfForge.exe)
rem  Okno NIE zamyka sie samo. Argumenty: nopause, noshortcut
rem ==========================================================================
if /i "%~1"=="__run" goto :run
if /i "%~1"=="nopause" goto :run
cmd /k ""%~f0" __run %*"
exit /b

:run
if /i "%~1"=="__run" shift
setlocal EnableExtensions
cd /d "%~dp0"
title PdfForge - budowanie

echo ================================================
echo  PdfForge - budowanie (Rust + WebAssembly + EXE)
echo ================================================
echo.

echo [1/5] Sprawdzam Rust...
where cargo >nul 2>nul
if errorlevel 1 goto :no_cargo
echo.

echo [2/5] Kompiluje wasm (moze potrwac kilka minut)...
cargo build --release -p pdfcraft --target wasm32-unknown-unknown
if errorlevel 1 goto :build_failed
if not exist "web" mkdir "web"
copy /y "target\wasm32-unknown-unknown\release\pdfcraft.wasm" "web\pdfcraft.wasm" >nul
if errorlevel 1 goto :copy_failed
echo        OK: web\pdfcraft.wasm
echo.

echo [3/5] Buduje style (Tailwind)...
if not exist "tools\node_modules\.bin\tailwindcss.cmd" goto :no_tools
call npm --prefix tools run css
if errorlevel 1 goto :css_failed
echo        OK: web\app.css
goto :exe

:no_tools
echo        UWAGA: brak tools\node_modules - zostawiam obecny web\app.css
echo        Aby zbudowac CSS: przygotuj-srodowisko.bat

:exe
echo.
echo [4/5] Buduje aplikacje EXE (dist\PdfForge.exe)...
cargo build --release -p pdfcraft-desktop
if errorlevel 1 goto :exe_failed
if not exist "dist" mkdir "dist"
copy /y "target\release\PdfForge.exe" "dist\PdfForge.exe" >nul
if errorlevel 1 goto :copy_failed
echo        OK: dist\PdfForge.exe

echo.
echo [5/5] Skrot na pulpicie...
if /i "%~1"=="noshortcut" goto :no_ps
where powershell >nul 2>nul
if errorlevel 1 goto :no_ps
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws=New-Object -ComObject WScript.Shell; $lnk=Join-Path ([Environment]::GetFolderPath('Desktop')) 'PdfForge.lnk'; $s=$ws.CreateShortcut($lnk); $s.TargetPath=(Join-Path (Get-Location) 'dist\PdfForge.exe'); $s.WorkingDirectory=(Join-Path (Get-Location) 'dist'); $s.IconLocation=(Join-Path (Get-Location) 'web\icon.ico'); $s.Description='PdfForge - edytor PDF'; $s.Save()"
if errorlevel 1 goto :no_ps
echo        OK: skrot PdfForge na pulpicie
goto :tests

:no_ps
echo        UWAGA: pomijam skrot (brak PowerShell albo argument noshortcut)

:tests
echo.
echo [test] Test dymny (prawdziwy wasm)...
where node >nul 2>nul
if errorlevel 1 goto :no_node
node tools\smoke.mjs
if errorlevel 1 goto :test_failed
echo        OK
goto :done

:no_node
echo        UWAGA: brak Node.js - pomijam test

:done
echo.
echo ================================================
echo  Gotowe.
echo    Aplikacja:   dist\PdfForge.exe   (uruchom.bat)
echo    Wersja web:  web\index.html      (uruchom-web.bat)
echo ================================================
goto :end

:no_cargo
echo.
echo [BLAD] Nie znaleziono cargo (Rust).
echo        1. Zainstaluj Rust: https://rustup.rs
echo        2. Uruchom: przygotuj-srodowisko.bat
goto :fail

:build_failed
echo.
echo [BLAD] Kompilacja wasm nie powiodla sie.
echo        Najczestsza przyczyna: brak celu wasm32-unknown-unknown.
echo        Uruchom: przygotuj-srodowisko.bat
goto :fail

:css_failed
echo.
echo [BLAD] Tailwind nie zbudowal CSS. Sprobuj: npm --prefix tools install
goto :fail

:exe_failed
echo.
echo [BLAD] Nie udalo sie zbudowac EXE.
echo        Sprawdz komunikat kompilatora powyzej.
goto :fail

:copy_failed
echo.
echo [BLAD] Nie udalo sie skopiowac pliku.
goto :fail

:test_failed
echo.
echo [BLAD] Test dymny nie powiodl sie - szczegoly powyzej.
goto :fail

:end
exit /b 0

:fail
echo.
exit /b 1
