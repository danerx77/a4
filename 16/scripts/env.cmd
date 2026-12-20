@echo off
rem PdfCraft - wspolne przygotowanie srodowiska dla uruchom.bat / buduj-exe.bat / debuguj-exe.bat
rem   1) sprawdza Node.js,
rem   2) ustawia pamiec podreczna npm / Electrona w SYSTEMIE (%LOCALAPPDATA%\PdfCraft\cache) - pobiera sie tylko raz,
rem   3) podlacza node_modules ze wspolnego skladowiska w systemie (instalacja tylko gdy zmieni sie package.json).
rem Uzycie:  call "%~dp0scripts\env.cmd" [app] [desktop]     (bez argumentow = oba)
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Nie znaleziono Node.js. Uruchom przygotuj-srodowisko.bat albo zainstaluj Node.js ze strony https://nodejs.org
  exit /b 1
)
if not defined PDFCRAFT_HOME set "PDFCRAFT_HOME=%LOCALAPPDATA%\PdfCraft"
set "ELECTRON_CACHE=%PDFCRAFT_HOME%\cache\electron"
set "ELECTRON_BUILDER_CACHE=%PDFCRAFT_HOME%\cache\electron-builder"
set "npm_config_cache=%PDFCRAFT_HOME%\cache\npm"
set "npm_config_prefer_offline=true"
set "npm_config_update_notifier=false"
set "CSC_IDENTITY_AUTO_DISCOVERY=false"
node "%~dp0toolchain.mjs" %*
exit /b %errorlevel%
