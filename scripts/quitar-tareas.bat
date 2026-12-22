@echo off
setlocal
rem Las tareas de sensores corren como administrador: borrarlas pide elevacion.
net session >nul 2>&1
if errorlevel 1 (
  echo Se necesitan permisos de administrador.
  echo Abriendo una ventana elevada...
  powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "try { Start-Process -FilePath '%~f0' -Verb RunAs -ErrorAction Stop } catch { Write-Host 'No se pudo elevar. Ejecuta este archivo con clic derecho > Ejecutar como administrador.' -ForegroundColor Yellow; exit 1 }"
  if errorlevel 1 pause
  exit /b
)
echo Eliminando las tareas programadas de Dockit...
for %%t in ("Dockit-Sensors" "Dockit" "Dockit-Tablet-Sleep" "Dockit-Tablet-Wake") do schtasks /Delete /TN %%t /F
echo.
echo Si alguna tarea no existia, Windows lo informa arriba; no afecta a las demas.
pause
