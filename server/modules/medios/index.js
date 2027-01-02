'use strict';
// Medios y notificaciones de Windows (ayudante.cs), para cualquier app: Chrome, VLC, Spotify sin cuenta conectada…
//   GET  /api/medios                 lo que suena (SMTC), con el volumen general de Windows.
//   GET  /api/medios/tapa?k=clave    la tapa de lo que suena (la clave cambia con la canción).
//   POST /api/medios/accion          { a: toggle|play|pause|next|prev|seek, pos }.
//   GET  /api/notificaciones?desde=n las notificaciones nuevas desde que arrancó el servidor (n: la última vista). Con &espera=1
//                                    contesta cuando llega una, o a los 12 s: el dispositivo no pregunta a cada rato.
//   GET  /api/notificaciones/logo?a= el dibujo de la app de una notificación, en blanco (nunca la imagen de Windows). Su color va con la
//                                    notificación; sin dibujo, el dispositivo pone la inicial.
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
// Spotify o Spotifast, otro cliente suyo: con la cuenta conectada, el estado sale de Spotify. El mismo criterio que EsSpotify en ayudante.cs.
function esSpotify(aumid) { return /spotify|spotifast/i.test(String(aumid || '')); }
function sha(s) { return crypto.createHash('sha1').update(s).digest('hex').slice(0, 16); }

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
        b.app = r.nombre || nombreApp(r.app); b.spotify = esSpotify(r.app);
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
      if (r && r.ok && r.url) r = await bajar(r.url);
      if (!r || !r.ok || !/^image\//.test(r.tipo || 'image/')) return json(res, 404, { error: 'not_found' });
      TAPA = { k: k, tipo: r.tipo && /^image\/[a-z+.-]+$/.test(r.tipo) ? r.tipo : 'image/jpeg', b: Buffer.from(r.b64, 'base64') };
    }
    res.writeHead(200, { 'Content-Type': TAPA.tipo, 'Content-Length': TAPA.b.length, 'Cache-Control': 'private, max-age=86400' });
    res.end(TAPA.b);
  }
  // En Linux, algunas apps dan la dirección de la tapa en vez de la imagen.
  async function bajar(url) {
    var r, b;
    try {
      r = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (!r.ok || +r.headers.get('content-length') > 4194304) return null;
      b = Buffer.from(await r.arrayBuffer());
      return b.length > 4194304 ? null : { ok: true, tipo: r.headers.get('content-type') || '', b64: b.toString('base64') };
    } catch (e) { return null; }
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
    if (N.vuelo) return N.vuelo;
    if (Date.now() - N.t < 1000) return Promise.resolve();
    var yo = N;   // si se apagan mientras tanto, N es otro y esta lectura ya no cuenta
    N.vuelo = ayudante.pedir('notif').then(async function (r) {
      var vivas = {}, nuevas = [], figuras;
      if (N !== yo) return;
      if (!r.ok) { N.vuelo = null; N.t = Date.now(); N.error = r.error || 'error del ayudante'; return; }
      N.acceso = r.acceso; N.error = '';
      (r.lista || []).forEach(function (n) {
        vivas[n.nid] = 1;
        if (N.vistas[n.nid] || !N.base) { N.vistas[n.nid] = 1; return; }
        N.vistas[n.nid] = 1;
        nuevas.push({ app: n.app || nombreApp(n.aumid), aumid: n.aumid || '', titulo: n.titulo || '', texto: n.texto || '', t: n.t || Date.now() });
      });
      figuras = await Promise.all(nuevas.map(figuraDe));
      if (N !== yo) return;
      N.vuelo = null; N.t = Date.now();
      nuevas.forEach(function (n, i) {
        var f = figuras[i], k = f && f.b ? sha(n.app + '\u0000' + n.aumid) : '';
        if (k) LOGOS[k] = f;
        N.items.push({ id: ++N.seq, app: n.app, titulo: n.titulo, texto: n.texto, t: n.t, logo: k, silueta: !!(k && f.silueta), color: f ? f.color : '' });
      });
      for (var k in N.vistas) if (!vivas[k]) delete N.vistas[k];   // la descartaron en Windows
      if (N.items.length > 20) N.items = N.items.slice(-20);
      N.base = true;
    }).catch(function (e) { yo.vuelo = null; yo.t = Date.now(); yo.error = e.message; });
    return N.vuelo;
  }
  // El dibujo y el color de su app (sistema/apps.js), o null. Separar un dibujo tarda: el aviso espera como mucho 1 s; la próxima ya está hecho.
  function figuraDe(n) {
    var t;
    return Promise.race([
      ctx.figura(n.app, n.aumid, function () {
        return ayudante.pedir('logo', { app: aumidPlano(n.aumid) }).then(function (r) { return r.ok ? Buffer.from(r.b64, 'base64') : null; });
      }).catch(function () { return null; }),
      new Promise(function (ok) { t = setTimeout(ok, 1000, null); })
    ]).then(function (f) { clearTimeout(t); return f; });
  }
  async function notificaciones(req, res, u) {
    var desde = parseInt(u.searchParams.get('desde'), 10) || 0;
    if (!config.get().notificaciones) return json(res, 200, notifDesde(desde));
    await leerNotif();
    if (N.error && !N.base) return json(res, 503, { error: 'helper_failed', detail: N.error });
    H.esperar(req, res, u.searchParams.get('espera') === '1', function () { leerNotif(); return notifDesde(desde); }, function (d) { return !d.supported || d.items.length || d.ultimo < desde; });
  }
  function notifDesde(desde) {
    if (!config.get().notificaciones) return { supported: false, reason: TX.t('Las notificaciones están desactivadas en la PC.') };
    if (N.acceso && N.acceso !== 'Allowed') return { supported: false, reason: TX.t('Windows no le da acceso a Dockit a las notificaciones: se habilita en Configuración › Privacidad y seguridad › Notificaciones.') };
    return { supported: true, ultimo: N.seq, ahora: Date.now(), items: N.items.filter(function (x) { return x.id > desde; }) };
  }
  // El AUMID viaja sin comillas y con / en lugar de \ (los de programas comunes son rutas); el ayudante compara igual.
  function aumidPlano(a) { return String(a).replace(/\\/g, '/').replace(/"/g, ''); }
  function logo(req, res, u) {
    var l = LOGOS[String(u.searchParams.get('a') || '')];
    if (!l || !config.get().notificaciones) return json(res, 404, { error: 'not_found' });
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

module.exports = { crear: crear, nombreApp: nombreApp, esSpotify: esSpotify };
