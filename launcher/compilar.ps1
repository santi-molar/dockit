# Dockit Launcher: compila la APK sin Android Studio ni Gradle .
# Necesita el JDK 17 y el SDK de Android (build-tools 35.0.0 y platforms/android-35) en %LOCALAPPDATA%\Android\Sdk.
# Resultado: launcher\build\dockit-launcher.apk. Instalar: adb install -r launcher\build\dockit-launcher.apk
#
# Firma: la clave se crea la primera vez en %LOCALAPPDATA%\Dockit\launcher (fuera del repo, nunca se sube).
# Si se pierde, la APK nueva no se puede instalar encima: hay que desinstalar la anterior primero.
#
# El ID con el que se instala sale de producto.json (idAndroid). -Depurar permite chrome://inspect: no es para publicar.
# -Id la compila con otro ID, para probar.
param([switch]$Depurar, [string]$Id)
$ErrorActionPreference = 'Stop'

$aca = $PSScriptRoot
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$bt = Join-Path $sdk 'build-tools\35.0.0'
$jar = Join-Path $sdk 'platforms\android-35\android.jar'
$jdk = if ($env:JAVA_HOME -and (Test-Path (Join-Path $env:JAVA_HOME 'bin\javac.exe'))) { $env:JAVA_HOME } else {
  (Get-ChildItem 'C:\Program Files\Microsoft' -Directory -Filter 'jdk-17*' -ErrorAction SilentlyContinue | Select-Object -First 1).FullName }
foreach ($x in @($bt, $jar, $jdk)) { if (-not $x -or -not (Test-Path $x)) { throw "Falta: $x (ver el encabezado de compilar.ps1)" } }
$env:JAVA_HOME = $jdk

function Invoke-Paso([string]$nombre, [scriptblock]$cmd) {
  Write-Host "- $nombre"
  & $cmd
  if ($LASTEXITCODE -ne 0) { throw "Fallo: $nombre" }
}

if (-not $Id) { $Id = (Get-Content (Join-Path $aca '..\producto.json') -Raw -Encoding UTF8 | ConvertFrom-Json).idAndroid }
$manifiesto = [xml](Get-Content "$aca\AndroidManifest.xml" -Raw -Encoding UTF8)

$build = Join-Path $aca 'build'
if (Test-Path $build) { Remove-Item -Recurse -Force $build }
New-Item -ItemType Directory -Force -Path "$build\gen", "$build\clases" | Out-Null

Invoke-Paso 'recursos' { & "$bt\aapt2.exe" compile --dir "$aca\res" -o "$build\res.zip" }
# conexion.html y las letras que usa (las mismas de web\).
New-Item -ItemType Directory -Force -Path "$build\assets" | Out-Null
Copy-Item "$aca\assets\*" "$build\assets"
foreach ($peso in 400, 500, 600) { Copy-Item "$aca\..\web\assets\fuentes\inter-latin-$peso-normal.woff2" "$build\assets" }
$extra = @('--rename-manifest-package', $Id); if ($Depurar) { $extra += '--debug-mode' }
Invoke-Paso 'manifiesto' { & "$bt\aapt2.exe" link @extra -I $jar -A "$build\assets" --manifest "$aca\AndroidManifest.xml" --java "$build\gen" -o "$build\base.apk" "$build\res.zip" }

$fuentes = @(Get-ChildItem -Recurse -Filter *.java "$aca\src", "$build\gen" | ForEach-Object { $_.FullName })
Invoke-Paso 'java' { & "$jdk\bin\javac.exe" -source 8 -target 8 -Xlint:-options -encoding UTF-8 -bootclasspath $jar -d "$build\clases" $fuentes }
$clases = @(Get-ChildItem -Recurse -Filter *.class "$build\clases" | ForEach-Object { $_.FullName })
Invoke-Paso 'dex' { & "$bt\d8.bat" --release --min-api 23 --lib $jar --output $build $clases }
Invoke-Paso 'empaquetar' { & "$jdk\bin\jar.exe" --update --no-manifest --file "$build\base.apk" -C $build classes.dex }
Invoke-Paso 'alinear' { & "$bt\zipalign.exe" -f -p 4 "$build\base.apk" "$build\alineado.apk" }

# Clave de firma: fuera del repo.
$firmas = Join-Path $env:LOCALAPPDATA 'Dockit\launcher'
$ks = Join-Path $firmas 'firma.jks'
$pwf = Join-Path $firmas 'firma.txt'
if (-not (Test-Path $ks)) {
  New-Item -ItemType Directory -Force -Path $firmas | Out-Null
  $pw = -join ((48..57) + (97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
  [System.IO.File]::WriteAllText($pwf, $pw)
  Invoke-Paso 'clave nueva' { & "$jdk\bin\keytool.exe" -genkeypair -keystore $ks -alias dockit -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=Dockit Launcher' -storepass $pw -keypass $pw }
}
Invoke-Paso 'firmar' { & "$bt\apksigner.bat" sign --ks $ks --ks-key-alias dockit --ks-pass "file:$pwf" --out "$build\dockit-launcher.apk" "$build\alineado.apk" }

Remove-Item "$build\base.apk", "$build\alineado.apk", "$build\res.zip", "$build\classes.dex" -ErrorAction SilentlyContinue
# Version de la app: la leen el servidor (para ofrecerla) y el instalador.
$version = @{ codigo = [int]$manifiesto.manifest.versionCode; version = $manifiesto.manifest.versionName; depurar = [bool]$Depurar } | ConvertTo-Json -Compress
[System.IO.File]::WriteAllText("$build\dockit-launcher.json", $version)
Write-Host "Listo: $build\dockit-launcher.apk"
