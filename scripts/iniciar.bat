@echo off
rem Corre desde la raiz del repo (este archivo esta en scripts\).
cd /d "%~dp0.."
set "ADB=adb"
where adb >nul 2>&1
if errorlevel 1 if exist "%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" set "ADB=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"
echo Conectando la tablet por USB (adb reverse)...
"%ADB%" reverse tcp:3000 tcp:3000
if errorlevel 1 echo AVISO: adb no respondio. Revisa el cable, la depuracion USB y que adb este en el PATH.
echo Iniciando Dockit en el puerto 3000 (o el de DOCKIT_PORT en .env)...
npm start
pause
