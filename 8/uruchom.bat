@echo off
setlocal
cd /d "%~dp0"
title PdfCraft - uruchamianie

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Nie znaleziono Node.js. Zainstaluj go ze strony https://nodejs.org i uruchom ten plik ponownie.
  echo.
  pause
  exit /b 1
)

echo.
echo [1/2] Sprawdzam zaleznosci (przy pierwszym uruchomieniu to moze potrwac)...
call npm install --no-audit --no-fund
if errorlevel 1 goto :fail

rem Folder node_modules z innego komputera / z ZIP-a bywa niekompletny - sprawdzamy, czy Vite jest naprawde na miejscu.
if not exist "node_modules\vite\bin\vite.js" (
  echo.
  echo Brakuje node_modules\vite - czyszcze folder node_modules i instaluje od nowa...
  rmdir /s /q "node_modules"
  call npm install --no-audit --no-fund
  if errorlevel 1 goto :fail
)
if not exist "node_modules\vite\bin\vite.js" goto :fail

echo.
echo [2/2] Uruchamiam PdfCraft. Przegladarka otworzy sie sama (http://localhost:5173).
echo Aby zakonczyc, zamknij to okno lub nacisnij Ctrl+C.
echo.
call npm run dev -- --open --port 5173

echo.
echo Serwer zostal zatrzymany.
pause
exit /b 0

:fail
echo.
echo ***** BLAD - instalacja zaleznosci sie nie powiodla. Przewin okno w gore, aby zobaczyc przyczyne. *****
echo Wskazowka: sprawdz polaczenie z internetem i usun recznie folder node_modules, potem uruchom ten plik ponownie.
pause
exit /b 1
