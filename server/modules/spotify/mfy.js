'use strict';
// Made For You (experimental, opcional): las playlists que Spotify arma para cada cuenta. La API pública no las da; salen
// de la API privada de sus apps (Pathfinder), que puede cambiar o cortarse sin aviso. Por eso va aparte: con su propia
// autorización (mfy.json), y si falla devuelve lo último guardado (mfy-listas.json) sin afectar al resto de Spotify.
// La autorización usa el Client ID de la app de escritorio de Spotify, como librespot, y vuelve a un puerto fijo: es el
// único que Spotify acepta para ese Client ID. Ese puerto se abre solo mientras se está autorizando.
var fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
var TX = require('../../idioma'), H = require('../../http');

var CLIENTE = '65b708073fc0480ea92a077233ca87bd', PERMISO = 'streaming';
// Consultas guardadas en Spotify: se piden por su identificador.
var Q_SECCION = 'eb3fba2d388cf4fc4d696b1757a58584e9538a3b515ea742e9cc9465807340be', Q_LISTA = '8964e8eafb21aa992a7d951d256d83285c04be2105d209262901de70cb97584a';
var SECCIONES = ['spotify:section:0JQ5DAUnp4wcj0bCb3wh3S', 'spotify:section:0JQ5DAnM3wGh0gz1MXnu89'];   // hecho para vos y tus mixes
var DJ = '37i9dQZF1EYkqdzj48dyYq';   // no se reproduce como una playlist
var TTL = 30 * 60000, ESPERA = 5 * 60000, AUTORIZAR = 10 * 60000, MAX_CANCIONES = 20;

function plano(s) {   // las descripciones traen HTML
  return String(s == null ? '' : s).replace(/<[^>]*>/g, ' ').replace(/&#(x?)([0-9a-f]{1,6});/gi, function (x, hex, n) { n = parseInt(n, hex ? 16 : 10); return n > 31 && n < 0x110000 ? String.fromCodePoint(n) : ' '; }).replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, 300);
}
function lista(v) { return Array.isArray(v) ? v : []; }
function tapas(fuentes) {
  return lista(fuentes).filter(function (f) { return f && typeof f.url === 'string' && f.url.indexOf('https://') === 0; })
    .map(function (f) { return { url: f.url, width: f.width || f.maxWidth || 0, height: f.height || f.maxHeight || 0 }; });
}
// Respuestas de Pathfinder a objetos como los de la Web API. null si no tienen la forma esperada.
function aPlaylists(d) {
  var secs = d && d.data && d.data.homeSections && d.data.homeSections.sections, out = [];
  if (!Array.isArray(secs)) return null;
  secs.forEach(function (s) {
    lista(s && s.sectionItems && s.sectionItems.items).forEach(function (i) {
      var p = i && i.content && i.content.data, m = p && /^spotify:playlist:([A-Za-z0-9]{22})$/.exec(p.uri), im = [];
      if (!m || m[1] === DJ || typeof p.name !== 'string' || !p.name) return;
      lista(p.images && p.images.items).forEach(function (x) { im = im.concat(tapas(x && x.sources)); });
      out.push({ type: 'playlist', source: 'mfy', id: m[1], uri: p.uri, name: p.name, description: plano(p.description), images: im });
    });
  });
  return out;
}
function aCanciones(d) {
  var c = d && d.data && d.data.playlistV2 && d.data.playlistV2.content, out = [];
  if (!c || !Array.isArray(c.items)) return null;
  c.items.forEach(function (i) {
    var t = i && i.itemV2 && i.itemV2.data, m = t && /^spotify:track:([A-Za-z0-9]{22})$/.exec(t.uri), al;
    if (!m || typeof t.name !== 'string') return;
    al = t.albumOfTrack || {};
    out.push({
      type: 'track', id: m[1], uri: t.uri, name: t.name, duration_ms: (t.trackDuration && t.trackDuration.totalMilliseconds) || 0,
      artists: lista(t.artists && t.artists.items).map(function (a) { return { name: (a && a.profile && a.profile.name) || '' }; }),
      album: { name: al.name || '', uri: al.uri || '', images: tapas(al.coverArt && al.coverArt.sources) }
    });
  });
  return { items: out, total: out.length };
}
function falla(codigo) { var e = new Error(codigo); e.codigo = codigo; return e; }

// o: { datos, log, cuentas, mercado() }
function crear(o) {
  var E = process.env, log = o.log, BASE = E.DOCKIT_MFY_BASE || 'https://api-partner.spotify.com', PUERTO = +E.DOCKIT_MFY_PUERTO || 8898;
  var VUELTA = 'http://127.0.0.1:' + PUERTO + '/login', ARCHIVO = path.join(o.datos, 'mfy.json'), GUARDADAS = path.join(o.datos, 'mfy-listas.json');
  var A = leer(ARCHIVO), L = leer(GUARDADAS), gen = 0;   // A: autorización; L: { t, idioma, items }
  var pausa = 0, proxima = 0, error = '', CANC = new Map(), enVuelo = null, renovando = null;
  if (A && !A.equipo) A = null;
  if (!A || !L || !Array.isArray(L.items)) L = null;   // sin autorización no se muestra nada

  function leer(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } }
  function escribir(f, v) {
    var tmp = f + '.' + process.pid + '.tmp';
    try { fs.mkdirSync(o.datos, { recursive: true }); fs.writeFileSync(tmp, JSON.stringify(v), { mode: 0o600 }); fs.renameSync(tmp, f); return true; }
    catch (e) { log('Made For You: no se pudo guardar ' + path.basename(f) + ':', e.message); return false; }
  }
  function borrar(f) { try { fs.unlinkSync(f); } catch (e) { /* ya no existe */ } }
  function activa() { return !!(A && A.refresh_token); }

  // ---------- Autorización ----------
  async function pedirToken(p) {
    var r = await fetch(o.cuentas + '/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(Object.assign({ client_id: CLIENTE }, p)).toString(), signal: AbortSignal.timeout(10000), redirect: 'error' });
    var j = {}; try { j = await r.json(); } catch (e) { /* cuerpo vacío */ }
    return { ok: r.ok && !!j.access_token, status: r.status, j: j };
  }
  function anotar(j, equipo, antes) { A = { access_token: j.access_token, refresh_token: j.refresh_token || antes, expires_at: Date.now() + ((j.expires_in || 3600) - 60) * 1000, equipo: equipo }; escribir(ARCHIVO, A); }
  function renovar() {
    if (renovando) return renovando;
    var mia = renovando = (async function () {
      var g = gen, usado = A.refresh_token, equipo = A.equipo, r = await pedirToken({ grant_type: 'refresh_token', refresh_token: usado });
      if (g !== gen) throw falla('cancelado');   // se quitó o se volvió a autorizar mientras tanto
      if (r.ok) return anotar(r.j, equipo, usado);
      if (r.status === 400 || r.status === 401) { A = { equipo: equipo, vencida: true }; escribir(ARCHIVO, A); throw falla('vencida'); }
      throw falla('red');
    })().finally(function () { if (renovando === mia) renovando = null; });
    return mia;
  }

  // La vuelta de Spotify: un servidor mínimo, que atiende solo ese pedido y se cierra al terminar.
  var V = null;   // { srv, reloj, pedidos: { state: verificador } }
  function b64url(b) { return b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function cerrar() { if (!V) return; clearTimeout(V.reloj); V.srv.close(); V = null; }
  function autorizar(res) {
    var ver = b64url(crypto.randomBytes(48)), estado = crypto.randomBytes(16).toString('hex');
    function listo() {
      clearTimeout(V.reloj);
      var k = Object.keys(V.pedidos); if (k.length >= 10) delete V.pedidos[k[0]];   // tope: esta ruta la puede pedir cualquier navegación
      V.pedidos[estado] = ver; V.reloj = setTimeout(cerrar, AUTORIZAR); V.reloj.unref();
      res.writeHead(302, { 'Cache-Control': 'no-store', Location: o.cuentas + '/authorize?' + new URLSearchParams({ client_id: CLIENTE, response_type: 'code', redirect_uri: VUELTA, scope: PERMISO, state: estado, code_challenge_method: 'S256', code_challenge: b64url(crypto.createHash('sha256').update(ver).digest()) }) });
      res.end();
    }
    if (V) return listo();
    var srv = http.createServer(function (req, r) { vuelta(req, r).catch(function (e) { log('Made For You:', e.message); if (!r.headersSent) H.pagina(r, 500, TX.t('No se pudo conectar'), TX.t('Volvé a intentar desde Dockit.')); }); });
    srv.once('error', function () { if (V) return listo(); H.pagina(res, 503, TX.t('No se pudo conectar'), TX.t('Otro programa está usando el puerto {0}, que Spotify necesita para esto. Cerralo y volvé a intentar.', PUERTO)); });
    srv.listen(PUERTO, '127.0.0.1', function () { srv.unref(); V = { srv: srv, pedidos: {} }; listo(); });
  }
  async function vuelta(req, res) {
    var u = new URL(req.url, VUELTA), q = u.searchParams, st = q.get('state'), g = gen, ver, r;
    res.setHeader('Connection', 'close');
    if (req.method !== 'GET' || u.pathname !== '/login' || req.headers.host !== '127.0.0.1:' + PUERTO) { res.writeHead(404); return res.end(); }
    if (!V || !st || !Object.prototype.hasOwnProperty.call(V.pedidos, st)) return H.pagina(res, 400, TX.t('Solicitud inválida'), TX.t('Volvé a intentar desde Dockit.'));
    ver = V.pedidos[st];
    delete V.pedidos[st];   // cada autorización vale una sola vez
    if (q.get('code') || !Object.keys(V.pedidos).length) cerrar();
    if (!q.get('code')) return H.pagina(res, 400, TX.t('Autorización cancelada'), TX.t('Podés cerrar esta pestaña.'));
    try { r = await pedirToken({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: VUELTA, code_verifier: ver }); }
    catch (e) { return H.pagina(res, 502, TX.t('Sin conexión con Spotify'), TX.t('La PC no pudo comunicarse con Spotify: {0}', e.message)); }
    if (g !== gen || !r.ok || !r.j.refresh_token) return H.pagina(res, 400, TX.t('Spotify rechazó el inicio de sesión'), TX.t('Volvé a intentar desde Dockit.'));
    olvidar();
    anotar(r.j, crypto.randomUUID());
    log('Made For You conectado.');
    H.pagina(res, 200, TX.t('Made For You conectado'), TX.t('Ya podés cerrar esta pestaña y usar Dockit en tu dispositivo.'));
    listas();
  }
  function olvidar() { gen++; A = null; L = null; pausa = proxima = 0; error = ''; enVuelo = renovando = null; CANC.clear(); borrar(ARCHIVO); borrar(GUARDADAS); }

  // ---------- Consultas ----------
  async function consultar(op, variables, hash) {
    var g = gen, i, r, j, t;
    if (Date.now() < pausa) throw falla('pausa');
    for (i = 0; i < 2; i++) {
      if (!activa()) throw falla('vencida');
      if (Date.now() >= A.expires_at) await renovar();
      t = A.access_token;
      r = await fetch(BASE + '/pathfinder/v2/query', {
        method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json', Accept: 'application/json', 'Accept-Language': TX.actual() === 'en' ? 'en' : 'es-AR,es;q=0.9' },
        body: JSON.stringify({ operationName: op, variables: variables, extensions: { persistedQuery: { version: 1, sha256Hash: hash } } }), signal: AbortSignal.timeout(12000), redirect: 'error'
      });
      if (g !== gen) throw falla('cancelado');
      if (r.status === 401 && i === 0) { if (A.access_token === t) A.expires_at = 0; continue; }
      if (r.status === 429) { pausa = Date.now() + Math.min(parseInt(r.headers.get('retry-after'), 10) || 30, 3600) * 1000; throw falla('limite'); }
      if (r.status >= 500) throw falla('red');
      try { j = await r.json(); } catch (e) { j = null; }
      if (g !== gen) throw falla('cancelado');
      if (!r.ok || !j || (Array.isArray(j.errors) && j.errors.length)) throw falla('cambio');
      return j;
    }
    throw falla('cambio');
  }
  function motivo(c) {
    return c === 'vencida' ? TX.t('La autorización venció: volvé a conectarlo.') : c === 'limite' || c === 'pausa' ? TX.t('Spotify limitó las consultas. Dockit vuelve a probar solo.') :
      c === 'cambio' ? TX.t('Spotify no respondió como se esperaba: puede haber cambiado esta función.') : TX.t('No se pudo consultar a Spotify. Dockit vuelve a probar solo.');
  }
  async function seccion(uri) {
    var l = aPlaylists(await consultar('homeSection', { uri: uri, country: o.mercado() || '', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', sp_t: A.equipo, sectionItemsLimit: 20, sectionItemsOffset: 0 }, Q_SECCION));
    if (!l) throw falla('cambio');
    return l;
  }
  function servidas() { return { items: (A && L && L.items) || [] }; }
  // Lo guardado se devuelve enseguida; pasada media hora, además se actualiza por detrás. Solo se espera a Spotify si no hay
  // nada en este idioma. Si algo falla queda lo último guardado y se reintenta a los 5 minutos.
  async function listas() {
    var id = TX.actual();
    if (!activa() || Date.now() < Math.max(pausa, proxima)) return servidas();
    if (L && L.idioma === id && Date.now() - L.t < TTL && L.t <= Date.now()) return servidas();
    if (!enVuelo) {
      var g = gen, mio = enVuelo = (async function () {
        try {
          var r = await Promise.all([seccion(SECCIONES[0]), seccion(SECCIONES[1]).catch(function (e) { if (e.codigo === 'vencida' || e.codigo === 'cancelado') throw e; return []; })]), vistas = {};
          var l = r[0].concat(r[1]).filter(function (p) { if (vistas[p.id]) return false; vistas[p.id] = 1; return true; });
          if (!l.length) throw falla('cambio');
          if (g !== gen) throw falla('cancelado');
          L = { t: Date.now(), idioma: id, items: l }; error = '';
          escribir(GUARDADAS, L);
          return servidas();
        } catch (e) {
          if (g !== gen) return servidas();
          if (error !== (e.codigo || 'red')) log('Made For You no disponible:', e.codigo || e.message);
          error = e.codigo || 'red';
          proxima = Date.now() + ESPERA;
          return servidas();
        } finally { if (enVuelo === mio) enVuelo = null; }
      })();
    }
    return L && L.idioma === id ? servidas() : enVuelo;
  }
  // Canciones de una de esas playlists (de otra, no: esto no es un proxy de la API privada).
  async function canciones(id) {
    var c = CANC.get(id), p = L && L.items.filter(function (x) { return x.id === id; })[0], r;
    if (!A || !p) return { status: 404, body: { error: 'not_found' } };
    if (c && Date.now() - c.t < TTL) return { status: 200, body: c.d };
    try {
      r = aCanciones(await consultar('fetchPlaylist', { uri: p.uri, offset: 0, limit: 100, enableWatchFeedEntrypoint: false }, Q_LISTA));
      if (!r) throw falla('cambio');
    } catch (e) { return c ? { status: 200, body: c.d } : { status: 502, body: { error: 'mfy' } }; }
    CANC.set(id, { t: Date.now(), d: r });
    if (CANC.size > MAX_CANCIONES) CANC.delete(CANC.keys().next().value);
    return { status: 200, body: r };
  }

  return {
    rutas: {
      'GET /api/mfy': async function (req, res) { H.json(res, 200, await listas()); },
      'GET /api/mfy/playlist': async function (req, res, u) { var r = await canciones(String(u.searchParams.get('id') || '')); H.json(res, r.status, r.body); },
      // Solo la PC: conectar, ver el estado y quitar.
      'GET /api/mfy/login': function (req, res) { autorizar(res); },
      'GET /api/mfy/estado': function (req, res) { H.json(res, 200, { conectado: activa(), vencida: !!(A && A.vencida), error: A && error ? motivo(error) : '' }); },
      'POST /api/mfy/logout': function (req, res) { quitar(); H.json(res, 200, { ok: true }); }
    },
    calentar: function () { if (activa()) listas(); },
    quitar: quitar
  };
  function quitar() { cerrar(); olvidar(); }
}

module.exports = { crear: crear, aPlaylists: aPlaylists, aCanciones: aCanciones, plano: plano };
