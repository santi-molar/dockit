# Dockit: tarea programada del servicio de temperaturas. La crean y la quitan los instaladores, como administrador.
# Corre con la cuenta SYSTEM desde que arranca Windows, sin ventana. Por eso sensors.ps1 y sus bibliotecas viven en
# Archivos de programa, donde un programa sin permisos no los puede cambiar.
param([Parameter(Mandatory = $true)][string]$Nombre, [switch]$Quitar)
$ErrorActionPreference = 'Stop'
if ($Quitar) {
  Stop-ScheduledTask -TaskName $Nombre -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $Nombre -Confirm:$false -ErrorAction SilentlyContinue
  exit 0
}
$ps = Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\powershell.exe'
$script = Join-Path $PSScriptRoot 'sensors.ps1'
$accion = New-ScheduledTaskAction -Execute $ps -Argument ('-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + $script + '"') -WorkingDirectory $PSScriptRoot
$cuenta = New-ScheduledTaskPrincipal -UserId 'S-1-5-18' -LogonType ServiceAccount -RunLevel Highest
$ajustes = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -DontStopOnIdleEnd -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
Stop-ScheduledTask -TaskName $Nombre -ErrorAction SilentlyContinue
Register-ScheduledTask -TaskName $Nombre -Action $accion -Trigger (New-ScheduledTaskTrigger -AtStartup) -Principal $cuenta -Settings $ajustes `
  -Description 'Lee las temperaturas de la PC para Dockit (127.0.0.1:8086).' -Force | Out-Null
Start-ScheduledTask -TaskName $Nombre
