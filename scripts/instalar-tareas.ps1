# Dockit - registra las tareas programadas al iniciar sesión (quitar-tareas.bat las borra).
# Ejecutar como administrador: instalar-tareas.bat eleva y llama a este archivo.
$ErrorActionPreference = 'Stop'

function Test-IsAdmin {
  try {
    $identity = [System.Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object System.Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([System.Security.Principal.WindowsBuiltInRole]::Administrator)
  } catch {
    return $false
  }
}

if (-not (Test-IsAdmin)) {
  Write-Host 'Este instalador necesita permisos de administrador.' -ForegroundColor Yellow
  Write-Host 'Cerrá esta ventana y ejecutá instalar-tareas.bat (o este archivo con "Ejecutar como administrador").'
  exit 1
}

# Este archivo está en scripts; sensors\ y tablet\ están en la raíz del repo.
$root = Split-Path -Parent $PSScriptRoot
$sensors = Join-Path $root 'sensors\sensors.ps1'
$vbs = Join-Path $PSScriptRoot 'iniciar-silencioso.vbs'
$sleepScript = Join-Path $root 'tablet\dormir.ps1'
$wakeScript = Join-Path $root 'tablet\despertar.ps1'
$hiddenLauncher = Join-Path $root 'tablet\ejecutar-oculto.vbs'

if (-not (Test-Path -LiteralPath $sensors -PathType Leaf)) { throw "No se encontró $sensors" }
if (-not (Test-Path -LiteralPath $vbs -PathType Leaf)) { throw "No se encontró $vbs" }
if (-not (Test-Path -LiteralPath $sleepScript -PathType Leaf)) { throw "No se encontró $sleepScript" }
if (-not (Test-Path -LiteralPath $wakeScript -PathType Leaf)) { throw "No se encontró $wakeScript" }
if (-not (Test-Path -LiteralPath $hiddenLauncher -PathType Leaf)) { throw "No se encontró $hiddenLauncher" }

$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name

$logon = New-ScheduledTaskTrigger -AtLogOn -User $user

# Servicio de sensores: debe correr elevado para abrir el driver del hardware. Es un proceso
# persistente: wscript.exe lanza PowerShell oculto para que no quede ninguna consola visible.
$sensorsAction = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('"' + $hiddenLauncher + '" "' + $sensors + '"')
$sensorsPrincipal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Highest
$sensorsSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -DontStopOnIdleEnd `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
# Si la instancia anterior sigue viva, se detiene para que no quede la ventana vieja hasta reiniciar.
Stop-ScheduledTask -TaskName 'Dockit-Sensors' -ErrorAction SilentlyContinue
Register-ScheduledTask -TaskName 'Dockit-Sensors' -Action $sensorsAction -Trigger $logon -Principal $sensorsPrincipal `
  -Settings $sensorsSettings -Description 'Dockit: servicio local de sensores en 127.0.0.1:8086 (requiere administrador para el driver).' -Force | Out-Null
# Se arranca de nuevo ahora mismo para que Temperaturas funcione sin cerrar sesión. Solo esta tarea.
# Detener la tarea no cierra el PowerShell que lanzó (wscript termina enseguida). El puerto 8086 es de HttpListener
# (figura a nombre de System), así que se cierran los PowerShell que corren algún sensors.ps1 (una instancia anterior),
#, para que el nuevo pueda abrir el puerto.
Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -and $_.CommandLine -like '*\sensors\sensors.ps1*' -and $_.ProcessId -ne $PID } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Milliseconds 500
try {
  Start-ScheduledTask -TaskName 'Dockit-Sensors' -ErrorAction Stop
} catch {
  Write-Host 'No se pudo iniciar ahora el servicio de sensores.' -ForegroundColor Yellow
  Write-Host 'Iniciá sesión o reiniciá para activar los sensores.'
}

# Aplicación: iniciar-silencioso.vbs ejecuta adb reverse tcp:3000 tcp:3000 y npm start desde la carpeta del repo.
$appAction = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('"' + $vbs + '"')
$appPrincipal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$appSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName 'Dockit' -Action $appAction -Trigger $logon -Principal $appPrincipal `
  -Settings $appSettings -Description 'Dockit: inicia la app (adb reverse + npm start) al iniciar sesión.' -Force | Out-Null

# Tablet: apaga su pantalla cuando la PC se suspende o bloquea la sesión.
# No necesita elevación: wscript.exe lanza PowerShell oculto (sin parpadeo de consola).
$sleepAction = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('"' + $hiddenLauncher + '" "' + $sleepScript + '"')
$sleepPrincipal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$sleepSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 1) -RestartCount 0

$eventClass = Get-CimClass -ClassName MSFT_TaskEventTrigger -Namespace Root/Microsoft/Windows/TaskScheduler
$suspendTrigger = New-CimInstance -CimClass $eventClass -ClientOnly
$suspendTrigger.Enabled = $true
$suspendTrigger.Subscription = '<QueryList><Query Id="0" Path="System"><Select Path="System">*[System[Provider[@Name=''Kernel-Power''] and EventID=42]]</Select></Query></QueryList>'

$lockClass = Get-CimClass -ClassName MSFT_TaskSessionStateChangeTrigger -Namespace Root/Microsoft/Windows/TaskScheduler
$lockTrigger = New-CimInstance -CimClass $lockClass -ClientOnly
$lockTrigger.Enabled = $true
$lockTrigger.StateChange = 7
$lockTrigger.UserId = $user

Register-ScheduledTask -TaskName 'Dockit-Tablet-Sleep' -Action $sleepAction -Trigger @($suspendTrigger, $lockTrigger) `
  -Principal $sleepPrincipal -Settings $sleepSettings -Description 'Dockit: apaga la pantalla de la tablet y de los celulares con Dockit a la vista (adb keyevent 223) al suspender o bloquear Windows.' -Force | Out-Null

# Tablet: despierta su pantalla cuando el usuario desbloquea o inicia sesión (vuelve a la PC).
$wakeAction = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('"' + $hiddenLauncher + '" "' + $wakeScript + '"')
$wakePrincipal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$wakeSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 1) -RestartCount 0

$unlockTrigger = New-CimInstance -CimClass $lockClass -ClientOnly
$unlockTrigger.Enabled = $true
$unlockTrigger.StateChange = 8
$unlockTrigger.UserId = $user

$logonClass = Get-CimClass -ClassName MSFT_TaskLogonTrigger -Namespace Root/Microsoft/Windows/TaskScheduler
$wakeLogonTrigger = New-CimInstance -CimClass $logonClass -ClientOnly
$wakeLogonTrigger.Enabled = $true
$wakeLogonTrigger.UserId = $user

Register-ScheduledTask -TaskName 'Dockit-Tablet-Wake' -Action $wakeAction -Trigger @($unlockTrigger, $wakeLogonTrigger) `
  -Principal $wakePrincipal -Settings $wakeSettings -Description 'Dockit: despierta la pantalla de la tablet (adb keyevent 224) al desbloquear o iniciar sesión en Windows.' -Force | Out-Null

Write-Host ''
Write-Host ('Tareas programadas registradas para ' + $user + ':') -ForegroundColor Green
Write-Host '  Dockit-Sensors       servicio de sensores (127.0.0.1:8086, como administrador)'
Write-Host '  Dockit               aplicación (adb reverse + npm start, puerto 3000)'
Write-Host '  Dockit-Tablet-Sleep  apaga la pantalla de la tablet al suspender o bloquear Windows'
Write-Host '  Dockit-Tablet-Wake   despierta la pantalla de la tablet al desbloquear o iniciar sesión'
Write-Host ''
Write-Host 'Se ejecutarán la próxima vez que inicies sesión.'
Get-ScheduledTask -TaskName 'Dockit-Sensors', 'Dockit', 'Dockit-Tablet-Sleep', 'Dockit-Tablet-Wake' | Format-Table TaskName, State -AutoSize

# "Mantener activada la pantalla" (Opciones de desarrollador) puede volver a encender la tablet.
$adb = $null
$adbCmd = Get-Command adb.exe -ErrorAction SilentlyContinue
if ($adbCmd) { $adb = $adbCmd.Path }
if (-not $adb) {
  $adbFallback = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
  if (Test-Path -LiteralPath $adbFallback -PathType Leaf) { $adb = $adbFallback }
}
if ($adb) {
  $stay = ''
  try { $stay = ((& $adb shell settings get global stay_on_while_plugged_in) 2>$null | Out-String).Trim() } catch { $stay = '' }
  if ($stay -match '^\d+$' -and [int]$stay -ne 0) {
    Write-Host ''
    Write-Host ('Aviso: la tablet tiene stay_on_while_plugged_in = ' + $stay + '.') -ForegroundColor Yellow
    Write-Host 'Con esa opción activa, la tablet puede volver a encender la pantalla estando conectada por USB.'
    Write-Host 'Desactivala en la tablet: Opciones de desarrollador > Mantener activada la pantalla.'
  }
}
