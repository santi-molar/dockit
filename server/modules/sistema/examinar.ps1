# Dockit - abre la ventana de Windows para elegir un programa (pagina de accesos de la PC > Examinar).
# Lo llama apps.js, que manda los textos en el idioma elegido (SK_TITULO y SK_FILTRO). Escribe la ruta elegida, o nada si se cancela. La ventana sale por delante del navegador.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
$duenio = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; Opacity = 0; StartPosition = 'CenterScreen'; Width = 1; Height = 1 }
$duenio.Show(); $duenio.Activate()
$d = New-Object System.Windows.Forms.OpenFileDialog
$d.Title = $env:SK_TITULO
$d.Filter = $env:SK_FILTRO + ' (*.exe;*.lnk)|*.exe;*.lnk'
$d.DereferenceLinks = $false
if ($d.ShowDialog($duenio) -eq [System.Windows.Forms.DialogResult]::OK) { $d.FileName }
$duenio.Close()
