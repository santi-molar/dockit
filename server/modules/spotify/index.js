'use strict';
// Spotify: inicio de sesión (Authorization Code con PKCE), proxy de la Web API con lista blanca y caché,
// imágenes, abrir Spotify en la PC, letras (letras.js) y Made For You (mfy.js).
// tokens.json se vuelve a leer del disco antes de cada uso (si se borró o cambió a mano, vale el del disco).
var TX = require('../../idioma');
var fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process');
var H = require('../../http'), letrasLib = require('./letras'), mfyLib = require('./mfy');

var SCOPES = 'user-read-playback-state user-modify-playback-state user-read-currently-playing user-library-read user-library-modify user-follow-read playlist-read-private playlist-read-collaborative user-read-recently-played user-top-read';

// Proxy /api/s/*: solo estas rutas y métodos llegan a Spotify.
var REGLAS = [
  ['GET', /^\/me$/], ['GET', /^\/me\/player(\/devices|\/queue|\/currently-playing)?$/], ['GET', /^\/search$/],
  ['GET', /^\/me\/(playlists|albums|tracks|following)$/], ['GET', /^\/albums\/[A-Za-z0-9]+\/tracks$/],
  ['GET', /^\/playlists\/[A-Za-z0-9]+\/items$/], ['GET', /^\/artists\/[A-Za-z0-9]+\/albums$/],
  ['GET', /^\/me\/player\/recently-played$/], ['GET', /^\/me\/top\/(artists|tracks)$/], ['GET', /^\/me\/library\/contains$/],
  ['PUT', /^\/me\/library$/], ['DELETE', /^\/me\/library$/],
  ['PUT', /^\/me\/player$/], ['PUT', /^\/me\/player\/(play|pause|seek|repeat|shuffle|volume)$/],
  ['POST', /^\/me\/player\/(next|previous|queue)$/]
];
// Caché de respuestas GET estables (segundos por ruta). Estado, cola y dispositivos nunca se cachean.
var TTLS = [[/^\/me\/(playlists|albums|tracks|following|top\/(artists|tracks))$/, 300], [/^\/(albums|playlists)\/[^/]+\/(tracks|items)$/, 300], [/^\/artists\/[^/]+\/albums$/, 600], [/^\/me\/player\/recently-played$/, 45], [/^\/search$/, 120]];
var CACHE_MAX = 150, IMG_MAX = 40 * 1024 * 1024;

// Abre una app de Windows por su protocolo registrado. Sin parámetros del cliente.
function abrirProtocolo(proto) {
  if (process.platform !== 'win32') return { status: 503, body: { error: 'unsupported', reason: TX.t('Solo Windows') } };
  try {
    var ch = cp.spawn('cmd.exe', ['/c', 'start', '', proto], { windowsHide: true, detached: true, stdio: 'ignore' });
    ch.on('error', function () { /* protocolo no registrado */ });
    ch.unref();
    return { status: 200, body: { ok: true } };
  } catch (e) { return { status: 500, body: { error: 'launch_failed' } }; }
}

function crear(ctx) {
  var E = process.env, log = ctx.log, json = H.json;
  // Client ID de la app de Spotify del usuario: se carga en la página de la PC (config.spotify). Con PKCE no hace falta
  // la clave secreta. Los tokens guardan con qué Client ID se obtuvieron: si se cambia, la sesión vieja deja de valer.
  function ID() { return ctx.config.get().spotify.clientId; }
  function configurado() { return !!ID(); }
  function mercado() { return ctx.config.get().spotify.mercado || null; }
  var API = E.SPOTIFY_API_BASE || 'https://api.spotify.com/v1';
  var ACC = E.SPOTIFY_ACCOUNTS_BASE || 'https://accounts.spotify.com';
  var RU = 'http://' + ctx.cfg.HOST + ':' + ctx.cfg.PUERTO + '/callback';
  var TF = path.join(ctx.cfg.DATOS, 'tokens.json');

  // ---------- Tokens (en la carpeta de datos) ----------
  // T: tokens en memoria; firma: fecha y tamaño del archivo cuando se leyó. Se relee si el archivo cambió.
  var T = null, firma = '', USER;
  function firmaDisco() { try { var st = fs.statSync(TF); return st.mtimeMs + ':' + st.size; } catch (e) { return 'none'; } }
  var idLeido = '';
  function leerT() {
    var f = firmaDisco();
    if (f === firma && idLeido === ID()) return T;
    idLeido = ID();
    var antes = T ? T.refresh_token : null, nuevo = null;
    if (f !== 'none') {
      // Si no se puede leer (archivo bloqueado o a medio escribir) se reintenta en el próximo uso: la firma no se guarda.
      try { nuevo = JSON.parse(fs.readFileSync(TF, 'utf8')); } catch (e) { return T; }
    }
    if (nuevo && (!nuevo.refresh_token || nuevo.cliente !== ID())) nuevo = null;   // de otro Client ID (o sin saber de cuál)
    firma = f; T = nuevo;
    if ((T ? T.refresh_token : null) !== antes) { USER = undefined; CACHE.clear(); } // otra cuenta u otra sesión
    return T;
  }
  function guardarT() {
    var tmp = TF + '.' + process.pid + '.tmp';
    fs.mkdirSync(ctx.cfg.DATOS, { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(T), { mode: 0o600 });
    fs.renameSync(tmp, TF);
    firma = firmaDisco();
  }
  function borrarT() { T = null; USER = undefined; CACHE.clear(); try { fs.unlinkSync(TF); } catch (e) { /* ya no existe */ } firma = firmaDisco(); }

  async function tokenCall(p) {
    var r = await fetch(ACC + '/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(Object.assign({ client_id: ID() }, p)).toString(), signal: AbortSignal.timeout(10000), redirect: 'error'
    });
    var j = {}; try { j = await r.json(); } catch (e) { /* cuerpo vacío */ }
    return { ok: r.ok, status: r.status, j: j };
  }
  var RF = null;
  async function renovar0() {
    try {
      if (!leerT()) return false;
      var id0 = ID(), usado = T.refresh_token, r = await tokenCall({ client_id: id0, grant_type: 'refresh_token', refresh_token: usado });
      if (ID() !== id0) return false;   // se cambió el Client ID mientras tanto: la sesión de antes queda guardada, sin tocar
      if (r.ok) {
        // Si mientras tanto se cerró la sesión (tokens.json borrado), se respeta.
        if (!leerT()) return false;
        T.access_token = r.j.access_token; T.expires_at = Date.now() + (r.j.expires_in - 60) * 1000;
        T.refresh_token = r.j.refresh_token || T.refresh_token || usado;
        if (r.j.scope) T.scope = r.j.scope;
        guardarT(); return true;
      }
      if (r.status === 400 || r.status === 401) {
        // ¿Ya se renovó por otro lado (y Spotify rotó el refresh token)? Entonces vale lo del disco.
        if (leerT() && T.refresh_token !== usado) return true;
        log('Spotify rechazó el refresh token: hay que volver a iniciar sesión.'); borrarT();
      }
      return false;
    } catch (e) { log('No se pudo renovar el token:', e.message); return false; }
  }
  function renovar() { if (!RF) RF = renovar0().then(function (v) { RF = null; return v; }); return RF; }
  async function token() {
    if (!leerT()) return null;
    if (Date.now() >= T.expires_at) await renovar();
    return T ? T.access_token : null;
  }

  // ---------- Web API ----------
  var BLK = 0, INF = {}, CACHE = new Map();
  function ttlDe(p) { for (var i = 0; i < TTLS.length; i++) if (TTLS[i][0].test(p)) return TTLS[i][1]; return 0; }
  function soltarCache(prefijos) { CACHE.forEach(function (v, k) { for (var i = 0; i < prefijos.length; i++) if (k.indexOf(prefijos[i]) === 0) { CACHE.delete(k); return; } }); }
  async function sp(method, p, qs, body) {
    if (Date.now() < BLK) return { status: 429, text: '{"error":{"status":429,"message":"rate limited"}}', retry: Math.ceil((BLK - Date.now()) / 1000) };
    for (var i = 0; i < 2; i++) {
      var t = await token();
      if (!t) return { status: 401, text: '{"dockit":"not_connected"}' };
      var r = await fetch(API + p + qs, {
        method: method, headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' },
        body: body || undefined, signal: AbortSignal.timeout(12000), redirect: 'error'
      });
      if (r.status === 401 && i === 0) { if (T) T.expires_at = 0; await renovar(); continue; }
      var text = await r.text(), retry = parseInt(r.headers.get('retry-after'), 10) || 0;
      if (r.status === 429) { BLK = Date.now() + (retry || 5) * 1000; log('Spotify limitó las solicitudes: pausa de', retry || 5, 's'); }
      return { status: r.status, text: text, retry: retry };
    }
    return { status: 401, text: '{"dockit":"not_connected"}' };
  }
  function spGet(p, qs, fresco) {
    var k = p + qs, t = ttlDe(p), c;
    if (t && !fresco && (c = CACHE.get(k)) && Date.now() - c.t < t * 1000) { CACHE.delete(k); CACHE.set(k, c); return Promise.resolve({ status: 200, text: c.text, retry: 0, cache: 'hit' }); }
    if (!INF[k]) INF[k] = sp('GET', p, qs).then(function (r) {
      delete INF[k];
      if (t && r.status === 200) { CACHE.set(k, { t: Date.now(), text: r.text }); if (CACHE.size > CACHE_MAX) CACHE.delete(CACHE.keys().next().value); }
      r.cache = 'miss'; return r;
    }, function (e) { delete INF[k]; throw e; });
    return INF[k];
  }
  async function proxy(req, res, u) {
    var p = u.pathname.slice(6), m = req.method, ok = false, i;
    for (i = 0; i < REGLAS.length; i++) if (REGLAS[i][0] === m && REGLAS[i][1].test(p)) ok = true;
    if (!ok) return json(res, 403, { error: 'forbidden_path' });
    var fresco = u.searchParams.has('_f'); if (fresco) u.searchParams.delete('_f'); // _f = saltear la caché
    var body = null, r;
    if (m !== 'GET') { try { body = await H.leerCuerpo(req, 65536); } catch (e) { return json(res, 400, { error: 'too_big' }); } }
    try { r = m === 'GET' ? await spGet(p, u.search, fresco) : await sp(m, p, u.search, body); }
    catch (e) { return json(res, 502, { dockit: 'upstream_error' }); }
    if (m !== 'GET' && r.status >= 200 && r.status < 300 && p === '/me/library') soltarCache(['/me/tracks', '/me/albums']); // Me gusta invalida la biblioteca
    var h = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
    if (r.cache) h['X-Dockit-Cache'] = r.cache;
    if (r.retry) h['Retry-After'] = String(r.retry);
    res.writeHead(r.status, h);
    if (r.status === 204) res.end(); else res.end(r.text);
  }

  // ---------- Inicio de sesión ----------
  // PKCE (RFC 7636): cada inicio de sesión tiene su verificador, que solo conoce la PC y se manda al canjear el código.
  var STATES = {};
  function b64url(b) { return b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function authUrl() {
    var now = Date.now(), k, st = crypto.randomBytes(16).toString('hex'), ver = b64url(crypto.randomBytes(48));
    for (k in STATES) if (STATES[k].hasta < now) delete STATES[k];
    k = Object.keys(STATES); if (k.length >= 20) delete STATES[k[0]];   // tope: /login lo puede pedir cualquier navegación
    STATES[st] = { hasta: now + 600000, ver: ver, cliente: ID() };
    return ACC + '/authorize?' + new URLSearchParams({ response_type: 'code', client_id: ID(), scope: SCOPES, redirect_uri: RU, state: st, show_dialog: 'true',
      code_challenge_method: 'S256', code_challenge: b64url(crypto.createHash('sha256').update(ver).digest()) });
  }
  async function leerUsuario() {
    USER = null;
    try { var r = await sp('GET', '/me', ''), j = JSON.parse(r.text); USER = j.display_name || j.id || null; } catch (e) { /* nombre opcional */ }
  }
  async function callback(res, u) {
    var st = u.searchParams.get('state'), code = u.searchParams.get('code'), err = u.searchParams.get('error');
    var pedido = st && STATES[st];
    if (!pedido || pedido.hasta < Date.now()) return H.pagina(res, 400, TX.t('Solicitud inválida'), TX.t('El parámetro state no coincide o venció. Volvé a iniciar la conexión desde Dockit.'));
    delete STATES[st];
    if (pedido.cliente !== ID()) return H.pagina(res, 400, TX.t('Cambió el Client ID'), TX.t('Mientras iniciabas sesión se cambió la app de Spotify. Volvé a conectar desde Dockit.'));
    if (err) return H.pagina(res, 400, TX.t('Autorización cancelada'), TX.t('Spotify devolvió: {0}', err));
    if (!code) return H.pagina(res, 400, TX.t('Falta el código'), TX.t('Spotify no envió el código de autorización.'));
    var r;
    try { r = await tokenCall({ grant_type: 'authorization_code', code: code, redirect_uri: RU, code_verifier: pedido.ver }); }
    catch (e) { return H.pagina(res, 502, TX.t('Sin conexión con Spotify'), TX.t('La PC no pudo comunicarse con Spotify: {0}', e.message)); }
    if (!r.ok) return H.pagina(res, 400, TX.t('Spotify rechazó el inicio de sesión'), String(r.j.error_description || r.j.error || r.status));
    T = { access_token: r.j.access_token, refresh_token: r.j.refresh_token, expires_at: Date.now() + (r.j.expires_in - 60) * 1000, scope: r.j.scope, cliente: ID() };
    try { guardarT(); } catch (e) { return H.pagina(res, 500, TX.t('No se pudo guardar la sesión'), TX.t('Volvé a intentar desde Dockit: {0}', e.message)); }
    USER = undefined; CACHE.clear(); await leerUsuario();
    log('Spotify conectado' + (USER ? ' como ' + USER : '') + '.');
    H.pagina(res, 200, TX.t('Spotify conectado'), TX.t('Ya podés cerrar esta pestaña y usar Dockit en tu dispositivo.'));
  }
  async function estado(res) {
    leerT();
    if (T && USER === undefined) await leerUsuario();
    var have = T && T.scope ? T.scope.split(' ') : [], missing = T ? SCOPES.split(' ').filter(function (x) { return have.indexOf(x) < 0; }) : [];
    json(res, 200, { configured: configurado(), connected: !!T, user: T ? USER || null : null, scope: T ? T.scope || null : null, needs_reauth: !!T && missing.length > 0, missing_scopes: missing, market: mercado() });
  }

  // ---------- Imágenes (la tablet no tiene internet) ----------
  var IMG = new Map(), IMGB = 0;
  async function imagen(res, u) {
    var x; try { x = new URL(u.searchParams.get('u')); } catch (e) { return json(res, 400, { error: 'bad_url' }); }
    if (x.protocol !== 'https:' || !/(^|\.)(scdn\.co|spotifycdn\.com)$/.test(x.hostname)) return json(res, 403, { error: 'forbidden_host' });
    var c = IMG.get(x.href);
    if (c) { IMG.delete(x.href); IMG.set(x.href, c); }
    else {
      var r;
      try { r = await fetch(x.href, { signal: AbortSignal.timeout(10000), redirect: 'error' }); } catch (e) { return json(res, 502, { error: 'upstream_error' }); }
      var ct = r.headers.get('content-type') || '';
      if (!r.ok || ct.indexOf('image/') !== 0) return json(res, 502, { error: 'bad_image' });
      var b = Buffer.from(await r.arrayBuffer());
      if (b.length > 2097152) return json(res, 502, { error: 'too_big' });
      c = { ct: ct, b: b }; IMG.set(x.href, c); IMGB += b.length;
      while (IMGB > IMG_MAX) { var k = IMG.keys().next().value; IMGB -= IMG.get(k).b.length; IMG.delete(k); }
    }
    res.writeHead(200, { 'Content-Type': c.ct, 'Cache-Control': 'public, max-age=604800, immutable', 'Content-Length': c.b.length });
    res.end(c.b);
  }

  var letras = letrasLib.crear({ log: log });
  var mfy = mfyLib.crear({ datos: ctx.cfg.DATOS, log: log, cuentas: ACC, mercado: mercado });

  // Precalentado: primera página de playlists y Made For You (nunca durante una pausa por 429).
  function calentar() {
    if (!leerT() || Date.now() < BLK) return;
    setTimeout(function () { if (leerT() && Date.now() >= BLK) spGet('/me/playlists', '?limit=50').catch(function () { /* sin red */ }); }, 3000).unref();
    mfy.calentar();
  }

  function alIniciar() {
    leerT();
    // Sin abrir el navegador solo: se conecta a pedido, desde la página de la PC.
    if (!configurado()) log('Spotify sin configurar: cargá el Client ID en la página de la PC.');
    else log(T ? 'Sesión de Spotify guardada encontrada.' : 'Spotify no está conectado: conectalo desde la página de la PC.');
  }

  return {
    rutas: Object.assign({
      'GET /login': function (req, res) {
        if (!configurado()) return H.pagina(res, 400, TX.t('Falta configurar Spotify'), TX.t('Cargá el Client ID de tu app de Spotify en la página de la PC.'));
        res.writeHead(302, { Location: authUrl() }); res.end();
      },
      'GET /callback': function (req, res, u) { return callback(res, u); },
      'GET /api/auth/status': function (req, res) { return estado(res); },
      'POST /api/auth/logout': function (req, res) { borrarT(); mfy.quitar(); json(res, 200, { ok: true }); },
      'GET /api/img': function (req, res, u) { return imagen(res, u); },
      'GET /api/lyrics': function (req, res, u) { return letras.ruta(res, u); },
      'POST /api/spotify/launch': function (req, res) { var r = abrirProtocolo('spotify:'); json(res, r.status, r.body); }
    }, mfy.rutas),
    prefijos: [['/api/s/', proxy]],
    calentar: calentar,
    alIniciar: alIniciar,
    // Para otros módulos (Modo juego).
    servicio: {
      sp: sp, spGet: spGet,
      conectado: function () { return !!leerT(); },
      bloqueado: function () { return Date.now() < BLK; }
    }
  };
}

module.exports = { crear: crear, abrirProtocolo: abrirProtocolo, SCOPES: SCOPES };
