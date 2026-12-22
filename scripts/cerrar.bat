@echo off
cd /d "%~dp0.."
set "FOUND="
set "PIDS=,"
for /f "tokens=5" %%p in ('netstat -ano -p tcp ^| findstr /c:"127.0.0.1:3000 " ^| findstr "LISTENING"') do call :cerrar %%p
set "ADB=adb"
where adb >nul 2>&1
if errorlevel 1 if exist "%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" set "ADB=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"
"%ADB%" reverse --remove tcp:3000 >nul 2>&1
if defined FOUND (
  echo Dockit detenido.
) else (
  echo Dockit no estaba corriendo.
)
pause
exit /b 0

:cerrar
echo %PIDS% | findstr /c:",%1," >nul
if not errorlevel 1 exit /b 0
set "PIDS=%PIDS%%1,"
set "FOUND=1"
taskkill /PID %1 /T /F >nul 2>&1
if errorlevel 1 echo No se pudo cerrar el proceso %1. Cerralo a mano desde el Administrador de tareas.
exit /b 0
