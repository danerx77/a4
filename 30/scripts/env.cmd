@echo off
rem PdfForge - wspolne przygotowanie srodowiska dla uruchom.bat / buduj-exe.bat / debuguj-exe.bat
rem   1) sprawdza Node.js,
rem   2) ustawia pamiec podreczna npm / Electrona w SYSTEMIE (%LOCALAPPDATA%\PdfForge\cache) - pobiera sie tylko raz,
rem   3) podlacza node_modules ze wspolnego skladowiska w systemie (instalacja tylko gdy zmieni sie package.json).
rem   4) gdy skladowisko w systemie zawiedzie (np. blad ENOTDIR) - automatycznie instaluje zwykle node_modules w projekcie.
rem Uzycie:  call "%~dp0scripts\env.cmd" [app] [desktop]     (bez argumentow = oba)
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Nie znaleziono Node.js. Uruchom przygotuj-srodowisko.bat albo zainstaluj Node.js ze strony https://nodejs.org
  exit /b 1
)
if not defined PDFFORGE_HOME set "PDFFORGE_HOME=%LOCALAPPDATA%\PdfForge"
set "ELECTRON_CACHE=%PDFFORGE_HOME%\cache\electron"
set "ELECTRON_BUILDER_CACHE=%PDFFORGE_HOME%\cache\electron-builder"
set "npm_config_cache=%PDFFORGE_HOME%\cache\npm"
set "npm_config_prefer_offline=true"
set "npm_config_update_notifier=false"
set "CSC_IDENTITY_AUTO_DISCOVERY=false"
node "%~dp0toolchain.mjs" %*
if errorlevel 1 (
  echo.
  echo [uwaga] Zaleznosci z systemu nie powiodly sie - probuje zwyklych node_modules w projekcie ^(tryb awaryjny^)...
  node "%~dp0toolchain.mjs" --local %*
)
exit /b %errorlevel%
