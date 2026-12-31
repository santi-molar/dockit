# El ícono automático de un acceso (apps.js, silueta.cs). SD_ICON_MODO: 'exe', el ícono grande del .exe o .lnk en SD_ICON_SRC (si falla,
# el de 32 px); 'img', una imagen. Deja el PNG en SD_ICON_DST y su color al lado. Sale con 0 si lo hizo.
$ErrorActionPreference = 'Stop'
try {
  Add-Type -AssemblyName System.Drawing
  Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'silueta.cs')))
  $b = $null
  if ($env:SD_ICON_MODO -eq 'exe') {
    try { $b = [SdSilueta]::DeShell($env:SD_ICON_SRC, 256) } catch { $b = $null }
    if (-not $b) { $i = [System.Drawing.Icon]::ExtractAssociatedIcon($env:SD_ICON_SRC); if ($i) { $b = $i.ToBitmap(); $i.Dispose() } }
  } else { $b = [SdSilueta]::DeArchivo($env:SD_ICON_SRC) }
  if (-not $b) { exit 2 }
  $c = [SdSilueta]::Procesar($b, $env:SD_ICON_DST); $b.Dispose(); exit $c
} catch { exit 2 }
