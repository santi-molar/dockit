# Dockit: arma el instalador. Resultado: instalador\build\Dockit-Setup-<version>.exe (version: package.json) y su SHA-256.
# Necesita Inno Setup 6. Los paquetes de terceros se bajan una vez a app\paquetes, de sus sitios oficiales, con SHA-256
# fijo o, si el fabricante no publica versiones fijas, con la firma digital verificada.
#
# Para las pruebas (test\test-instalador.js): -Prueba usa otro nombre, otro identificador y otra clave de inicio, asi no
# toca un Dockit instalado; -Version y -Salida cambian el numero y la carpeta; -Rapido comprime menos;
# -SinCompilar usa las apps que ya esten en app\build y launcher\build.
param([string]$Version, [string]$Salida, [switch]$Prueba, [switch]$Rapido, [switch]$SinCompilar)
$ErrorActionPreference = 'Stop'
$aca = $PSScriptRoot
$raiz = Split-Path -Parent $aca
$paquetes = Join-Path $raiz 'app\paquetes'
if (-not $Salida) { $Salida = Join-Path $aca 'build' }
$producto = Get-Content (Join-Path $raiz 'producto.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$paquete = Get-Content (Join-Path $raiz 'package.json') -Raw -Encoding UTF8
if (-not $Version) { $Version = ($paquete | ConvertFrom-Json).version }
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "La version tiene que ser x.y.z: $Version" }
$nombre = $producto.nombre

$iscc = @("$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe", "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe", "$env:ProgramFiles\Inno Setup 6\ISCC.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $iscc) { throw 'Falta Inno Setup 6 (jrsoftware.org).' }

# ---------- Paquetes ----------
$NODE = '24.22.1'
$PAWNIO = '2.2.0'
$lista = @(
  @{ f = "node-$NODE.exe"; u = "https://nodejs.org/dist/v$NODE/win-x64/node.exe"; h = 'd702daa815eabbff763c7d3808e235cf031cf2ca70211b56847bc72f51e240e5' }
  @{ f = 'LibreHardwareMonitor-0.9.6.zip'; u = 'https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases/download/v0.9.6/LibreHardwareMonitor.zip'; h = '086d9f1b5a99e643edc2cfaaac16051685b551e4c5ac0b32a57c58c0e529c001' }
  @{ f = "PawnIO_setup-$PAWNIO.exe"; u = "https://github.com/namazso/PawnIO.Setup/releases/download/$PAWNIO/PawnIO_setup.exe"; h = '1f519a22e47187f70a1379a48ca604981c4fcf694f4e65b734aaa74a9fba3032' }
  @{ f = 'platform-tools-37.0.1.zip'; u = 'https://dl.google.com/android/repository/platform-tools_r37.0.1-win.zip'; h = '45f4d63113e895ebde0c90f194099a4676b6ac653bd28d54314a9e022bbc1a99' }
  @{ f = 'headsetcontrol-4.4.0.exe'; u = 'https://github.com/Sapd/HeadsetControl/releases/download/4.4.0/headsetcontrol-windows-x86_64.exe'; h = '7655c4f43206a7e53891e86134d5f5b54009c00ec98fd6d6d7095ed218399c96' }
  @{ f = 'MicrosoftEdgeWebview2Setup.exe'; u = 'https://go.microsoft.com/fwlink/p/?LinkId=2124703'; h = '' }
)
New-Item -ItemType Directory -Force -Path $paquetes | Out-Null
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$ProgressPreference = 'SilentlyContinue'
foreach ($p in $lista) {
  $f = Join-Path $paquetes $p.f
  if (-not (Test-Path $f)) {
    # El Node de esta PC sirve si es exactamente el mismo.
    $local = if ($p.f -like 'node-*') { (Get-Command node.exe -ErrorAction SilentlyContinue).Source }
    if ($local -and (Get-FileHash $local -Algorithm SHA256).Hash -eq $p.h) { Copy-Item -LiteralPath $local $f }
    else { Write-Host "- bajando $($p.f)"; Invoke-WebRequest $p.u -OutFile $f -UseBasicParsing }
  }
  if ($p.h) { $bien = (Get-FileHash $f -Algorithm SHA256).Hash -eq $p.h }
  else { $s = Get-AuthenticodeSignature $f; $bien = $s.Status -eq 'Valid' -and $s.SignerCertificate.Subject -like '*O=Microsoft Corporation*' }
  if (-not $bien) { throw "$($p.f) no es el esperado. Borralo de app\paquetes y proba de nuevo." }
}

# ---------- Carpeta del programa ----------
if (-not $SinCompilar) { & (Join-Path $raiz 'app\compilar.ps1'); & (Join-Path $raiz 'launcher\compilar.ps1') }
$obra = Join-Path ([IO.Path]::GetTempPath()) ('dockit-armar-' + [Guid]::NewGuid().ToString('N'))
$app = Join-Path $obra 'app'; $sen = Join-Path $obra 'sensores'
New-Item -ItemType Directory -Force -Path $app, $sen, "$app\node", "$app\adb", "$app\auriculares", "$app\sensores", $Salida | Out-Null
try {
  # Solo lo versionado: nada de .env, registros ni archivos sueltos. En las pruebas entra tambien lo que falta commitear.
  Push-Location $raiz
  try {
    $que = 'server', 'web', 'producto.json', 'package.json', 'LICENSE', 'TERCEROS.md', 'licencias'
    $archivos = if ($Prueba) { & git -c core.quotepath=off ls-files -co --exclude-standard $que } else { & git -c core.quotepath=off ls-files $que }
    if (-not $Prueba -and (& git status --porcelain $que app instalador sensors launcher)) { Write-Warning 'Hay cambios sin commitear: este instalador no es para publicar.' }
  } finally { Pop-Location }
  if ($LASTEXITCODE -ne 0 -or -not $archivos) { throw 'No se pudo leer la lista de archivos con git.' }
  foreach ($a in $archivos) {
    $d = Join-Path $app $a
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $d) | Out-Null
    Copy-Item -LiteralPath (Join-Path $raiz $a) $d
  }
  [IO.File]::WriteAllText("$app\package.json", ($paquete -replace '"version": "[^"]*"', ('"version": "' + $Version + '"')), (New-Object Text.UTF8Encoding $false))
  foreach ($a in "$nombre.exe", "$nombre.exe.config", 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll', 'WebView2-LICENSE.txt', 'WebView2-NOTICE.txt') { Copy-Item (Join-Path $raiz "app\build\$a") $app }
  Copy-Item (Join-Path $paquetes "node-$NODE.exe") "$app\node\node.exe"

  Add-Type -AssemblyName System.IO.Compression.FileSystem
  function Sacar($zip, $elegir, $destino) {
    $z = [IO.Compression.ZipFile]::OpenRead((Join-Path $paquetes $zip))
    try { foreach ($e in $z.Entries) { if (& $elegir $e.FullName) { [IO.Compression.ZipFileExtensions]::ExtractToFile($e, (Join-Path $destino $e.Name), $true) } } } finally { $z.Dispose() }
  }
  # La app de Android, con su version (launcher\compilar.ps1).
  if (-not $Prueba -and (Get-Content (Join-Path $raiz 'launcher\build\dockit-launcher.json') -Raw | ConvertFrom-Json).depurar) { throw 'La APK esta compilada con -Depurar.' }
  New-Item -ItemType Directory -Force -Path "$app\apk" | Out-Null
  Copy-Item (Join-Path $raiz 'launcher\build\dockit-launcher.apk'), (Join-Path $raiz 'launcher\build\dockit-launcher.json') "$app\apk"
  $deAdb = 'adb.exe', 'AdbWinApi.dll', 'AdbWinUsbApi.dll', 'libwinpthread-1.dll', 'NOTICE.txt'
  Sacar 'platform-tools-37.0.1.zip' { param($n) $n -like 'platform-tools/*' -and $deAdb -contains ($n -replace '^platform-tools/', '') } "$app\adb"
  # La bateria de los auriculares con receptor (server\modules\bateria). Su licencia va en la carpeta licencias.
  Copy-Item (Join-Path $paquetes 'headsetcontrol-4.4.0.exe') "$app\auriculares\headsetcontrol.exe"
  # Las bibliotecas de LibreHardwareMonitor, sin su programa ni lo que solo usa su ventana.
  Sacar 'LibreHardwareMonitor-0.9.6.zip' { param($n) $n -notlike '*/*' -and $n -like '*.dll' -and $n -notmatch '^(Aga|OxyPlot|Microsoft\.Win32\.TaskScheduler)' } $sen
  Copy-Item (Join-Path $raiz 'sensors\sensors.ps1'), (Join-Path $aca 'registrar.ps1'), (Join-Path $raiz 'LICENSE'), (Join-Path $raiz 'TERCEROS.md') $sen
  # Sus licencias, en una subcarpeta: no cuentan para la huella de abajo.
  New-Item -ItemType Directory -Force -Path "$sen\licencias" | Out-Null
  foreach ($a in 'MPL-2.0', 'LibreHardwareMonitor-terceros', 'HidSharp', 'dotnet', 'dotnet-terceros', 'PawnIO') { Copy-Item (Join-Path $raiz "licencias\$a.txt") "$sen\licencias" }

  # La version de los sensores es la huella de sus archivos: /pc ofrece actualizarlos cuando cambia.
  $huellas = (Get-ChildItem $sen -File | Where-Object { $_.Name -notin 'LICENSE', 'TERCEROS.md' } | Sort-Object Name | ForEach-Object { (Get-FileHash $_.FullName -Algorithm SHA256).Hash }) -join ''
  $sha = [Security.Cryptography.SHA256]::Create()
  $marca = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::ASCII.GetBytes($huellas + $PAWNIO))).Replace('-', '').Substring(0, 12).ToLower()
  foreach ($d in $sen, "$app\sensores") { [IO.File]::WriteAllText("$d\version.txt", $marca) }

  # ---------- Instaladores ----------
  $ico = Join-Path $obra 'dockit.ico'
  Copy-Item (Join-Path $raiz 'app\build\dockit.ico') $ico
  $titulo = if ($Prueba) { "$nombre Prueba" } else { $nombre }
  $id = if ($Prueba) { '{{A84BD5CC-E65C-4AED-A181-0631C894CF1E}' } else { '{{F266C75F-E0A2-4FF0-B7D9-1EB55D518B0E}' }
  $inicio = if ($Prueba) { 'Software\DockitPrueba\Run' } else { 'Software\Microsoft\Windows\CurrentVersion\Run' }
  $datos = if ($Prueba) { 'DockitPrueba' } else { $producto.carpetaDatos }
  $partes = (Get-ChildItem $app).Name -join '|'
  $comunes = '/Qp', "/DNombre=$nombre", "/DVersion=$Version", "/DIcono=$ico", '/DIdSensores={{D7056DC6-84DC-4854-B795-E30F2B9D6E4F}'
  & $iscc @comunes "/DCarpeta=$sen" "/DPawnIO=$paquetes\PawnIO_setup-$PAWNIO.exe" "/DSalida=$app\sensores" "$aca\sensores.iss"
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo armar el instalador de sensores.' }
  $compresion = if ($Rapido) { 'lzma2/fast' } else { 'lzma2/ultra64' }
  & $iscc @comunes "/DPartes=$partes" "/DTitulo=$titulo" "/DId=$id" "/DClaveInicio=$inicio" "/DDatos=$datos" "/DRepositorio=$($producto.repositorio)" "/DCarpeta=$app" "/DWebView2=$paquetes\MicrosoftEdgeWebview2Setup.exe" "/DSalida=$Salida" "/DCompresion=$compresion" "$aca\dockit.iss"
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo armar el instalador.' }
} finally { Remove-Item -Recurse -Force $obra }

$exe = Join-Path $Salida "$nombre-Setup-$Version.exe"
$hash = (Get-FileHash $exe -Algorithm SHA256).Hash.ToLower()
[IO.File]::WriteAllText("$exe.sha256", "$hash *$nombre-Setup-$Version.exe`n")
Write-Host ("Listo: {0} ({1:N1} MB)`nSHA-256: {2}" -f $exe, ((Get-Item $exe).Length / 1MB), $hash)
