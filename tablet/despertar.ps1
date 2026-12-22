# Dockit - prende la pantalla de los equipos conectados por USB cuando se vuelve a iniciar o desbloquear la sesion.
# Lo ejecuta la tarea Dockit-Tablet-Wake. Tablet: siempre. Celular: solo si lo apago dormir.ps1.
param([switch]$DryRun)

$ErrorActionPreference = 'SilentlyContinue'
$guion = 'despertar.ps1'
. (Join-Path $PSScriptRoot 'comun.ps1')

$anotados = @()
if (Test-Path -LiteralPath $celularesDormidos) { $anotados = @([System.IO.File]::ReadAllLines($celularesDormidos)) }

if ($DryRun) {
  $adb = Find-Adb
  if (-not $adb) { Write-Output 'adb: no encontrado'; exit 0 }
  Write-Output ('adb: ' + $adb)
  foreach ($e in @(Get-Equipos $adb)) {
    if ($e.Celular -and $anotados -notcontains $e.Serie) { Write-Output ('celular ' + $e.Serie + ': no lo apago Dockit, no se toca') }
    else { Write-Output ($e.Serie + ': se prenderia la pantalla') }
  }
  exit 0
}

# Al volver de la suspension, el USB tarda: hasta 30 s. Termina cuando se prendio una tablet y todos los celulares
# anotados; si alguno no aparece (lo desenchufaron), al cumplirse el tiempo.
$limite = (Get-Date).AddSeconds(30)
$listos = @()
$tablet = $false
$intento = 0
while ((Get-Date) -lt $limite) {
  $intento++
  $adb = Find-Adb
  if ($adb) {
    foreach ($e in @(Get-Equipos $adb)) {
      if ($listos -contains $e.Serie -or ($e.Celular -and $anotados -notcontains $e.Serie)) { continue }
      $r = Invoke-Adb $adb "-s $($e.Serie) shell input keyevent 224"
      Write-Log ('intento ' + $intento + ' | ' + $e.Serie + ' | pantalla prendida: ' + $r.Ok)
      if ($r.Ok) { $listos += $e.Serie; if (-not $e.Celular) { $tablet = $true } }
    }
  }
  if ($tablet -and -not @($anotados | Where-Object { $listos -notcontains $_ }).Count) { break }
  Start-Sleep -Seconds 2
}
Remove-Item -LiteralPath $celularesDormidos
Write-Log ('fin | ' + $listos.Count + ' equipo(s) en ' + $intento + ' intento(s)')
exit 0
