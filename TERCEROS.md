# Componentes de terceros

El instalador de Dockit para Windows incluye estos programas, bibliotecas e íconos. Los programas y las bibliotecas van sin modificar; de los íconos se guarda solo el trazo. Cada uno conserva su licencia. Los textos completos están en la carpeta `licencias` o en el archivo que se indica.

*The Dockit installer for Windows bundles these programs, libraries and icons. Programs and libraries are unmodified; only the outline of each icon is kept. Each one keeps its own license. The full texts are in the `licencias` folder or in the file shown.*

| Componente | Para qué | Licencia | Código |
|---|---|---|---|
| Node.js 24.22.1 | Corre el servidor local | MIT y las de sus componentes (`licencias/Node.js.txt`) | https://github.com/nodejs/node/tree/v24.22.1 |
| Microsoft WebView2 SDK 1.0.4402.50 | Muestra la ventana | BSD de 3 cláusulas (`WebView2-LICENSE.txt` y `WebView2-NOTICE.txt`) | https://www.nuget.org/packages/Microsoft.Web.WebView2 |
| Instalador de WebView2 Runtime | Solo si a Windows le falta WebView2 | Términos de Microsoft | https://developer.microsoft.com/microsoft-edge/webview2 |
| Android Debug Bridge (adb) 37.0.1 | Conexión por cable USB | Apache 2.0 y otras (`adb/NOTICE.txt`) | https://android.googlesource.com/platform/packages/modules/adb |
| HeadsetControl 4.4.0 | Batería de los auriculares con receptor | GPL 3.0 (`licencias/HeadsetControl-GPL-3.0.txt`) | https://github.com/Sapd/HeadsetControl/tree/4.4.0 |
| LibreHardwareMonitorLib 0.9.6 | Temperaturas (opcional) | MPL 2.0 (`licencias/MPL-2.0.txt`) y las de sus componentes (`licencias/LibreHardwareMonitor-terceros.txt`) | https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/tree/v0.9.6 |
| RAMSPDToolkit, © Florian K. | Temperaturas (opcional) | MPL 2.0 (`licencias/MPL-2.0.txt`) | https://github.com/Blacktempel/RAMSPDToolkit |
| DiskInfoToolkit, © Florian K. | Temperaturas (opcional) | MPL 2.0 (`licencias/MPL-2.0.txt`) | https://github.com/Blacktempel/DiskInfoToolkit |
| BlackSharp.Core, © Florian K. | Temperaturas (opcional) | MPL 2.0 (`licencias/MPL-2.0.txt`) | https://github.com/Blacktempel/BlackSharp |
| HidSharp, © James Bellinger | Temperaturas (opcional) | Apache 2.0 (`licencias/HidSharp.txt`) | https://software.seekye.com/hidsharp |
| Bibliotecas System.* y Microsoft.Bcl.* de .NET | Temperaturas (opcional) | MIT (`licencias/dotnet.txt` y `licencias/dotnet-terceros.txt`) | https://github.com/dotnet/runtime |
| PawnIO 2.2.0 | Controlador que lee los sensores (opcional) | GPL 2.0 o posterior, con excepciones (`licencias/PawnIO.txt`) | https://github.com/namazso/PawnIO |
| Simple Icons 16.41.0 | Íconos de marcas para los accesos | CC0 1.0 (`licencias/Simple-Icons.txt`), salvo los de `licencias/Simple-Icons-marcas.txt` | https://github.com/simple-icons/simple-icons |
| Tabler Icons 3.59.0 | Símbolos para los accesos | MIT (`licencias/Tabler-Icons.txt`) | https://github.com/tabler/tabler-icons |
| Inter | Tipografía de la interfaz | SIL Open Font License (`web/assets/fuentes/OFL.txt`) | https://github.com/rsms/inter |
| JetBrains Mono | Tipografía de los widgets de Claude | SIL Open Font License (`web/assets/fuentes/OFL-JetBrainsMono.txt`) | https://github.com/JetBrains/JetBrainsMono |
| Outfit | Tipografía del logo | SIL Open Font License (`web/assets/fuentes/OFL-Outfit.txt`) | https://github.com/Outfitio/Outfit-Fonts |

## En Linux

Los paquetes para Linux incluyen Node.js, HeadsetControl, Simple Icons, Tabler Icons y las tipografías de la tabla de arriba, con las mismas versiones y licencias, y además:

*The Linux packages bundle Node.js, HeadsetControl, Simple Icons, Tabler Icons and the fonts listed above, with the same versions and licenses, plus:*

| Componente | Para qué | Licencia | Código |
|---|---|---|---|
| Bibliotecas de Rust | La app y sus ayudantes | MIT, Apache 2.0 y otras: la lista completa, con sus textos, está en `licencias/Rust.txt`, dentro del paquete | La dirección de cada una figura en ese archivo |

GTK, WebKitGTK, PulseAudio, hidapi y adb no van incluidos: son los de cada distribución.

*GTK, WebKitGTK, PulseAudio, hidapi and adb are not bundled: Dockit uses the ones from your distribution.*

## Marcas

Dockit es un proyecto independiente. No está afiliado a Anthropic, Discord, Microsoft, Spotify ni a ninguna otra empresa nombrada, y ninguna lo respalda. Los nombres, logos e íconos de marcas son de sus dueños y se usan solo para identificar sus productos. La mascota que muestra el widget de Claude es de Anthropic: no forma parte de lo que se licencia con la GPL de Dockit.

*Dockit is an independent project. It is not affiliated with or endorsed by Anthropic, Discord, Microsoft, Spotify or any other company mentioned. Brand names, logos and icons belong to their owners and are used only to identify their products. The mascot shown in the Claude widget belongs to Anthropic: it is not covered by Dockit's GPL license.*
