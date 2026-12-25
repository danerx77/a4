@echo off
rem  PdfForge - uruchamia aplikacje desktopowa (dist\PdfForge.exe)
setlocal EnableExtensions
cd /d "%~dp0"

if exist "dist\PdfForge.exe" goto :launch
if exist "target\release\PdfForge.exe" (
  if not exist "dist" mkdir "dist"
  copy /y "target\release\PdfForge.exe" "dist\PdfForge.exe" >nul
  goto :launch
)

echo Brak dist\PdfForge.exe - buduje...
call "%~dp0buduj.bat" nopause
if errorlevel 1 goto :fail

:launch
echo Uruchamiam PdfForge...
start "" "%~dp0dist\PdfForge.exe" %*
echo.
echo Okno aplikacji powinno sie otworzyc (silnik Edge w trybie app).
echo Jesli nie - zobacz log: %LOCALAPPDATA%\PdfForge\last-run.log
if "%~1"=="" pause
exit /b 0

:fail
echo.
echo [BLAD] Budowanie nie powiodlo sie - uruchom buduj.bat i przeczytaj komunikat.
if "%~1"=="" pause
exit /b 1
