'use strict';
// La batería de los dispositivos inalámbricos de la PC (leer.js), para su widget de Inicio. Se lee cuando un dispositivo la pide, como mucho
// cada 5 minutos para todos juntos, y solo con el widget puesto en la tablet o en el celular: sin nadie mirando no se lee nada.
// Mientras falte alguno de los que se muestran, cada 1 minuto y con el estado de la PC, que se pide cada 3 s: al prenderlo, aparece solo.
// En bateria.json, de la carpeta de datos: los que se vieron alguna vez, cuáles se muestran y con qué nombre (se elige en /pc).
var fs = require('fs'), path = require('path');
var TX = require('../../idioma'), H = require('../../http'), config = require('../../config'), L = require('./leer'), Q = require('../../../web/nucleo/cuadricula');
var CADA = 290000, FALTA = +process.env.DOCKIT_BATERIA_FALTA || 60000, BAJA = 20, REARMA = 30, MAX = 40, NOMBRE = 24;   // CADA: algo menos que el reloj de los dispositivos (5 min); DOCKIT_BATERIA_FALTA, solo en las pruebas
var ID = /^[bhr]-[0-9a-f]{12}$/;

function crear(ctx) {
  // D: { id: { n (del sistema), t (tipo), p (la última), nombre (el elegido), no (no se muestra), baja (ya pasó por 20 %), ev (cuándo, para avisar) } }
  // V: lo de la última lectura, { id: { p, c } } de los prendidos.
  var file = path.join(ctx.cfg.DATOS, 'bateria.json'), D = cargar(), V = {}, version = 1, leido = 0, leyendo = null, avisado = {};

  function cargar() {
    var o, r = {};
    try { o = JSON.parse(fs.readFileSync(file, 'utf8')).dispositivos; } catch (e) { /* todavía no hay */ }
    Object.keys(o && typeof o === 'object' ? o : {}).slice(0, MAX).forEach(function (k) {
      var x = o[k];
      if (ID.test(k) && x && typeof x === 'object') r[k] = { n: texto(x.n, 60), t: texto(x.t, 12), p: Number.isInteger(x.p) ? x.p : null, nombre: texto(x.nombre, NOMBRE), no: x.no === true, baja: x.baja === true, ev: Number.isSafeInteger(x.ev) ? x.ev : 0 };
    });
    return r;
  }
  function guardar() {
    var tmp = file + '.' + process.pid + '.tmp';
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(tmp, JSON.stringify({ dispositivos: D }), { mode: 0o600 }); fs.renameSync(tmp, file); return true; }
    catch (e) { try { fs.unlinkSync(tmp); } catch (e2) { /* no llegó a crearse */ } return false; }
  }
  function texto(v, max) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().slice(0, max) : ''; }
  function puesto() { var i = config.get().interfaz; return !!Q.donde(Q.de(i, []), 'bateria') || !!Q.dondeCelular(i, 'bateria'); }

  function tomar(l) {
    var antes = JSON.stringify([D, V]);
    V = {};
    l.forEach(function (x) {
      var d = D[x.id], p = x.p;
      if (!d) { if (Object.keys(D).length >= MAX) return; d = D[x.id] = { n: '', t: '', p: null, nombre: '', no: false, baja: false, ev: 0 }; }
      d.n = x.n; d.t = x.t;
      if (!x.on) return;
      if (p === null) p = d.p;   // cargando, sin decir cuánto: queda la última
      if (p === null) return;
      if (p > REARMA) { d.baja = false; d.ev = 0; }
      else if (p <= BAJA && !x.c && !d.baja) { d.baja = true; d.ev = d.p === null ? 0 : Date.now(); }   // la primera vez que se lo ve no bajó: ya estaba así
      d.p = p;
      V[x.id] = { p: p, c: x.c };
    });
    if (JSON.stringify([D, V]) === antes) return;
    version++;
    guardar();
  }
  function falta() { return Object.keys(D).some(function (i) { return !D[i].no && !V[i]; }); }
  // pc: con /pc abierta, para elegir cuáles se muestran, no se espera tanto.
  function leer(pc) {
    if (leyendo) return leyendo;
    if (Date.now() - leido < (pc ? 20000 : falta() ? FALTA : CADA)) return Promise.resolve();
    leyendo = L.leer(ctx.cfg.DATOS, function (m) { if (!avisado[m]) { avisado[m] = 1; ctx.log('Batería:', m); } }).then(function (l) { leido = Date.now(); leyendo = null; tomar(l); }, function () { leido = Date.now(); leyendo = null; });
    return leyendo;
  }
  function nombre(d) { return d.nombre || d.n || { mouse: 'Mouse', teclado: TX.t('Teclado'), auriculares: TX.t('Auriculares'), buds: TX.t('Auriculares'), joystick: 'Joystick' }[d.t] || TX.t('Dispositivo'); }
  function orden(a, b) { return a.p - b.p || a.n.localeCompare(b.n); }

  // Los elegidos que están prendidos, primero el que menos tiene. ninguno: hay vistos, y todos sin elegir.
  async function ver(req, res) {
    var k = Object.keys(D), si = puesto();
    if (si) { await leer(); k = Object.keys(D); }
    H.json(res, 200, { v: version, puesto: si, ninguno: !!k.length && k.every(function (i) { return D[i].no; }),
      l: !si ? [] : k.filter(function (i) { return V[i] && !D[i].no; }).map(function (i) { return { id: i, n: nombre(D[i]), t: D[i].t, p: V[i].p, c: V[i].c, ev: D[i].ev }; }).sort(orden) });
  }
  // Para /pc: todos los que se vieron, con los apagados al final.
  function todos() {
    return { v: version, puesto: puesto(), l: Object.keys(D).map(function (i) { var x = V[i]; return { id: i, n: nombre(D[i]), propio: D[i].nombre, t: D[i].t, p: x ? x.p : null, c: !!x && x.c, si: !D[i].no }; })
      .sort(function (a, b) { return (a.p === null) - (b.p === null) || a.n.localeCompare(b.n); }) };
  }
  async function cambiar(req, res) {
    var b = await H.leerJson(req, 1024), d = b && ID.test(b.id) && D[b.id], antes = d && JSON.stringify(d);
    if (!d || ('si' in b && typeof b.si !== 'boolean') || ('nombre' in b && typeof b.nombre !== 'string')) return H.json(res, 400, { error: 'bad_value' });
    if ('si' in b) d.no = !b.si;
    if ('nombre' in b) d.nombre = texto(b.nombre, NOMBRE);
    if (JSON.stringify(d) !== antes) {
      if (!guardar()) { D[b.id] = JSON.parse(antes); return H.json(res, 500, { error: 'save_failed' }); }
      version++;
    }
    H.json(res, 200, todos());
  }
  ctx.bateria = { version: function () { if (falta() && puesto()) leer(); return version; } };
  return { rutas: {
    'GET /api/bateria': ver,
    'GET /api/bateria/dispositivos': async function (req, res) { if (puesto()) await leer(true); H.json(res, 200, todos()); },
    'POST /api/bateria/dispositivos': cambiar
  } };
}
module.exports = { crear: crear };
