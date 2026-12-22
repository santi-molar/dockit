@echo off
setlocal
net session >nul 2>&1
if errorlevel 1 (
  echo Se necesitan permisos de administrador.
  echo Abriendo una ventana elevada...
  powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "try { Start-Process -FilePath '%~f0' -Verb RunAs -ErrorAction Stop } catch { Write-Host 'No se pudo elevar. Ejecuta este archivo con clic derecho > Ejecutar como administrador.' -ForegroundColor Yellow; exit 1 }"
  if errorlevel 1 (
    echo.
    echo No se pudo abrir la ventana elevada. Ejecuta este archivo con clic derecho ^> "Ejecutar como administrador".
    pause
  )
  exit /b
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalar-tareas.ps1"
if errorlevel 1 (
  echo.
  echo La instalacion no termino correctamente. Revisa el mensaje anterior.
) else (
  echo.
  echo Listo. Las tareas se ejecutaran la proxima vez que inicies sesion.
)
pause
