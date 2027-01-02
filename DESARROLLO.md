# Desarrollo

Cómo correr Dockit desde el código y cómo armar el instalador.

## Requisitos

- Windows 10 u 11 y Node 18 o más nuevo. El servidor no tiene dependencias de npm.
- Para usar un dispositivo por USB: `adb` en el PATH (o en `%LOCALAPPDATA%\Android\Sdk\platform-tools`) y la depuración USB activada en el dispositivo.
- Todo se configura en la página de la PC y queda en `%APPDATA%\Dockit\config.json`. Para desarrollo, un `.env` a partir de `.env.example` puede fijar esos valores y los puertos.

## Correr

```
npm start                 # servidor en http://127.0.0.1:3000
```

Se cierra con Ctrl+C.

- Interfaz del dispositivo: `http://127.0.0.1:3000` (por USB, la misma dirección en el dispositivo).
- Página de la PC: `http://127.0.0.1:3000/pc` (dispositivos, accesos, personalización, conexiones y general). Cada sección tiene su dirección, como `/pc#accesos`.
- Dispositivo por USB: Dockit le pasa el puerto solo; si no, `adb reverse tcp:3000 tcp:3000`.
- Temperaturas: `sensors\sensors.ps1`, como administrador. Necesita LibreHardwareMonitor (su biblioteca y el driver PawnIO).
- Los datos quedan en `%APPDATA%\Dockit` (o en `DOCKIT_DATA_DIR`).

## Pruebas

```
npm test          # servidor, accesos, WiFi, idiomas y canal con la app, contra servicios simulados (sin internet ni cuentas reales)
npm run test:app  # la app de la PC de verdad (app\build): abre unos segundos un ícono en la bandeja y una ventana. Node 22 o más nuevo
npm run test:instalador  # arma dos versiones, instala, actualiza y desinstala de verdad, con otro nombre. Tarda más de un minuto
npm run build     # valida web/: sintaxis ES5, efectos prohibidos y animaciones permitidas
```

Las pruebas nunca usan los puertos 3000 ni 3001, trabajan en una carpeta temporal e ignoran el `.env`. Para apuntar a servicios simulados usan variables que no van en `.env.example`: `SPOTIFY_API_BASE`, `SPOTIFY_ACCOUNTS_BASE`, `LRCLIB_BASE`, `DISCORD_API_BASE`, `DISCORD_IPC_DIR` y `DISCORD_RETRY_MS` (con `test/mocks/mock-discord.js`), `DOCKIT_WX_BASE` (clima) y `DOCKIT_GEO_BASE` (buscador de ciudades). Los ayudantes de Windows se reemplazan por simuladores (`test/mocks/`): `DOCKIT_MIXER_HELPER`, `DOCKIT_ADB_HELPER` (adb), `DOCKIT_SUSPENDER_HELPER` (suspender la PC), `DOCKIT_APK_DIR` (la APK) y `DOCKIT_MEDIOS_HELPER` (medios y notificaciones; su estado sale del JSON de `DOCKIT_MOCK_MEDIOS`), así las pruebas nunca leen lo que suena ni las notificaciones reales.

## App de la PC

`app/Dockit.cs` es una ventana WebView2 y un ícono en la bandeja, en C# con .NET Framework 4.8. Muestra `/pc`, arranca el servidor sin consola, lo vuelve a levantar si se cae y lo cierra al salir.

```
powershell -ExecutionPolicy Bypass -File app\compilar.ps1    # deja app\build\Dockit.exe
```

- La primera vez baja el SDK de WebView2 de nuget.org (versión y SHA-256 fijos) a `app\paquetes`; con `-Paquete ruta.nupkg` usa uno que ya esté en el disco. Compila con el `csc` de Windows, que entiende hasta C# 5.
- `Dockit.exe` abre la ventana (si ya está corriendo, trae la que hay), `--bandeja` arranca sin ventana y `--salir` cierra la que está corriendo. Cerrar la ventana la esconde en la bandeja, con la página dormida; se sale desde el menú del ícono.
- Usa `node\node.exe` de la carpeta del programa o, si no está, el Node del PATH.
- **Canal con el servidor** (`server/app.js`): la app lo arranca con `DOCKIT_APP=1` y lee de su salida líneas `@dockit {json}` con el idioma, la dirección o el error. Cuando la app se va, se cierra la entrada del servidor y termina solo. El resto de la salida va a `dockit.log`, en la carpeta de datos.
- Los textos de la ventana y la bandeja llevan los dos idiomas juntos en el código: `Textos.T("Salir", "Quit")`.
- `DOCKIT_DEV=1` habilita las herramientas de desarrollo en la ventana. Si el puerto 3000 está ocupado por otro servidor, la app lo dice y no muestra esa página.

## Instalador

```
powershell -ExecutionPolicy Bypass -File instalador\armar.ps1    # deja instalador\build\Dockit-Setup-x.y.z.exe
```

- Necesita Inno Setup 6 y, para la APK que va adentro, el JDK 17 y el SDK de Android (`launcher/LEEME.md`). La versión es la de `package.json`. La primera vez baja Node, adb, LibreHardwareMonitor, PawnIO y el instalador de WebView2 a `app\paquetes`, y los verifica (SHA-256 fijo; el de WebView2, por la firma de Microsoft). Lo que se incluye y sus licencias están en `TERCEROS.md`.
- De `server/` y `web/` entra solo lo versionado. Si hay cambios sin commitear, `armar.ps1` avisa: ese instalador no es para publicar.
- Se instala para el usuario, en `%LOCALAPPDATA%\Programs\Dockit`, sin administrador. Los datos quedan aparte (`%APPDATA%\Dockit`) y al desinstalar se pregunta si se borran.
- **Temperaturas:** es un segundo instalador (`instalador/sensores.iss`), dentro del primero, porque pide administrador. Instala PawnIO y deja `sensors.ps1` con sus bibliotecas en `Archivos de programa\Dockit Sensores`, como tarea programada de la cuenta SYSTEM. Se elige al instalar o después, en `/pc` › Conexiones, que también ofrece actualizarlo cuando cambian sus archivos (`version.txt`).
- **Inicio con Windows:** un valor en `HKCU\…\Run`. Lo pone el instalador y se cambia en `/pc` › General; una actualización no lo toca.

### Publicar una versión

1. Subir el número en `package.json` y armar el instalador.
2. Crear en GitHub una *release* con la etiqueta `vx.y.z` y adjuntar `Dockit-Setup-x.y.z.exe`, con ese nombre exacto.

Dockit mira la última *release* del repositorio de `producto.json` al minuto de arrancar y una vez por día (`server/modules/instalacion/actualizaciones.js`). No cuentan los borradores ni las *prerelease*. Baja el instalador solo cuando el usuario toca Actualizar, comprueba el SHA-256 que informa GitHub y lo abre en silencio (`/ACTUALIZAR=1`): cierra Dockit, reemplaza el programa entero y lo vuelve a abrir. La versión anterior queda aparte hasta que termina: si algo falla, vuelve, y `/pc` lo dice (el motivo queda en `actualizacion.log`, en la carpeta de datos). Desde el código no se busca nada. Para las pruebas: `DOCKIT_GITHUB_BASE`, `DOCKIT_GITHUB_ESPERA` y `DOCKIT_RUN_BASE`.

## Linux

La app y los ayudantes están en `linux/`, en Rust. Son dos programas: `dockit` (`src/app/`: la ventana con WebKitGTK, la bandeja, la nota rápida y el atajo) y `dockit-ayudante` (`src/ayudante.rs`, sin GTK: música y avisos, mezclador, control remoto, batería, íconos), que habla por líneas con el servidor igual que los de Windows. En el servidor, lo propio de Linux está en `server/plataforma/` y se elige con `plataforma.LINUX`; el código de Windows no cambia de lugar.

```
cd linux && cargo build --release        # en Ubuntu 24.04: libgtk-4-dev libwebkitgtk-6.0-dev libpulse-dev libhidapi-dev
npm run test:app-linux                   # la app de verdad, en una pantalla virtual (Xvfb)
dbus-run-session -- python3 linux/pruebas/ayudantes.py <dockit-ayudante>   # música, avisos y mezclador, en una sesión aparte
xvfb-run -a dbus-run-session python3 linux/pruebas/control.py <dockit-ayudante>   # el control remoto, en una pantalla virtual: nunca mueve el mouse real
bash linux/paquetes/armar.sh             # deja .deb, .rpm y .tar.xz en linux/paquetes/build
```

- Los paquetes se arman en Ubuntu 24.04, para que anden en las distribuciones más nuevas. Hacen falta `dpkg-deb`, `rpmbuild` y, para la APK, haberla compilado antes en Windows. La receta de AUR (`linux/paquetes/aur`) usa el `.deb` publicado.
- El archivo `paquete` de la carpeta del programa dice cómo se instaló (`deb`, `rpm`, `tar` o `aur`), y con eso `actualizaciones.js` elige qué bajar. Lo instala `actualizar.sh` con el gestor de paquetes del sistema, que pide la contraseña.
- Los datos quedan en `~/.local/share/dockit`. Los textos que nombran a Windows tienen su versión en `web/idiomas/pc-linux.js` y `server/idiomas/linux.json`.
- Mientras Linux sea beta, sale en versiones preliminares aparte, sin el `.exe`: `dockit_x.y.z_amd64.deb` y `dockit-x.y.z-linux-x86_64.tar.xz`, con esos nombres exactos. El `.rpm` todavía no se publica.

## Idiomas

Dockit tiene un solo idioma para la PC y todos los dispositivos. Se elige en `/pc` › General y se guarda en `config.json` (`idioma`: `auto`, `es` o `en`); `auto` usa español si Windows está en español y, si no, inglés. Al cambiarlo, los dispositivos se enteran con la próxima respuesta de la PC (cabecera `X-Idioma`) y se recargan solos, salvo en Letra, con una ventana abierta o con algo a medio escribir: esperan.

- Los textos se escriben en español en el código y ese texto es la clave de su traducción: `SK.t('Abriendo {0} en la PC', nombre)` en la web y `TX.t(…)` en el servidor (al responder, no al cargar el módulo). En el HTML, `data-t`.
- Traducciones: `web/idiomas/en.js` (dispositivo), `web/idiomas/pc-en.js` (solo `/pc`), `server/idiomas/en.json` y, para la APK, el bloque `EN` de `launcher/assets/conexion.html` (usa el idioma del dispositivo).
- `test/test-idioma.js` falla si un texto no pasa por la función, le falta el inglés o sobra una traducción.
- Quedan en español: el registro de la consola, los errores de `?debug=1`, `reset.html`, los scripts y los motivos de `sensors.ps1` y del ayudante de medios (llegan por la API, pero la interfaz no los muestra).

> **Pruebas visuales:** la compilación 84.0.4147.0 de Chromium no aplica `gap` en flexbox, así que junta los íconos con el texto y no sirve para juzgar espacios ni textos cortados. Usarla para la compatibilidad de JavaScript, y mirar las pantallas en un navegador más nuevo. Falta confirmar `gap` en un WebView 84 real.

## Medir en el dispositivo

`http://127.0.0.1:3000/?debug=1` muestra los FPS abajo a la derecha y los errores de JavaScript en pantalla. En reposo no debería moverse nada.

## Actualizaciones de la interfaz

Los archivos de `web/` salen de la caché del service worker. Cuando cambia cualquiera, el dispositivo baja la versión nueva solo y recarga una vez, pero nunca con una ventana abierta o en Letra: espera.

## APK

Ver `launcher/LEEME.md`.
