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

if not exist "node_modules" (
  echo Pierwsze uruchomienie - instalacja zaleznosci, to moze potrwac chwile...
  call npm install
  if errorlevel 1 (
    echo.
    echo Blad podczas instalacji zaleznosci.
    pause
    exit /b 1
  )
)

echo.
echo Uruchamiam PdfCraft. Przegladarka otworzy sie sama (http://localhost:5173).
echo Aby zakonczyc, zamknij to okno lub nacisnij Ctrl+C.
echo.
call npm run dev -- --open --port 5173

echo.
echo Serwer zostal zatrzymany.
pause
