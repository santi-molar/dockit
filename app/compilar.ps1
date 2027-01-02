# Dockit: compila la app de la PC (ventana y bandeja) con el compilador de .NET Framework 4.8, que viene con Windows.
# Resultado: app\build\Dockit.exe y sus bibliotecas. En desarrollo se abre desde ahi: busca el servidor mas arriba.
#
# WebView2 (SDK de Microsoft, licencia BSD): se baja una vez de nuget.org, con version y SHA-256 fijos, a app\paquetes.
# Con -Paquete se usa un .nupkg que ya este en el disco.
param([string]$Paquete)
$ErrorActionPreference = 'Stop'
$aca = $PSScriptRoot
$raiz = Split-Path -Parent $aca
$version = '1.0.4402.50'
$sha = 'ce932a5fc2e49a050839434eec3d31f8ff0b7cb8e2ffcc79cb541b256f4b1f2b'
$fw = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$csc = Join-Path $fw 'csc.exe'
if (-not (Test-Path $csc)) { throw "Falta el compilador de .NET Framework 4.8: $csc" }

# ---------- WebView2 ----------
$paquetes = Join-Path $aca 'paquetes'
$nupkg = Join-Path $paquetes "webview2-$version.nupkg"
New-Item -ItemType Directory -Force -Path $paquetes | Out-Null
if (-not (Test-Path $nupkg)) {
  if ($Paquete) { Copy-Item -LiteralPath $Paquete $nupkg }
  else {
    Write-Host "- bajando WebView2 $version de nuget.org"
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile $nupkg -UseBasicParsing
  }
}
if ((Get-FileHash $nupkg -Algorithm SHA256).Hash -ne $sha) { Remove-Item $nupkg; throw 'El paquete de WebView2 no es el esperado (SHA-256 distinto).' }

# Lo ya compilado se pisa archivo por archivo: si Dockit esta abierto, falla con un mensaje claro.
$build = Join-Path $aca 'build'
New-Item -ItemType Directory -Force -Path $build | Out-Null
$producto = Get-Content (Join-Path $raiz 'producto.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$numero = (Get-Content (Join-Path $raiz 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
$exe = Join-Path $build ($producto.nombre + '.exe')
if (Test-Path $exe) { try { [IO.File]::Open($exe, 'Open', 'ReadWrite', 'None').Close() } catch { throw "$exe esta en uso: cerra Dockit desde la bandeja y proba de nuevo." } }

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($nupkg)
try {
  foreach ($f in 'lib/net462/Microsoft.Web.WebView2.Core.dll', 'lib/net462/Microsoft.Web.WebView2.WinForms.dll', 'runtimes/win-x64/native/WebView2Loader.dll', 'LICENSE.txt', 'NOTICE.txt') {
    $destino = if ($f -like '*.txt') { "WebView2-$f" } else { Split-Path -Leaf $f }
    [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry($f), (Join-Path $build $destino), $true)
  }
} finally { $zip.Dispose() }

# ---------- Iconos: el de la app (barra de tareas, Explorador, ventana) y los dos de la bandeja, con margen: sin fondo y, para la barra de tareas clara, con fondo ----------
Add-Type -AssemblyName System.Drawing
# deChico: la imagen para los tamanos de hasta 32 px; deGrande: la de los demas. margenes: lo libre de cada lado en cada tamano, en pixeles enteros.
function Armar-Ico($deChico, $deGrande, $tamanos, $ico, $margenes = @{}) {
  $chico = [Drawing.Image]::FromFile($deChico)
  $grande = [Drawing.Image]::FromFile($deGrande)
  $pngs = foreach ($t in $tamanos) {
    $b = New-Object Drawing.Bitmap $t, $t
    $g = [Drawing.Graphics]::FromImage($b)
    $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'
    $q = [int]$margenes[$t]
    $g.DrawImage($(if ($t -le 32) { $chico } else { $grande }), $q, $q, $t - 2 * $q, $t - 2 * $q); $g.Dispose()
    $m = New-Object IO.MemoryStream
    $b.Save($m, [Drawing.Imaging.ImageFormat]::Png); $b.Dispose()
    , $m.ToArray()
  }
  $grande.Dispose(); $chico.Dispose()
  $w = New-Object IO.BinaryWriter ([IO.File]::Create($ico))
  $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$tamanos.Count)
  $pos = 6 + 16 * $tamanos.Count
  for ($i = 0; $i -lt $tamanos.Count; $i++) {
    $lado = [byte]($tamanos[$i] % 256)
    $w.Write($lado); $w.Write($lado); $w.Write([byte]0); $w.Write([byte]0); $w.Write([uint16]1); $w.Write([uint16]32)
    $w.Write([uint32]$pngs[$i].Length); $w.Write([uint32]$pos); $pos += $pngs[$i].Length
  }
  foreach ($p in $pngs) { $w.Write($p) }
  $w.Close()
}
$ico = Join-Path $build 'dockit.ico'
$icoBandeja = Join-Path $build 'bandeja.ico'
$icoClara = Join-Path $build 'bandeja-clara.ico'
$png = Join-Path $aca 'icono-bandeja.png'
$pngChico = Join-Path $aca 'icono-chico.png'
$margenes = @{ 16 = 1; 20 = 1; 24 = 2; 28 = 2; 32 = 2; 40 = 3; 48 = 3; 64 = 4 }
Armar-Ico $pngChico (Join-Path $raiz 'web\assets\iconos\app-512.png') (16, 20, 24, 32, 40, 48, 64, 256) $ico
Armar-Ico $png $png (16, 20, 24, 28, 32, 40, 48, 64) $icoBandeja $margenes
Armar-Ico $pngChico $pngChico (16, 20, 24, 28, 32, 40, 48, 64) $icoClara $margenes

# ---------- Compilar ----------
$info = Join-Path $build 'Info.cs'
@"
using System.Reflection;
[assembly: AssemblyTitle("$($producto.nombre)")]
[assembly: AssemblyProduct("$($producto.nombre)")]
[assembly: AssemblyVersion("$numero.0")]
[assembly: AssemblyFileVersion("$numero.0")]
"@ | Out-File $info -Encoding utf8
& $csc -nologo -utf8output -optimize -warnaserror -platform:x64 -target:winexe "-out:$exe" "-win32icon:$ico" "-resource:$ico,dockit.ico" "-resource:$icoBandeja,bandeja.ico" "-resource:$icoClara,bandeja-clara.ico" "-win32manifest:$aca\app.manifest" `
  "-r:$build\Microsoft.Web.WebView2.Core.dll" "-r:$build\Microsoft.Web.WebView2.WinForms.dll" -r:System.Web.Extensions.dll "$aca\Dockit.cs" "$aca\NotaRapida.cs" "$aca\Control.cs" $info
if ($LASTEXITCODE -ne 0) { throw 'No se pudo compilar.' }
Copy-Item "$aca\Dockit.exe.config" "$exe.config"
Remove-Item $info, $icoBandeja, $icoClara   # el .ico queda para el instalador
Write-Host "Listo: $exe"
