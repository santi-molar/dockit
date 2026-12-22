# Dockit — ayudante de audio de Windows. Lo inicia mixer.js; no está pensado para ejecutarse a mano.
# Protocolo: una línea JSON por solicitud en la entrada estándar -> una línea JSON por respuesta.
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$in   = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)
$out  = [Console]::OpenStandardOutput()
function Send([string]$s) {
    $b = $utf8.GetBytes($s + "`n")
    $out.Write($b, 0, $b.Length)
    $out.Flush()
}
$src = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'mixer.cs'), $utf8)
Add-Type -TypeDefinition $src -Language CSharp
Send '{"ready":true}'
while ($true) {
    $line = $in.ReadLine()
    if ($null -eq $line) { break }
    if ($line.Trim() -eq '') { continue }
    $id = 0
    try {
        $q = $line | ConvertFrom-Json
        $id = [long]$q.id
        Send ([DockitAudio.Mixer]::Handle($id, [string]$q.op, [string]$q.key, [double]$q.volume, [bool]$q.mute))
    } catch {
        $m = ([string]$_.Exception.Message) -replace '[\\"]', ' ' -replace '[\x00-\x1f]', ' '
        Send ('{"id":' + $id + ',"ok":false,"code":"script_error","error":"' + $m + '"}')
    }
}
