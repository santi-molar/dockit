'use strict';
// De dónde sale la batería: ayudante.cs, con lo que Windows guarda de cada dispositivo Bluetooth y lo que contestan los mouse con receptor
// CompX (ATK, VXE), y, para los auriculares con receptor, HeadsetControl. Los dos terminan solos: no queda nada abierto.
// En Linux, en lugar de ayudante.cs va el de linux/src/ayudantes/bateria.rs: todo lo que conoce el sistema y los mismos mouse.
// DOCKIT_BATERIA_HELPER (solo pruebas) reemplaza a los dos por un simulador en Node.
var cp = require('child_process'), crypto = require('crypto'), fs = require('fs'), path = require('path'), cs = require('../../compilar-cs'), plataforma = require('../../plataforma');
var SIMULADOR = process.env.DOCKIT_BATERIA_HELPER || '', RAIZ = path.join(__dirname, '..', '..', '..');
// El que viene con Dockit o, en desarrollo, el que bajó instalador/armar.ps1.
var HC = [path.join(RAIZ, 'auriculares', 'headsetcontrol.exe'), path.join(RAIZ, 'app', 'paquetes', 'headsetcontrol-4.4.0.exe')];
if (plataforma.LINUX) HC = [path.join(RAIZ, 'auriculares', 'headsetcontrol'), '/usr/bin/headsetcontrol', '/usr/local/bin/headsetcontrol'];

function id(tipo, x) { return tipo + '-' + crypto.createHash('sha1').update(String(x).toLowerCase()).digest('hex').slice(0, 12); }
// 'mouse' | 'teclado' | 'auriculares' | 'buds' | 'joystick' | '' (no se sabe), por el nombre.
function porNombre(n) {
  return /\bbuds?\d*\b|earbud|airpod|\bpods\b/i.test(n) ? 'buds' : /headset|headphone|earphone|auricular|\bcloud\b/i.test(n) ? 'auriculares' : /controller|gamepad|joystick|joy-?con|dualsense|dualshock|\bmando\b/i.test(n) ? 'joystick' :
    /mouse|\bmice\b|rat[oó]n|trackball/i.test(n) ? 'mouse' : /keyboard|teclado|\bkeys\b/i.test(n) ? 'teclado' : '';
}
// Por el tipo que declara por Bluetooth (Class of Device): audio (4) o periférico (5).
function porClase(c) {
  var grande = c >> 8 & 31, chico = c >> 2 & 63;
  if (grande === 4) return [1, 2, 6].indexOf(chico) >= 0 ? 'auriculares' : '';
  if (grande !== 5) return '';
  return [1, 2].indexOf(chico & 15) >= 0 ? 'joystick' : chico >> 4 === 2 ? 'mouse' : chico >> 4 ? 'teclado' : '';
}
// Como lo da el sistema, sin lo que sobra. '' si es el nombre del receptor y no el del dispositivo: va el tipo.
function limpiar(n) {
  if (/dongle|receiver|receptor|adapter/i.test(n)) return '';
  return String(n).replace(/\bhands-?free( ag)?\b( audio)?/ig, '').replace(/\bwireless\b/ig, '').replace(/\s+/g, ' ').replace(/^[\s\-–]+|[\s\-–]+$/g, '').slice(0, 60);
}

// Los renglones de ayudante.cs → [{ id, n, t, on, p, c }]. Solo los que informan batería.
function deBluetooth(salida) {
  var por = {};
  String(salida || '').split(/\r?\n/).forEach(function (l) {
    var x = l.split('\t'), d, b;
    if (x.length !== 7 || x[0] === 'RECEPTOR') return;
    d = por[x[1]] = por[x[1]] || { n: '', p: null, on: false, cod: 0, hid: '' };
    if (x[0] === 'HID') { if (x[2] === 'Mouse') d.hid = 'mouse'; else if (x[2] === 'Keyboard') d.hid = d.hid || 'teclado'; return; }
    d.bt = true;
    b = x[4] === '' ? NaN : +x[4];
    if (b >= 0 && b <= 100 && (d.p === null || x[0] === 'EQUIPO')) d.p = b;
    if (x[3] === '1') d.on = true;
    if (x[5]) d.cod = +x[5];
    if (x[0] === 'EQUIPO') d.n = x[6];
  });
  return Object.keys(por).filter(function (k) { return por[k].bt && por[k].p !== null; }).map(function (k) {
    var d = por[k];
    return { id: id('b', k), n: limpiar(d.n), t: porNombre(d.n) || porClase(d.cod) || d.hid, on: d.on, p: d.p, c: false };
  });
}
// Los renglones SISTEMA de bateria.rs: solo están los prendidos, y traen el tipo.
function deSistema(salida) {
  return String(salida || '').split(/\r?\n/).map(function (l) { return l.split('\t'); }).filter(function (x) { return x.length === 7 && x[0] === 'SISTEMA' && x[4] !== '' && +x[4] >= 0 && +x[4] <= 100; }).map(function (x) {
    var t = porNombre(x[6]);
    return { id: id('b', x[1]), n: limpiar(x[6]), t: t === 'buds' ? t : x[2] || t, on: true, p: Math.round(+x[4]), c: x[5] === '1' };
  });
}
// Los renglones RECEPTOR de ayudante.cs. Si no contesta, está apagado.
function deReceptores(salida) {
  var ya = {};
  return String(salida || '').split(/\r?\n/).map(function (l) { return l.split('\t'); }).filter(function (x) { return x.length === 7 && x[0] === 'RECEPTOR' && !ya[x[1]] && (ya[x[1]] = true); }).map(function (x) {
    var on = x[3] === '1' && x[4] !== '' && +x[4] >= 0 && +x[4] <= 100;
    return { id: id('r', x[1]), n: limpiar(x[6]), t: 'mouse', on: on, p: on ? +x[4] : null, c: on && x[5] === '1' };
  });
}
// La salida de «headsetcontrol -b -o json». Sin respuesta, están apagados. Cargando, algunos no dicen cuánto: p, null.
function deAuriculares(salida) {
  var o;
  try { o = JSON.parse(salida); } catch (e) { return []; }
  return ((o && Array.isArray(o.devices) && o.devices) || []).filter(function (d) { return d && d.battery; }).map(function (d) {
    var c = d.battery.status === 'BATTERY_CHARGING', on = c || d.battery.status === 'BATTERY_AVAILABLE', p = d.battery.level;
    return { id: id('h', d.id_vendor + ':' + d.id_product), n: limpiar(d.device || d.product || ''), t: 'auriculares', on: on, p: on && typeof p === 'number' && p >= 0 && p <= 100 ? Math.round(p) : null, c: c };
  });
}

function correr(exe, args) {
  return new Promise(function (ok, no) { cp.execFile(exe, args, { windowsHide: true, timeout: 8000, maxBuffer: 1048576 }, function (e, so) { if (e && !so) no(e); else ok(String(so || '')); }); });
}
// Todo junto. avisar(mensaje): lo que no se pudo leer; lo demás sale igual.
function leer(dirDatos, avisar) {
  var hc = HC.filter(function (f) { return fs.existsSync(f); })[0];
  function uno(p, fn) { return p.then(fn, function (e) { avisar(e.message); return []; }); }
  if (!SIMULADOR && !plataforma.puede('bateria')) return Promise.resolve([]);
  return Promise.all([
    uno(SIMULADOR ? correr(process.execPath, [SIMULADOR, 'bluetooth']) : plataforma.LINUX ? plataforma.linux.ayudante('bateria').then(function (a) { return correr(a.exe, a.args); }) : cs.compilar('bateria', path.join(__dirname, 'ayudante.cs'), function () { return []; }, dirDatos).then(function (exe) { return correr(exe, []); }), function (s) { return deBluetooth(s).concat(deSistema(s), deReceptores(s)); }),
    uno(SIMULADOR ? correr(process.execPath, [SIMULADOR, 'auriculares']) : hc ? correr(hc, ['-b', '-o', 'json']) : Promise.resolve(''), deAuriculares)
  ]).then(function (l) { return l[0].concat(l[1]); });
}

module.exports = { leer: leer, deBluetooth: deBluetooth, deReceptores: deReceptores, deSistema: deSistema, deAuriculares: deAuriculares, limpiar: limpiar, porNombre: porNombre, porClase: porClase };
