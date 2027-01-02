'use strict';
// Dockit — servidor local. Escucha en 127.0.0.1; por WiFi, solo si se activa (modules/wifi). Sin dependencias (Node 18+).
// Sirve el frontend (web/) y la API de cada integración (server/modules/<módulo>/index.js).
// Cada módulo exporta crear(ctx) y devuelve { rutas: { 'MÉTODO /ruta': fn(req, res, u) }, prefijos?, canales? (WebSocket: { ruta: fn(ws, req) }), calentar?, alIniciar?, cerrar? }.
var cfg = require('./entorno'); // primero: lee .env (solo desarrollo) antes de cargar los módulos
var http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
var H = require('./http'), ajustes = require('./ajustes'), config = require('./config'), app = require('./app'), ws = require('./ws');

var VERSION = require('../package.json').version;
var PERF = process.env.DOCKIT_PERF === '1';
// Todo en una línea: un mensaje de afuera (adb, un servicio) no puede empezar otra, que la app de la PC lee como suya (app.js).
function log() { console.log(new Date().toLocaleTimeString() + ' ' + [].slice.call(arguments).join(' ').replace(/[\r\n]+/g, ' ')); }

// ---------- Módulos ----------
ajustes.init(cfg.DATOS);
config.init(cfg.DATOS);
app.iniciar();
var ctx = { cfg: cfg, log: log, ajustes: ajustes, config: config, version: VERSION, recibir: function (s) { srv.emit('connection', s); }, novedades: require('./modules/instalacion/novedades').crear(cfg.DATOS, cfg.WEB, VERSION, log) };
var spotify = require('./modules/spotify').crear(ctx);
var sistema = require('./modules/sistema').crear(ctx);
var MODULOS = [spotify, sistema].concat(['audio', 'wifi', 'configuracion', 'medios', 'discord', 'claude', 'notas', 'fotos', 'bateria', 'control', 'instalacion'].map(function (n) { return require('./modules/' + n).crear(ctx); }));

var RUTAS = {}, PREFIJOS = [], CANALES = {};
MODULOS.forEach(function (m) {
  Object.keys(m.rutas || {}).forEach(function (k) {
    if (RUTAS[k]) throw new Error('Ruta duplicada: ' + k);
    RUTAS[k] = m.rutas[k];
  });
  (m.prefijos || []).forEach(function (p) { PREFIJOS.push(p); });
  Object.assign(CANALES, m.canales);
});

// ---------- Precalentado ----------
// A los 5 s de arrancar y cada 10 min: clima y playlists (y, la primera vez, el ayudante del mezclador),
// para que la primera apertura de la tablet salga de caché.
var CALENTAR_MS = 10 * 60 * 1000;
function calentar() {
  MODULOS.forEach(function (m) { if (m.calentar) { try { m.calentar(); } catch (e) { log('Precalentado:', e.message); } } });
}

// ---------- Estáticos (web/) con gzip y ETag ----------
var MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };
var GZEXT = { '.html': 1, '.js': 1, '.css': 1, '.json': 1, '.svg': 1 }, GZ = new Map(), GZMAX = 120;
function quiereGz(req) { return /\bgzip\b/i.test(req.headers['accept-encoding'] || ''); }
function gzBuf(key, f, cb) {
  var c = GZ.get(key);
  if (c) { GZ.delete(key); GZ.set(key, c); return cb(null, c); }
  fs.readFile(f, function (e, b) {
    if (e) return cb(e);
    zlib.gzip(b, function (e2, z) {
      if (e2) return cb(e2);
      GZ.set(key, z); if (GZ.size > GZMAX) GZ.delete(GZ.keys().next().value);
      cb(null, z);
    });
  });
}
var juntos = require('./juntos').crear(cfg.WEB);   // el código y los estilos del dispositivo, en pocos archivos
// ---------- Service worker ----------
// /sw.js se sirve con la lista de archivos de web/ y una versión que es el hash de su contenido: si cambia
// cualquier archivo, cambia sw.js y la tablet baja la versión nueva sola (recarga una vez, ver arranque.js).
// La firma (tamaño y fecha de cada archivo) evita releerlos todos en cada pedido.
var SW = { firma: null, cuerpo: null, etiqueta: '' }, SIN_SW = { '/sw.js': 1, '/canal.html': 1, '/reset.html': 1, '/pc.html': 1, '/pc.css': 1, '/pc.js': 1, '/pc-wifi.js': 1, '/pc-config.js': 1, '/pc-cuadricula.js': 1, '/pc-fotos.js': 1, '/pc-album.js': 1, '/pc-miniaturas.js': 1, '/pc-organizar.js': 1, '/pc-muestra.html': 1, '/pc-muestra.js': 1, '/pc-personalizacion.js': 1, '/pc-nav.js': 1, '/pc-usb.js': 1, '/pc-qr.js': 1, '/pc-reloj.js': 1, '/pc-notas.js': 1, '/pc-novedades.js': 1, '/novedades.json': 1, '/idiomas/pc-en.js': 1, '/idiomas/pc-linux.js': 1, '/assets/fuentes/OFL.txt': 1, '/assets/fuentes/OFL-Outfit.txt': 1, '/assets/fuentes/OFL-JetBrainsMono.txt': 1, '/assets/fuentes/outfit-latin.woff2': 1 };
function listarWeb(dir, base, a) {
  fs.readdirSync(dir).forEach(function (n) {
    var f = path.join(dir, n), st = fs.statSync(f), u = base + '/' + n;
    if (st.isDirectory()) listarWeb(f, u, a); else if (!SIN_SW[u]) a.push({ u: u, f: f, st: st });
  });
  return a;
}
function servirSw(req, res) {
  var src, lista, firma, h, hd, j;
  try {
    src = fs.readFileSync(path.join(cfg.WEB, 'sw.js'), 'utf8');
    lista = listarWeb(cfg.WEB, '', []).sort(function (a, b) { return a.u < b.u ? -1 : 1; });
    firma = src + lista.map(function (x) { return x.u + ':' + x.st.size + ':' + x.st.mtimeMs; }).join('|');
    if (firma !== SW.firma) {
      h = crypto.createHash('sha1').update(src);
      lista.forEach(function (x) { h.update(x.u + '\0'); h.update(fs.readFileSync(x.f)); });
      h = h.digest('hex').slice(0, 12);
      j = juntos.ver();
      src = src.replace(/var VERSION = '[^']*';/, "var VERSION = 'sk-" + h + "';")
        .replace(/var ARCHIVOS = \[\];/, 'var ARCHIVOS = ' + JSON.stringify(['/'].concat(Object.keys(j.archivos), lista.map(function (x) { return x.u; }).filter(function (u) { return !j.sueltos[u] && !j.archivos[u]; }))) + ';');
      SW = { firma: firma, cuerpo: Buffer.from(src), etiqueta: 'W/"sw-' + h + '"' };
    }
  } catch (e) { return H.json(res, 404, { error: 'not_found' }); }
  hd = { 'Content-Type': MIME['.js'], 'Cache-Control': 'no-cache', ETag: SW.etiqueta, 'Service-Worker-Allowed': '/' };
  if (req.headers['if-none-match'] === SW.etiqueta) { res.writeHead(304, hd); return res.end(); }
  hd['Content-Length'] = SW.cuerpo.length; res.writeHead(200, hd); res.end(SW.cuerpo);
}

function servirJunto(req, res, p, j) {
  var b = j.archivos[p], gz = quiereGz(req), tag = 'W/"j-' + crypto.createHash('sha1').update(b).digest('hex').slice(0, 16) + (gz ? '-gz' : '') + '"', c = p + '|' + tag;
  var h = { ETag: tag, 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding' };
  if (req.headers['if-none-match'] === tag) { res.writeHead(304, h); return res.end(); }
  h['Content-Type'] = MIME[path.extname(p)];
  function dar(z) { h['Content-Length'] = z.length; res.writeHead(200, h); res.end(z); }
  if (!gz) return dar(b);
  h['Content-Encoding'] = 'gzip';
  if (GZ.has(c)) return dar(GZ.get(c));
  zlib.gzip(b, function (e, z) { if (e) return H.json(res, 500, { error: 'interno' }); GZ.set(c, z); dar(z); });
}
function estatico(req, res, p) {
  if (p === '/sw.js') return servirSw(req, res);
  if (p === '/') p = '/index.html';
  if (p === '/pc') p = '/pc.html';
  var f = path.normalize(path.join(cfg.WEB, p)), j;
  try { j = p === '/index.html' || /\/(antes|todo)\.(js|css)$/.test(p) ? juntos.ver() : null; } catch (e) { return H.json(res, 404, { error: 'not_found' }); }   // falta un archivo: a medio actualizar
  if (j && j.archivos[p]) return servirJunto(req, res, p, j);
  if (f.indexOf(cfg.WEB + path.sep) !== 0) return H.json(res, 404, { error: 'not_found' });
  fs.stat(f, function (e, st) {
    if (e || !st.isFile()) return H.json(res, 404, { error: 'not_found' });
    var ext = path.extname(f).toLowerCase(), gz = !!GZEXT[ext] && quiereGz(req);
    var tag = 'W/"' + st.size + '-' + Math.round(st.mtimeMs) + (gz ? '-gz' : '') + '"';
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, { ETag: tag, 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding' }); return res.end(); }
    var h = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: tag, Vary: 'Accept-Encoding' };
    if (!gz) return fs.readFile(f, function (e2, b) {
      if (e2) return H.json(res, 404, { error: 'not_found' });
      h['Content-Length'] = b.length; res.writeHead(200, h); res.end(b);
    });
    h['Content-Encoding'] = 'gzip';
    gzBuf(f + '|' + tag, f, function (e2, z) {
      if (e2) return H.json(res, 404, { error: 'not_found' });
      h['Content-Length'] = z.length; res.writeHead(200, h); res.end(z);
    });
  });
}

// ---------- Seguridad y ruteo ----------
var HOSTS = ['127.0.0.1:' + cfg.PUERTO, 'localhost:' + cfg.PUERTO], ORIGENES = ['http://127.0.0.1:' + cfg.PUERTO, 'http://localhost:' + cfg.PUERTO];
async function atender(req, res) {
  var u = new URL(req.url, 'http://' + cfg.HOST + ':' + cfg.PUERTO), p = u.pathname, m = req.method;
  var wifi = req.socket.dockit, no = wifi && ctx.wifi.negar(req, p);   // celular por WiFi: controles y permisos propios
  if (no) return H.json(res, 403, { error: 'wifi', reason: no });
  if (!wifi && HOSTS.indexOf(req.headers.host) < 0) return H.json(res, 403, { error: 'forbidden_host' }); // contra DNS rebinding
  if (!wifi && req.headers.origin && ORIGENES.indexOf(req.headers.origin) < 0) return H.json(res, 403, { error: 'forbidden_origin' });
  // Todo lo que cambia algo exige la cabecera propia.
  if (m !== 'GET' && m !== 'HEAD' && req.headers['x-dockit'] !== '1') return H.json(res, 403, { error: 'missing_header' });
  if (!wifi && /Android/.test(req.headers['user-agent'] || '')) ctx.tabletVista = Date.now();   // la página de la PC muestra si la tablet está conectada
  // Tablet, celular o automático, según lo elegido en /pc para quien pide (web/nucleo/formato.js). Por cable, al cambiar de túnel se
  // cierran las conexiones de antes, que siguen entrando por el puerto viejo.
  if (req.headers['x-pomodoro'] === '1') ctx.pomodoroVisto = Date.now();   // la app no se actualiza sola mientras tanto (modules/sistema/adb.js)
  var f = p.indexOf('/api/') === 0 && (wifi ? ctx.wifi.formato(req) : ctx.cable.formato(req.socket));
  if (f) res.setHeader('X-Formato', f);
  if (!wifi && req.socket.vuelta !== ctx.cable.vuelta()) res.setHeader('Connection', 'close');
  var fn = RUTAS[m + ' ' + p], i;
  if (fn) return fn(req, res, u);
  for (i = 0; i < PREFIJOS.length; i++) if (p.indexOf(PREFIJOS[i][0]) === 0) return PREFIJOS[i][1](req, res, u);
  if (m !== 'GET' && m !== 'HEAD') return H.json(res, 405, { error: 'method_not_allowed' });
  if (p.indexOf('/api/') === 0) return H.json(res, 404, { error: 'not_found' });
  estatico(req, res, p);
}

// DOCKIT_PERF=1: una línea por petición con ruta, estado, ms y bytes enviados.
function medir(req, res, t0) {
  var bytes = 0, w = res.write, e = res.end;
  function contar(c) { if (c && typeof c !== 'function') bytes += typeof c === 'string' ? Buffer.byteLength(c) : c.length; }
  res.write = function (c) { contar(c); return w.apply(res, arguments); };
  res.end = function (c) { contar(c); return e.apply(res, arguments); };
  res.on('finish', function () {
    log('[perf] ' + req.method + ' ' + String(req.url).split('?')[0] + ' ' + res.statusCode + ' ' + (Number(process.hrtime.bigint() - t0) / 1e6).toFixed(1) + 'ms ' + bytes + 'B');
  });
}

ctx.atender = function (req, res) {
  if (PERF) medir(req, res, process.hrtime.bigint());
  Promise.resolve().then(function () { return atender(req, res); }).catch(function (e) {
    log('Error:', e.message);
    if (!res.headersSent) H.json(res, 500, { error: 'internal' }); else res.end();
  });
};
// WebSocket, con los mismos controles. El navegador no deja agregar la cabecera propia, pero siempre manda el origen: acá es obligatorio.
ctx.subir = function (req, s, cabeza) {
  var p = req.url.split('?')[0], wifi = s.dockit, w = null, bien = !!req.headers.origin && Object.prototype.hasOwnProperty.call(CANALES, p);
  s.on('error', function () { /* se cortó */ });
  if (bien) bien = wifi ? !ctx.wifi.negar(req, p) : HOSTS.indexOf(req.headers.host) >= 0 && ORIGENES.indexOf(req.headers.origin) >= 0;
  if (bien) w = ws.aceptar(req, s, cabeza);
  if (!w) log('Control remoto: conexión rechazada', wifi ? 'por WiFi' : 'por cable');
  if (!w) return s.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
  CANALES[p](w, req);
};
var srv = http.createServer(ctx.atender);
srv.on('upgrade', ctx.subir);
srv.on('connection', function (s) { s.vuelta = ctx.cable.vuelta(); });
srv.on('error', function (e) {
  if (e.code === 'EADDRINUSE') console.error('El puerto ' + cfg.PUERTO + ' ya está en uso. ¿Hay otro Dockit abierto?');
  else console.error(e.message);
  app.decir({ error: e.code === 'EADDRINUSE' ? 'puerto' : e.code === 'EACCES' ? 'reservado' : 'escucha', puerto: cfg.PUERTO });
  process.exit(1);
});
process.on('exit', function () { MODULOS.forEach(function (m) { if (m.cerrar) { try { m.cerrar(); } catch (e) { /* ya cerrado */ } } }); });
srv.listen(cfg.PUERTO, cfg.HOST, function () {
  // Las pruebas (test/test-server.js) pasan una marca aleatoria para confirmar que el que escucha es su hijo.
  var mk = /^[0-9a-f]{16}$/.test(process.env.DOCKIT_TEST_MARK || '') ? ' [prueba ' + process.env.DOCKIT_TEST_MARK + ']' : '';
  log('Dockit escuchando en http://' + cfg.HOST + ':' + cfg.PUERTO + mk);
  log('Configuración: http://' + cfg.HOST + ':' + cfg.PUERTO + '/pc');
  app.decir({ url: 'http://' + cfg.HOST + ':' + cfg.PUERTO + '/pc' });
  if (process.env.DOCKIT_WARM !== '0') { setTimeout(calentar, 5000).unref(); setInterval(calentar, CALENTAR_MS).unref(); }
  MODULOS.forEach(function (m) { if (m.alIniciar) m.alIniciar(); });
});
