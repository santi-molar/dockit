'use strict';
// La app de Android (Dockit Launcher) que viene con Dockit: dónde está y qué versión es. La usan la instalación por cable
// (modules/sistema/adb.js) y la descarga por WiFi (modules/wifi/entrega.js). Instalado: apk/; desde el código: lo que
// deja launcher/compilar.ps1.
var fs = require('fs'), path = require('path'), RAIZ = path.join(__dirname, '..');
var LUGARES = process.env.DOCKIT_APK_DIR ? [process.env.DOCKIT_APK_DIR] : [path.join(RAIZ, 'apk'), path.join(RAIZ, 'launcher', 'build')];

// { archivo, codigo, version, bytes } o null si no está.
function app() {
  var i, f, v, n;
  for (i = 0; i < LUGARES.length; i++) {
    f = path.join(LUGARES[i], 'dockit-launcher');
    try {
      v = JSON.parse(fs.readFileSync(f + '.json', 'utf8')); n = fs.statSync(f + '.apk').size;
      if (v.codigo > 0 && /^[\d.]+$/.test(v.version)) return { archivo: f + '.apk', codigo: v.codigo, version: v.version, bytes: n };
    } catch (e) { /* no está acá */ }
  }
  return null;
}
// Versión de la app que hace un pedido, por su User-Agent (Principal.java); 0 si no es la app.
function deAgente(ua) { var m = /\bDockitLauncher\/(\d{1,6})\b/.exec(ua || ''); return m ? +m[1] : 0; }

module.exports = { app: app, deAgente: deAgente, ID: require('../producto.json').idAndroid };
