# Dockit - servicio de sensores (ayudante persistente).
# Carga LibreHardwareMonitorLib.dll por reflexion, abre el driver una sola vez y publica
# GET http://127.0.0.1:8086/thermals con el JSON normalizado que consume Dockit.
# Uso: powershell.exe -NoProfile -ExecutionPolicy Bypass -File sensors.ps1
# Prueba sin listener: powershell.exe -NoProfile -ExecutionPolicy Bypass -File sensors.ps1 -Once
[CmdletBinding()]
param(
  [switch]$Once
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# El sistema usa coma decimal: forzamos cultura invariante para que el JSON use punto.
$Invariant = [System.Globalization.CultureInfo]::InvariantCulture
[System.Threading.Thread]::CurrentThread.CurrentCulture = $Invariant
[System.Threading.Thread]::CurrentThread.CurrentUICulture = $Invariant

# Solo loopback: nunca se acepta otra interfaz ni otro puerto.
$ListenPrefix = 'http://127.0.0.1:8086/'

function Get-HelperDllPath {
  # Instalado: la de al lado gana siempre, porque ahi corre como SYSTEM.
  $aca = [System.IO.Path]::Combine($PSScriptRoot, 'LibreHardwareMonitorLib.dll')
  if (Test-Path -LiteralPath $aca -PathType Leaf) { return $aca }
  $custom = $env:DOCKIT_THERMALS_DLL
  if (-not [string]::IsNullOrWhiteSpace($custom)) {
    return [System.IO.Path]::GetFullPath($custom)
  }
  $base = $env:LOCALAPPDATA
  if ([string]::IsNullOrWhiteSpace($base)) { $base = $env:USERPROFILE }
  return [System.IO.Path]::Combine($base, 'LibreHardwareMonitor', 'LibreHardwareMonitorLib.dll')
}

function Test-IsAdmin {
  try {
    $identity = [System.Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object System.Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([System.Security.Principal.WindowsBuiltInRole]::Administrator)
  } catch {
    return $false
  }
}

function New-Failure([string]$Reason, [string]$Hint) {
  return [pscustomobject]@{
    available = $false
    reason    = $Reason
    hint      = $Hint
  }
}

function Format-Json($Value) {
  return ($Value | ConvertTo-Json -Depth 8 -Compress)
}

function Get-Rounded($Value, [int]$Digits) {
  if ($null -eq $Value) { return $null }
  $number = [double]$Value
  if ([double]::IsNaN($number) -or [double]::IsInfinity($number)) { return $null }
  return [double][Math]::Round($number, $Digits, [System.MidpointRounding]::AwayFromZero)
}

function Add-SensorValues($Hardware, [string]$Kind, $List) {
  foreach ($sensor in $Hardware.Sensors) {
    $value = $sensor.Value
    if ($null -eq $value) { continue }
    $number = [double]$value
    if ([double]::IsNaN($number) -or [double]::IsInfinity($number)) { continue }
    [void]$List.Add([pscustomobject]@{
      kind  = $Kind
      type  = [string]$sensor.SensorType
      name  = [string]$sensor.Name
      value = $number
    })
  }
}

# Update() sobre el hardware y su subhardware; despues lee los sensores ya actualizados.
function Read-HardwareSensors($Computer) {
  $list = New-Object 'System.Collections.Generic.List[object]'
  foreach ($hardware in $Computer.Hardware) {
    $hardware.Update()
    Add-SensorValues -Hardware $hardware -Kind ([string]$hardware.HardwareType) -List $list
    foreach ($sub in $hardware.SubHardware) {
      $sub.Update()
      Add-SensorValues -Hardware $sub -Kind ([string]$hardware.HardwareType) -List $list
    }
  }
  return $list
}

function Find-Sensor($List, [string]$Kind, [string]$Type, [string[]]$Names) {
  foreach ($name in $Names) {
    foreach ($sensor in $List) {
      if ($sensor.kind -eq $Kind -and $sensor.type -eq $Type -and $sensor.name -eq $name) {
        return $sensor
      }
    }
  }
  return $null
}

function Get-Snapshot($Computer) {
  $list = Read-HardwareSensors -Computer $Computer

  $cpuName = $null
  $gpuName = $null
  foreach ($hardware in $Computer.Hardware) {
    $kind = [string]$hardware.HardwareType
    if ($null -eq $cpuName -and $kind -eq 'Cpu') { $cpuName = [string]$hardware.Name }
    if ($null -eq $gpuName -and $kind -like 'Gpu*') { $gpuName = [string]$hardware.Name }
  }

  $cpuTemp = Find-Sensor -List $list -Kind 'Cpu' -Type 'Temperature' -Names @('CPU Package', 'Core (Tctl/Tdie)')
  $cpuLoad = Find-Sensor -List $list -Kind 'Cpu' -Type 'Load' -Names @('CPU Total')

  $cores = New-Object 'System.Collections.Generic.List[object]'
  foreach ($sensor in $list) {
    if ($sensor.kind -eq 'Cpu' -and $sensor.type -eq 'Clock' -and $sensor.name -match '^CPU Core #\d+') {
      [void]$cores.Add($sensor)
    }
  }
  $cpuClock = $null
  if ($cores.Count -gt 0) {
    $sum = 0.0
    foreach ($core in $cores) { $sum += ($core.value / 1000.0) }
    $cpuClock = Get-Rounded ($sum / $cores.Count) 1
  }

  $gpuEdge = Find-Sensor -List $list -Kind 'GpuAmd' -Type 'Temperature' -Names @('GPU Core')
  if ($null -eq $gpuEdge) { $gpuEdge = Find-Sensor -List $list -Kind 'GpuNvidia' -Type 'Temperature' -Names @('GPU Core') }
  if ($null -eq $gpuEdge) { $gpuEdge = Find-Sensor -List $list -Kind 'GpuIntel' -Type 'Temperature' -Names @('GPU Core') }
  $gpuHot = Find-Sensor -List $list -Kind 'GpuAmd' -Type 'Temperature' -Names @('GPU Hot Spot', 'GPU Hotspot')
  if ($null -eq $gpuHot) { $gpuHot = Find-Sensor -List $list -Kind 'GpuNvidia' -Type 'Temperature' -Names @('GPU Hot Spot', 'GPU Hotspot') }
  if ($null -eq $gpuHot) { $gpuHot = Find-Sensor -List $list -Kind 'GpuIntel' -Type 'Temperature' -Names @('GPU Hot Spot', 'GPU Hotspot') }
  $gpuLoad = Find-Sensor -List $list -Kind 'GpuAmd' -Type 'Load' -Names @('GPU Core')
  if ($null -eq $gpuLoad) { $gpuLoad = Find-Sensor -List $list -Kind 'GpuNvidia' -Type 'Load' -Names @('GPU Core') }
  if ($null -eq $gpuLoad) { $gpuLoad = Find-Sensor -List $list -Kind 'GpuIntel' -Type 'Load' -Names @('GPU Core') }
  $gpuClockSensor = Find-Sensor -List $list -Kind 'GpuAmd' -Type 'Clock' -Names @('GPU Core')
  if ($null -eq $gpuClockSensor) { $gpuClockSensor = Find-Sensor -List $list -Kind 'GpuNvidia' -Type 'Clock' -Names @('GPU Core') }
  if ($null -eq $gpuClockSensor) { $gpuClockSensor = Find-Sensor -List $list -Kind 'GpuIntel' -Type 'Clock' -Names @('GPU Core') }
  $gpuPower = Find-Sensor -List $list -Kind 'GpuAmd' -Type 'Power' -Names @('GPU Package', 'GPU Core')
  if ($null -eq $gpuPower) { $gpuPower = Find-Sensor -List $list -Kind 'GpuNvidia' -Type 'Power' -Names @('GPU Package', 'GPU Core') }
  if ($null -eq $gpuPower) { $gpuPower = Find-Sensor -List $list -Kind 'GpuIntel' -Type 'Power' -Names @('GPU Package', 'GPU Core') }

  # Todos los sensores de tipo Fan de cualquier hardware, con su unidad (LHM informa RPM para Fan).
  $fans = New-Object 'System.Collections.Generic.List[object]'
  foreach ($sensor in $list) {
    if ($sensor.type -eq 'Fan') {
      [void]$fans.Add([pscustomobject]@{
        name  = $sensor.name
        value = Get-Rounded $sensor.value 1
        unit  = 'RPM'
      })
    }
  }

  $gpuClock = $null
  if ($null -ne $gpuClockSensor) { $gpuClock = Get-Rounded ($gpuClockSensor.value / 1000.0) 1 }

  return [pscustomobject]@{
    available = $true
    source    = 'LibreHardwareMonitor'
    updated   = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    cpu       = [pscustomobject]@{
      name  = $cpuName
      temp  = Get-Rounded $(if ($null -ne $cpuTemp) { $cpuTemp.value } else { $null }) 0
      load  = Get-Rounded $(if ($null -ne $cpuLoad) { $cpuLoad.value } else { $null }) 0
      clock = $cpuClock
    }
    gpu       = [pscustomobject]@{
      name    = $gpuName
      edge    = Get-Rounded $(if ($null -ne $gpuEdge) { $gpuEdge.value } else { $null }) 0
      hotspot = Get-Rounded $(if ($null -ne $gpuHot) { $gpuHot.value } else { $null }) 0
      load    = Get-Rounded $(if ($null -ne $gpuLoad) { $gpuLoad.value } else { $null }) 0
      clock   = $gpuClock
      power   = Get-Rounded $(if ($null -ne $gpuPower) { $gpuPower.value } else { $null }) 0
    }
    fans      = $fans.ToArray()
  }
}

function Send-Json($Response, [int]$Status, $Body) {
  $json = Format-Json $Body
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
  $Response.StatusCode = $Status
  $Response.ContentType = 'application/json; charset=utf-8'
  $Response.ContentLength64 = $bytes.Length
  $Response.OutputStream.Write($bytes, 0, $bytes.Length)
  $Response.OutputStream.Close()
}

$DllPath = Get-HelperDllPath
$Computer = $null
$StartupError = $null

if (-not (Test-Path -LiteralPath $DllPath -PathType Leaf)) {
  $StartupError = New-Failure "No se encontró LibreHardwareMonitorLib.dll en $DllPath." 'Instalá LibreHardwareMonitor o configurá DOCKIT_THERMALS_DLL con la ruta completa de la biblioteca.'
} elseif (-not (Test-IsAdmin)) {
  $StartupError = New-Failure 'El servicio de sensores necesita permisos de administrador para abrir el driver de hardware.' 'Ejecutá scripts\instalar-tareas.bat como administrador para registrar la tarea Dockit-Sensors (RunLevel Highest) y volvé a iniciar sesión.'
} else {
  try {
    [void][System.Reflection.Assembly]::LoadFrom($DllPath)
    $Computer = New-Object LibreHardwareMonitor.Hardware.Computer
    $Computer.IsCpuEnabled = $true
    $Computer.IsGpuEnabled = $true
    $Computer.IsMotherboardEnabled = $true
    $Computer.IsControllerEnabled = $true
    $Computer.Open()
    if ($Computer.Hardware.Count -eq 0) { throw 'No se detectó ningún hardware; el driver de sensores no abrió.' }
  } catch {
    if ($null -ne $Computer) {
      try { $Computer.Close() } catch { }
      $Computer = $null
    }
    $StartupError = New-Failure ('No se pudo iniciar el acceso a los sensores: ' + $_.Exception.Message) 'Verificá que la tarea Dockit-Sensors se ejecute como administrador (RunLevel Highest) y que el driver de LibreHardwareMonitor esté instalado.'
  }
}

if ($Once) {
  if ($null -ne $StartupError) {
    Write-Output (Format-Json $StartupError)
    exit 1
  }
  try {
    $snapshot = Get-Snapshot -Computer $Computer
    Write-Output (Format-Json $snapshot)
    exit 0
  } catch {
    Write-Output (Format-Json (New-Failure ('No se pudieron leer los sensores: ' + $_.Exception.Message) 'Verificá que la tarea Dockit-Sensors se ejecute como administrador.'))
    exit 1
  } finally {
    if ($null -ne $Computer) { try { $Computer.Close() } catch { } }
  }
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($ListenPrefix)
try {
  $listener.Start()
} catch {
  if ($null -ne $Computer) { try { $Computer.Close() } catch { } }
  Write-Error ('No se pudo escuchar en ' + $ListenPrefix + ': ' + $_.Exception.Message)
  exit 1
}

try {
  while ($listener.IsListening) {
    $context = $null
    try {
      $context = $listener.GetContext()
    } catch {
      break
    }
    try {
      $status = 200
      if ($context.Request.HttpMethod -ne 'GET') {
        $status = 405
        $body = New-Failure 'Método no permitido.' 'Usá GET /thermals.'
      } elseif ($context.Request.Url.AbsolutePath -ne '/thermals') {
        $status = 404
        $body = New-Failure 'Ruta no encontrada.' 'El único endpoint es GET /thermals.'
      } elseif ($null -ne $StartupError) {
        $status = 503
        $body = $StartupError
      } else {
        try {
          $body = Get-Snapshot -Computer $Computer
        } catch {
          $status = 503
          $body = New-Failure ('No se pudieron leer los sensores: ' + $_.Exception.Message) 'Verificá que la tarea Dockit-Sensors se ejecute como administrador.'
        }
      }
      Send-Json -Response $context.Response -Status $status -Body $body
    } catch {
      try { $context.Response.Abort() } catch { }
    } finally {
      if ($null -ne $context) { try { $context.Response.Close() } catch { } }
    }
  }
} finally {
  if ($null -ne $Computer) { try { $Computer.Close() } catch { } }
  try { $listener.Stop() } catch { }
  try { $listener.Close() } catch { }
}
