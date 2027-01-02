# Dockit Launcher

La APK mínima de Dockit (`GUIA-ESTILO.md` §11). Muestra Dockit en un WebView a pantalla completa. Es una app común y, si se elige en Ajustes, la pantalla de inicio de Android. Todo lo que se ve es la página de Dockit, salvo `assets/conexion.html` (vincular, esperar a la PC y aviso de WebView viejo). Necesita Android 5 o más nuevo.

## Cómo se instala

Viene con Dockit (carpeta `apk` del programa) y se instala desde `/pc` › Dispositivos › «Instalar la app»:

- **Por WiFi:** muestra un QR y una dirección corta (`IP:3443/apk`). Es el mismo puerto del WiFi, así que el firewall se permite una sola vez. Es lo único que Dockit sirve sin cifrar, y solo mientras el diálogo está abierto (`server/modules/wifi/entrega.js`). Después de instalarla, el diálogo sigue con el código para vincular.
- **Por cable USB:** con la depuración USB aceptada, la instala con `adb install` y la abre (`server/modules/sistema/adb.js`).

Cuando Dockit trae una versión más nueva de la app, `/pc` ofrece actualizarla en cada dispositivo. Por WiFi lo sabe porque la app dice su versión en el User-Agent (`DockitLauncher/7`), y por cable se lo pregunta a Android. Se compara el `versionCode` del manifiesto: hay que subirlo en cada cambio.

Por cable se actualiza sola (`actualizarSola`, en `adb.js`): una vez por versión y dispositivo, solo si ya la tiene, con la pantalla prendida y sin nadie usando el control remoto ni el pomodoro. Si falla, queda el botón con el motivo. Lo que se probó se anota en `app-sola.json`, en la carpeta de datos.

## Cómo se conecta

- **Por cable:** `http://127.0.0.1:3000`, con el `adb reverse` de siempre y sin código. Si el cable contesta, se usa el cable, aunque el celular esté vinculado por WiFi.
- **Por WiFi:** la app abre `http://127.0.0.1:3001` en el propio equipo y pasa cada conexión a la PC por TLS (`Enlace.java`, `server/modules/wifi`). Así la página queda en un origen seguro (service worker) y por el aire va todo cifrado.

**Vincular por WiFi:**
1. En la PC, abrí Dockit › Dispositivos › Por WiFi › Activar (viene apagado) y después «Vincular un dispositivo».
2. En la app, escribí el código de 6 números. Dura 2 minutos y se anula a los 5 intentos.

Si el dispositivo se usa por cable, o si cambiaste de PC, se vincula desde Ajustes › General › Conexión con la PC.

En esa misma página se quita un dispositivo y se le permite leer las notificaciones de la PC o apagarla, que vienen apagados. Por WiFi nunca se pueden cambiar los accesos ni las cuentas (`server/modules/wifi/permisos.js`).

**Si el dispositivo no encuentra la PC:** escribí la dirección que aparece abajo del código. Si tampoco conecta, casi siempre es el firewall de Windows (tiene que permitir Node.js en esa red, puerto 3443 TCP y UDP) o un router que aísla los equipos entre sí.

**Cómo está protegido:** la PC crea su propio certificado y el celular guarda la huella al vincularse: después no acepta otro. El código no viaja (SRP-6a) y la prueba incluye esa huella, así que nadie puede meterse en el medio. La PC guarda solo el hash de la clave de cada celular. La clave y el certificado están en la carpeta de datos de Dockit, fuera del repo.

## Qué más hace

- Ocupa toda la pantalla, también la franja de la cámara (Android 9 o más): la página corre su contenido con `margenes()`.
- Pantalla siempre encendida, sin barras de Android.
- Una sola copia: si Android la abre como pantalla de inicio y también desde su ícono, queda una (`Principal.unica`). Dos copias cargaban la página dos veces.
- Atrás: cierra la ventana abierta, vuelve a Inicio y, desde ahí, sale. Como pantalla de inicio, solo cierra la ventana: nunca sale de Dockit.
- Si la PC no responde y el equipo no tiene Dockit guardado, muestra «Esperando la PC…» y se conecta solo cuando vuelve. Si ya lo tiene guardado (service worker), abre Dockit y la página misma avisa que no hay conexión.
- Le da a la página `window.DockitAndroid`, que solo responde si la página cargada es la de Dockit:
  - `conexion()`: `usb` o `wifi`.
  - `brillo(0..1 | -1)`: Dockit lo baja al 5 % en la suspensión y lo devuelve al salir.
  - `control(si)`: se abrió o se cerró el control remoto. Mientras se ve, el celular se puede usar también en vertical.
  - Al revés, la app le avisa a la página cuánto tapa el teclado: `SK.teclado(0..1)`.
  - `esInicio()` / `usarInicio(si)`: pantalla de inicio de Android. Cuando cambia, la página recibe el evento `pantalla-inicio`.
  - `vinculado()` / `vincular()`: si está vinculado por WiFi, y abrir la pantalla para hacerlo.
  - `apps()` / `abrir(paquete)`: las apps del equipo. Con Dockit como pantalla de inicio, se abren desde la barra lateral o manteniendo presionado el reloj (`web/components/tablet.js`).
- Los permisos son los de red y el de mantener despierto el WiFi mientras se ve Dockit por WiFi (en uso, gasta más batería). Android los da solos, sin preguntar.
- Las direcciones que no son de Dockit se abren afuera, con el navegador.
- En Android 5.0 la búsqueda de la PC por WiFi sale por la red que elija Android (desde el 5.1, siempre por el WiFi). Si con los datos móviles prendidos no la encuentra, se escribe la dirección que aparece en la PC.

## Compilar

Hace falta:
- el JDK 17;
- el SDK de Android en `%LOCALAPPDATA%\Android\Sdk`, con build-tools 35.0.0 y platforms/android-35.

No hacen falta Android Studio ni Gradle.

```
powershell -ExecutionPolicy Bypass -File launcher\compilar.ps1
```

El resultado queda en `launcher\build`: la APK y `dockit-launcher.json`, con su versión. Esa carpeta no se sube al repo. `instalador\armar.ps1` la compila y la incluye.

- El ID con el que se instala sale de `producto.json` (`idAndroid`). El paquete del código (`app.dockit.launcher`) no cambia.
- `-Depurar` permite inspeccionar la página con `chrome://inspect`. Esa APK no es para publicar.

**Clave de firma:** la primera compilación la crea en `%LOCALAPPDATA%\Dockit\launcher`, fuera del repo. No hay que borrarla: si se pierde, la APK nueva no se puede instalar encima y hay que desinstalar la anterior primero.

## Pantalla de inicio (opcional)

En el dispositivo, Ajustes › General › Pantalla de inicio. Android pregunta con cuál quedarse; si no se elige Dockit, la opción queda apagada. Viene apagada: hasta que se pide, Android nunca la ofrece.

Para volver a la anterior se apaga la misma opción, o se desinstala la app. La pantalla de inicio anterior queda instalada.

**Túnel USB:** el servidor de la PC rehace el `adb reverse tcp:3000 tcp:3000` solo cuando reconectás la tablet. Lo revisa cada 10 s.

## WebView viejo

Dockit necesita el WebView del sistema en la versión 84 o más nueva. Si el equipo tiene uno más viejo, la app muestra un aviso (`assets/conexion.html`). El botón Actualizar abre lo que haya que actualizar en Google Play: Android System WebView o, en Android 7, Chrome. Sin Google Play depende de la ROM.

Para ver qué versión tiene el equipo: `adb shell dumpsys package com.google.android.webview | findstr versionName` (en algunas ROM el paquete es `com.android.webview`).
