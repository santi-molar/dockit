'use strict';
// Medios y notificaciones de Windows (ayudante.cs), para cualquier app: Chrome, VLC, Spotify sin cuenta conectada…
//   GET  /api/medios                 lo que suena (SMTC), con el volumen general de Windows.
//   GET  /api/medios/tapa?k=clave    la tapa de lo que suena (la clave cambia con la canción).
//   POST /api/medios/accion          { a: toggle|play|pause|next|prev|seek, pos }.
//   GET  /api/notificaciones?desde=n las notificaciones nuevas desde que arrancó el servidor (n: la última vista).
//   GET  /api/notificaciones/logo?a= el ícono de la app de una notificación. Su color va con cada notificación (Docki, web/nucleo/docki.js).
// Las notificaciones se apagan desde la página de la PC (config.notificaciones); por WiFi piden permiso aparte.
var TX = require('../../idioma');
var crypto = require('crypto'), H = require('../../http'), mixer = require('../audio/mixer'), procesoLib = require('./proceso');

var ACCIONES = { toggle: 1, play: 1, pause: 1, next: 1, prev: 1, seek: 1 };

// "SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify" → "Spotify"; "Chrome" → "Chrome"; "vlc.exe" → "Vlc".
function nombreApp(aumid) {
  var s = String(aumid || ''), m = /!([^!]+)$/.exec(s);
  if (m) s = m[1];
  s = s.replace(/\.exe$/i, '').split(/[\\\/]/).pop().split('.').pop().replace(/_[a-z0-9]{13}$/, '');
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}
function sha(s) { return crypto.createHash('sha1').update(s).digest('hex').slice(0, 16); }

// El color de una app para Docki: uno muy oscuro se aclara, para que se despegue del fondo. '' si no hay color.
function colorApp(c) {
  var n, l, i;
  if (!/^#[0-9a-f]{6}$/.test(c || '')) return '';
  n = parseInt(c.slice(1), 16); l = [n >> 16 & 255, n >> 8 & 255, n & 255];
  for (i = 0; i < 12 && l[0] * .299 + l[1] * .587 + l[2] * .114 < 80; i++) l = l.map(function (v) { return Math.round(v + (255 - v) * .12); });
  return '#' + l.map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join('');
}

function crear(ctx) {
  var json = H.json, config = ctx.config, ayudante = procesoLib.crear(ctx.cfg.DATOS);
  var EST = { t: 0, body: null, vuelo: null }, TAPA = { k: '', tipo: '', b: null }, VOL = { t: 0, v: null };
  var N = { t: 0, vuelo: null, base: false, vistas: {}, seq: 0, items: [], acceso: '', error: '' }, LOGOS = {};

  function error(res, e) { json(res, 503, { error: 'helper_failed', detail: e.message }); }

  // Volumen general de Windows (el mezclador lo tiene como "master"), con caché de 1,5 s. null si el mezclador está apagado.
  function volumen() {
    if (!mixer.supported()) return Promise.resolve(null);
    if (Date.now() - VOL.t < 1500) return Promise.resolve(VOL.v);
    return mixer.request('list').then(function (r) { VOL = { t: Date.now(), v: r.ok && r.master ? { v: r.master.volume, mudo: !!r.master.muted } : null }; return VOL.v; }, function () { return null; });
  }

  function leerEstado() {
    if (EST.body && Date.now() - EST.t < 400) return Promise.resolve(EST.body);
    if (EST.vuelo) return EST.vuelo;
    EST.vuelo = Promise.all([ayudante.pedir('estado'), volumen()]).then(function (x) {
      var r = x[0], b;
      EST.vuelo = null;
      if (!r.ok) throw new Error(r.error || 'error del ayudante');
      b = { supported: true, hay: !!r.hay, volumen: x[1], at: Date.now() };
      if (r.hay) {
        b.app = nombreApp(r.app); b.spotify = /spotify/i.test(r.app || '');
        b.titulo = r.titulo || ''; b.artista = r.artista || ''; b.album = r.album || '';
        b.sonando = !!r.sonando; b.pos = r.pos || 0; b.dur = r.dur || 0; b.puede = r.puede || {};
        b.tapa = r.tapa ? sha([r.app, b.titulo, b.artista, b.album].join('\u0000')) : '';
      }
      EST = { t: Date.now(), body: b, vuelo: null };
      return b;
    }, function (e) { EST.vuelo = null; throw e; });
    return EST.vuelo;
  }

  async function estado(req, res) {
    if (!config.get().medios) return json(res, 200, { supported: false, reason: TX.t('Los controles multimedia de Windows están desactivados en la PC.') });
    try { json(res, 200, await leerEstado()); } catch (e) { error(res, e); }
  }
  async function tapa(req, res, u) {
    var k = String(u.searchParams.get('k') || ''), b, r;
    if (!config.get().medios || !/^[0-9a-f]{16}$/.test(k)) return json(res, 404, { error: 'not_found' });
    if (TAPA.k !== k) {
      try { b = await leerEstado(); r = b.tapa === k ? await ayudante.pedir('tapa') : null; } catch (e) { return error(res, e); }
      if (!r || !r.ok || !/^image\//.test(r.tipo || 'image/')) return json(res, 404, { error: 'not_found' });
      TAPA = { k: k, tipo: r.tipo && /^image\/[a-z+.-]+$/.test(r.tipo) ? r.tipo : 'image/jpeg', b: Buffer.from(r.b64, 'base64') };
    }
    res.writeHead(200, { 'Content-Type': TAPA.tipo, 'Content-Length': TAPA.b.length, 'Cache-Control': 'private, max-age=86400' });
    res.end(TAPA.b);
  }
  async function accion(req, res) {
    var b = await H.leerJson(req, 512), r;
    if (!config.get().medios) return json(res, 409, { error: 'disabled' });
    if (!b || !ACCIONES[b.a]) return json(res, 400, { error: 'bad_action' });
    if (b.a === 'seek' && !(typeof b.pos === 'number' && isFinite(b.pos) && b.pos >= 0)) return json(res, 400, { error: 'bad_pos' });
    try { r = await ayudante.pedir('accion', { a: b.a, pos: b.a === 'seek' ? Math.round(b.pos) : 0 }); } catch (e) { return error(res, e); }
    EST.t = 0;   // la próxima lectura muestra el cambio
    if (!r.ok) return json(res, 409, { error: 'no_session', detail: r.error });
    json(res, 200, { ok: true, hecho: !!r.hecho });
  }

  // ---------- Notificaciones ----------
  // Se lee el centro de actividades como mucho cada 1 s y solo si alguien pregunta. La primera lectura marca todo lo que
  // ya estaba como visto: solo se avisa lo que llega después. Cada nueva recibe un número creciente.
  function leerNotif() {
    if (N.vuelo) return N.vuelo;   // también mientras falta un color
    if (Date.now() - N.t < 1000) return Promise.resolve();
    var yo = N;   // si se apagan mientras tanto, N es otro y esta lectura ya no cuenta
    N.vuelo = ayudante.pedir('notif').then(function (r) {
      var vivas = {}, nuevas = {};
      if (N !== yo) return;
      N.t = Date.now();
      if (!r.ok) { N.vuelo = null; N.error = r.error || 'error del ayudante'; return; }
      N.acceso = r.acceso; N.error = '';
      (r.lista || []).forEach(function (n) {
        vivas[n.nid] = 1;
        if (N.vistas[n.nid] || !N.base) { N.vistas[n.nid] = 1; return; }
        N.vistas[n.nid] = 1;
        N.items.push({ id: ++N.seq, app: n.app || nombreApp(n.aumid), titulo: n.titulo || '', texto: n.texto || '', t: n.t || Date.now(), logo: n.aumid ? sha(n.aumid) : '' });
        if (n.aumid) { nuevas[sha(n.aumid)] = 1; LOGOS[sha(n.aumid)] = LOGOS[sha(n.aumid)] || { aumid: n.aumid, b: null, color: '' }; }
      });
      for (var k in N.vistas) if (!vivas[k]) delete N.vistas[k];   // la descartaron en Windows
      if (N.items.length > 20) N.items = N.items.slice(-20);
      N.base = true;
      return colores(Object.keys(nuevas)).then(function () { yo.vuelo = null; });
    }).catch(function (e) { yo.vuelo = null; yo.t = Date.now(); yo.error = e.message; });
    return N.vuelo;
  }
  // El ícono de una app se lee una sola vez, con su primera notificación: así el color ya va con ella. Si tarda, sale sin color.
  function colores(l) {
    l = l.filter(function (k) { return !LOGOS[k].b && !LOGOS[k].sin; }).map(function (k) { return leerLogo(LOGOS[k]).catch(function () {}); });
    if (!l.length) return Promise.resolve();
    return Promise.race([Promise.all(l), new Promise(function (ok) { setTimeout(ok, 1000); })]);
  }
  // true si quedó leído; false si la app no tiene ícono.
  function leerLogo(l) {
    return ayudante.pedir('logo', { app: aumidPlano(l.aumid) }).then(function (r) {
      if (!r.ok) { l.sin = true; return false; }
      l.b = Buffer.from(r.b64, 'base64'); l.tipo = /^image\/[a-z+.-]+$/.test(r.tipo || '') ? r.tipo : 'image/png'; l.color = colorApp(r.color);
      return true;
    });
  }
  async function notificaciones(req, res, u) {
    var desde = parseInt(u.searchParams.get('desde'), 10) || 0;
    if (!config.get().notificaciones) return json(res, 200, { supported: false, reason: TX.t('Las notificaciones están desactivadas en la PC.') });
    await leerNotif();
    if (N.error && !N.base) return json(res, 503, { error: 'helper_failed', detail: N.error });
    if (N.acceso && N.acceso !== 'Allowed') return json(res, 200, { supported: false, reason: TX.t('Windows no le da acceso a Dockit a las notificaciones: se habilita en Configuración › Privacidad y seguridad › Notificaciones.') });
    json(res, 200, { supported: true, ultimo: N.seq, ahora: Date.now(), items: N.items.filter(function (x) { return x.id > desde; }).map(function (x) { return Object.assign({ color: LOGOS[x.logo] ? LOGOS[x.logo].color : '' }, x); }) });
  }
  // El AUMID viaja sin comillas y con / en lugar de \ (los de programas comunes son rutas); el ayudante compara igual.
  function aumidPlano(a) { return String(a).replace(/\\/g, '/').replace(/"/g, ''); }
  async function logo(req, res, u) {
    var k = String(u.searchParams.get('a') || ''), l = LOGOS[k];
    if (!l || !config.get().notificaciones) return json(res, 404, { error: 'not_found' });
    if (!l.b) {
      try { if (!await leerLogo(l)) return json(res, 404, { error: 'not_found' }); } catch (e) { return error(res, e); }
    }
    res.writeHead(200, { 'Content-Type': l.tipo, 'Content-Length': l.b.length, 'Cache-Control': 'private, max-age=86400' });
    res.end(l.b);
  }

  // Al apagarlos desde la PC se suelta lo leído; si se apagan los dos, se cierra el ayudante.
  config.alCambiar(function (c) {
    if (!c.notificaciones) { N = { t: 0, vuelo: null, base: false, vistas: {}, seq: N.seq, items: [], acceso: '', error: '' }; LOGOS = {}; }
    if (!c.medios) { EST = { t: 0, body: null, vuelo: null }; TAPA = { k: '', tipo: '', b: null }; }
    if (!c.medios && !c.notificaciones) ayudante.cerrar();
  });

  return {
    rutas: {
      'GET /api/medios': estado,
      'GET /api/medios/tapa': tapa,
      'POST /api/medios/accion': accion,
      'GET /api/notificaciones': notificaciones,
      'GET /api/notificaciones/logo': logo
    },
    // Al arrancar, se compila el ayudante (si hace falta) y se toma la base de notificaciones: así la primera
    // que llegue después ya se avisa.
    alIniciar: function () { if (config.get().notificaciones) leerNotif(); },
    cerrar: ayudante.cerrar
  };
}

module.exports = { crear: crear, nombreApp: nombreApp, colorApp: colorApp };
