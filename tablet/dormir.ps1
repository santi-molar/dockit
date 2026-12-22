# Dockit - apaga la pantalla de los equipos conectados por USB cuando la PC se suspende o bloquea la sesion.
# Lo ejecuta la tarea Dockit-Tablet-Sleep (suspension y bloqueo).
#   Tablet: siempre. Celular: solo si esta mostrando Dockit Launcher; si lo estan usando para otra cosa no se toca.
#   Los celulares apagados se anotan para que despertar.ps1 prenda solo esos.
param([switch]$DryRun)

$ErrorActionPreference = 'SilentlyContinue'
$guion = 'dormir.ps1'
. (Join-Path $PSScriptRoot 'comun.ps1')

$adb = Find-Adb
if (-not $adb) { Write-Log 'fin | sin accion: adb no encontrado'; if ($DryRun) { Write-Output 'adb: no encontrado' }; exit 0 }
if ($DryRun) { Write-Output ('adb: ' + $adb) }

$dormidos = @()
$n = 0
# Primero las tablets: si la PC ya se esta suspendiendo, puede no haber tiempo para todos.
foreach ($e in @(Get-Equipos $adb | Sort-Object { $_.Celular })) {
  $n++
  $que = if ($e.Celular) { 'celular ' } else { 'tablet ' }
  if ($e.Celular) {
    $v = (Invoke-Adb $adb "-s $($e.Serie) shell `"dumpsys window | grep mCurrentFocus`"").Texto
    if ($v -notmatch 'app\.dockit\.launcher') {
      Write-Log ($que + $e.Serie + ' | no muestra Dockit: no se toca')
      if ($DryRun) { Write-Output ($que + $e.Serie + ': no muestra Dockit, no se toca') }
      continue
    }
  }
  if ($DryRun) { Write-Output ($que + $e.Serie + ': se apagaria la pantalla'); continue }
  $r = Invoke-Adb $adb "-s $($e.Serie) shell input keyevent 223"
  if ($e.Celular -and $r.Ok) { $dormidos += $e.Serie }
  Write-Log ($que + $e.Serie + ' | pantalla apagada: ' + $r.Ok)
}
if ($n -eq 0) { Write-Log 'fin | ningun equipo conectado'; if ($DryRun) { Write-Output 'ningun equipo conectado' } }
# Suspender y bloquear llegan casi juntos: la segunda vez el celular ya esta apagado y no hay que olvidarlo.
if (-not $DryRun -and $dormidos.Count) { [System.IO.File]::WriteAllLines($celularesDormidos, [string[]]$dormidos) }
exit 0
