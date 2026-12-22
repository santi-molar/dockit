# Dockit - lo que comparten dormir.ps1 y despertar.ps1: registro, adb y lista de equipos conectados.
# No muestra nada; todo queda en %LOCALAPPDATA%\Dockit\tablet.log.
$dirDatos = Join-Path $env:LOCALAPPDATA 'Dockit'
$celularesDormidos = Join-Path $dirDatos 'celulares-dormidos.txt'

function Write-Log([string]$msg) {
  try {
    if (-not (Test-Path -LiteralPath $dirDatos)) { New-Item -ItemType Directory -Path $dirDatos -Force | Out-Null }
    $file = Join-Path $dirDatos 'tablet.log'
    $line = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss') + ' | ' + $guion + ' | ' + $msg
    [System.IO.File]::AppendAllText($file, $line + [Environment]::NewLine)
    $all = @([System.IO.File]::ReadAllLines($file))
    if ($all.Count -gt 200) { [System.IO.File]::WriteAllLines($file, $all[($all.Count - 100)..($all.Count - 1)]) }
  } catch { }
}

function Find-Adb {
  $cmd = Get-Command adb.exe -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Path -and (Test-Path -LiteralPath $cmd.Path -PathType Leaf)) { return $cmd.Path }
  $sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
  if (Test-Path -LiteralPath $sdk -PathType Leaf) { return $sdk }
  return $null
}

# Corre adb con un tope de tiempo. Devuelve @{ Ok; Texto }.
function Invoke-Adb([string]$adb, [string]$argumentos, [int]$ms = 3000) {
  $r = @{ Ok = $false; Texto = '' }
  try {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $adb
    $psi.Arguments = $argumentos
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardOutput = $true
    $p = [System.Diagnostics.Process]::Start($psi)
    $lectura = $p.StandardOutput.ReadToEndAsync()
    if ($p.WaitForExit($ms)) {
      if ($lectura.Wait(500)) { $r.Texto = $lectura.Result }
      $r.Ok = $p.ExitCode -eq 0
    } else { try { $p.Kill() } catch { } }
    $p.Dispose()
  } catch { }
  return $r
}

# Equipos conectados y autorizados: @{ Serie; Celular }. Android dice solo si es una tablet (con "wm size" la tablet
# vieja tarda 1,6 s, demasiado mientras la PC se suspende).
function Get-Equipos([string]$adb) {
  foreach ($l in (Invoke-Adb $adb 'devices' 8000).Texto -split "`r?`n") {
    if ($l -notmatch '^(\S+)\s+device$') { continue }
    $serie = $Matches[1]
    $r = Invoke-Adb $adb "-s $serie shell getprop ro.build.characteristics"
    if ($r.Ok) { @{ Serie = $serie; Celular = $r.Texto -notmatch 'tablet' } }
  }
}
