# Dockit - busca el logo de una app de Microsoft Store (accesos de tipo "appx") para armar su icono.
# Lo llama apps.js con el AppUserModelID en SK_AUMID ("Familia_editor!App"). Escribe la ruta del PNG mas grande del
# logo de esa app, prefiriendo la version sin fondo ("unplated"): el mosaico con fondo no sirve para la silueta.
$ErrorActionPreference = 'Stop'
$partes = $env:SK_AUMID -split '!', 2
if ($partes.Count -ne 2) { exit 1 }
$familia = $partes[0]; $appId = $partes[1]
$pkg = Get-AppxPackage | Where-Object { $_.PackageFamilyName -eq $familia } | Select-Object -First 1
if (-not $pkg -or -not $pkg.InstallLocation) { exit 1 }
$man = Join-Path $pkg.InstallLocation 'AppxManifest.xml'
if (-not (Test-Path -LiteralPath $man)) { exit 1 }
[xml]$x = Get-Content -LiteralPath $man -Raw
$app = @($x.Package.Applications.Application | Where-Object { $_.Id -eq $appId })[0]
if (-not $app) { $app = @($x.Package.Applications.Application)[0] }
$ve = $app.ChildNodes | Where-Object { $_.LocalName -eq 'VisualElements' } | Select-Object -First 1
$rel = $null
foreach ($a in @('Square44x44Logo', 'Square150x150Logo')) { if ($ve -and $ve.GetAttribute($a)) { $rel = $ve.GetAttribute($a); break } }
if (-not $rel) { $rel = $x.Package.Properties.Logo }
if (-not $rel) { exit 1 }
# El archivo real lleva calificadores (Logo.scale-200.png, Logo.targetsize-256_altform-unplated.png...).
$dir = Split-Path (Join-Path $pkg.InstallLocation $rel) -Parent
$base = [IO.Path]::GetFileNameWithoutExtension($rel); $ext = [IO.Path]::GetExtension($rel)
$c = @(Get-ChildItem -LiteralPath $dir -File -ErrorAction SilentlyContinue | Where-Object {
  $_.Name -like ($base + '*' + $ext) -and $_.Name -notmatch 'contrast-' -and $_.Name -notmatch 'lightunplated' })
if ($c.Count -eq 0) { exit 1 }
$sin = @($c | Where-Object { $_.Name -match 'unplated' })
if ($sin.Count) { $c = $sin }
($c | Sort-Object Length -Descending | Select-Object -First 1).FullName
