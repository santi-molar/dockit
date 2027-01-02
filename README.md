# Dockit

<img src="marca/logo.png" alt="dockit" width="206">

**Español** · [English](README.en.md)

Convertí una tablet o un celular viejo en un tablero de tu PC con Windows o, en beta, con Linux. Gratis y de código abierto.

![Inicio de Dockit en una tablet: accesos, clima, notas, estado de la PC, el mate, pomodoro y reproductor](capturas/es/inicio.png)

## Qué hace

- **Música:** maneja lo que suene en la PC, en cualquier app, y muestra la letra al ritmo de la canción.
- **Mezclador:** el volumen de cada programa por separado.
- **Estado de la PC:** uso de la CPU, la GPU y la RAM y, si instalás esa parte, las temperaturas. También la apaga. Por cable, la pantalla del dispositivo se apaga cuando bloqueás, suspendés o apagás la PC, y se prende cuando volvés.
- **Accesos:** abre programas, sitios y atajos de teclado de la PC.
- **Control remoto:** usa el dispositivo como mouse y teclado de la PC, con atajos como copiar, pegar o cambiar de ventana. Mientras se usa, la PC lo avisa y lo podés cortar desde ahí.
- **Avisos:** muestra las notificaciones de la PC.
- **Widgets:** clima, pomodoro, notas con texto, listas, fotos y dibujos (las hacés en la PC, también con Alt + Shift + N desde cualquier programa, y tildás las tareas desde el dispositivo), Spotify, un mate y Claude Code (cómo va cada chat y cuántos tokens usás; si querés, permitís o rechazás desde el dispositivo lo que te pide). Inicio es una cuadrícula: en la PC ves la pantalla del dispositivo y arrastrás cada widget y cada acceso a su lugar, con el tamaño que quieras, por separado para la tablet y para el celular. También podés ocultar las barras.

Todo se configura en la PC. El dispositivo solo muestra y controla, así que alcanza con uno viejo.

| | |
|---|---|
| ![Inicio con los widgets de Spotify, Claude, notas, PC y clima](capturas/es/widgets.png) | ![Letra sincronizada](capturas/es/letra.png) |
| ![Pantalla de Spotify con playlists](capturas/es/spotify.png) | ![Organizar Inicio desde la PC](capturas/es/pc.png) |
| ![Control remoto: touchpad, botones del mouse, atajos y flechas](capturas/es/control.png) | |

*Las capturas usan canciones, playlists y chats inventados.*

## Qué necesitás

- Una PC de 64 bits con Windows 10 (versión 1903 o posterior) u 11, o con Linux (beta): Ubuntu 24.04, Debian 13 o una distribución de esa época en adelante.
- Una tablet o un celular con Chrome 84 o posterior. La app de Dockit para el dispositivo es opcional y pide Android 6 o posterior; Android 5, experimental: todavía no se probó en un aparato real.
- Un cable USB, o que los dos estén en la misma red WiFi.

## Instalación

### Windows

1. Bajá `Dockit-Setup` de la [página de versiones](https://github.com/santi-molar/dockit/releases/latest) y abrilo. No pide administrador, salvo que elijas instalar la lectura de temperaturas.
2. El instalador no está firmado, así que Windows puede mostrar «Windows protegió su PC». Para seguir, elegí **Más información** y después **Ejecutar de todas formas**. Hacelo solo si lo bajaste de esta página.
3. En la ventana de Dockit, entrá a **Dispositivos** y seguí los pasos para conectar el tuyo por cable o por WiFi.

En este video ves cómo conectarlo, por WiFi y por cable (1:45, sin sonido):

https://github.com/user-attachments/assets/bf881f3e-f327-40aa-a125-85f8b48a34d9

### Linux (beta)

Es la primera versión para Linux y puede tener errores: [contanos lo que encuentres](https://github.com/santi-molar/dockit/issues). Bajá el archivo de la [página de versiones](https://github.com/santi-molar/dockit/releases):

| Distribución | Archivo | Cómo se instala |
|---|---|---|
| Debian, Ubuntu, Mint | `.deb` | `sudo apt install ./dockit_*_amd64.deb` |
| Las demás | `.tar.xz` | Descomprimilo y abrí `./instalar.sh`. Queda en tu carpeta de usuario, sin contraseña. Necesita WebKitGTK 6.0 |

Después abrí Dockit desde tus aplicaciones y seguí los pasos de **Dispositivos**. Por cable hace falta `adb` (paquete `adb` o `android-tools`).

Anda en KDE Plasma, GNOME y Xfce. Algunas cosas dependen del escritorio:

- **Control remoto y atajos:** en GNOME y KDE con Wayland, el sistema te pide permiso la primera vez.
- **GNOME:** para ver el ícono de la bandeja hace falta la extensión [AppIndicator](https://extensions.gnome.org/extension/615/appindicator-support/). Con Wayland, las ventanas de Dockit no pueden elegir su lugar ni quedar siempre encima.
- **Avisos:** se ven los que llegan con Dockit abierto.

## Conexiones opcionales

| Conexión | Qué agrega | Qué pide |
|---|---|---|
| **Spotify** | Búsqueda, playlists, cola y dispositivos | Crear una app gratis en el panel de desarrolladores de Spotify. La cuenta dueña de esa app necesita Premium |
| **Made For You** (experimental) | Descubrimiento semanal y mixes diarios | Autorizarlo aparte. **Usa una API privada de Spotify, va contra sus condiciones y puede dejar de andar** |
| **Discord** | Micrófono, ensordecer, salir del canal, soundboard y, en la tablet, las personas del canal con su volumen | Crear una app gratis en el portal de desarrolladores de Discord |

Las tres vienen apagadas. Se conectan en **Conexiones**, en la ventana de la PC, que explica cada paso.

## Privacidad

Dockit no tiene servidores propios ni junta estadísticas. Tus datos quedan en tu PC: en `%APPDATA%\Dockit` o, en Linux, en `~/.local/share/dockit`. Por WiFi, los dispositivos se vinculan con un código y la conexión va cifrada. Para usar el control remoto por WiFi, además, cada uno necesita tu permiso.

Se conecta a internet solo para esto:

- **Open-Meteo:** el clima y el buscador de ciudades.
- **LRCLIB:** la letra. Recibe el título, el artista, el álbum y la duración de la canción.
- **GitHub:** al iniciar y una vez por día, para ver si hay una versión nueva, y para bajarla si la instalás. Se puede pausar en General.
- **Los sitios que agregues como accesos:** para bajar sus íconos.
- **Spotify y Discord:** solo si los conectás.
- **Microsoft:** durante la instalación, solo si a Windows le falta WebView2.

El widget de Claude Code lee en tu PC el nombre, la carpeta y el estado de los chats abiertos. Lo demás viene apagado y se prende en **Conexiones**: «Detalle y uso» lee también las conversaciones; «Lo que te queda del plan» se lo pregunta a Claude Code cada 5 minutos, sin mandar mensajes; y los permisos, los avisos y «Pedirle que siga» agregan a Dockit en la configuración de Claude Code (`settings.json`). Mientras el widget está puesto, los dispositivos vinculados pueden ver esos datos; para responder por WiFi, cada uno necesita tu permiso.

Las notas que escribís se guardan en tu PC. Los dispositivos vinculados pueden leerlas y tildar tareas.

## Desarrollo

Cómo correrlo desde el código, probarlo y armar el instalador: [DESARROLLO.md](DESARROLLO.md).

## Licencia

GPL-3.0: ver [LICENSE](LICENSE). Los programas, bibliotecas e íconos de terceros están en [TERCEROS.md](TERCEROS.md).

Dockit es un proyecto independiente. No está afiliado a Anthropic, Discord, Microsoft ni Spotify, y ninguna de esas empresas lo respalda. Sus nombres y logos son de cada una. La mascota del widget de Claude es de Anthropic.
