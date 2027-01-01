@echo off
if /i not "%~1"=="__run" (
  cmd /k ""%~f0" __run"
  exit /b
)
setlocal
cd /d "%~dp0"
title PdfForge - uruchamianie
where node >nul 2>nul && node "%~dp0scripts\preflight.mjs"

echo.
echo [1/2] Zaleznosci (z systemu - instalacja tylko przy pierwszym uruchomieniu lub po zmianie package.json)...
call "%~dp0scripts\env.cmd" app
if errorlevel 1 goto :fail
if not exist "node_modules\vite\bin\vite.js" goto :fail

echo.
echo [2/2] Uruchamiam PdfForge. Przegladarka otworzy sie sama (http://localhost:5173).
echo Aby zakonczyc, zamknij to okno lub nacisnij Ctrl+C.
echo.
call npx vite --open --port 5173

echo.
echo Serwer zostal zatrzymany.
pause
exit /b 0

:fail
echo.
echo ***** BLAD - przygotowanie zaleznosci sie nie powiodlo. Przewin okno w gore, aby zobaczyc przyczyne. *****
echo Wskazowka: uruchom przygotuj-srodowisko.bat (instaluje wszystko raz w systemie) lub sprawdz internet.
pause
exit /b 1
