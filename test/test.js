'use strict';
// Pruebas del servidor contra un Spotify y un LRCLIB SIMULADOS (Dockit) (no usa internet ni tus credenciales).
var http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
var HEX = 'a'.repeat(32), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dockit-'));
// Antes de cargar cualquier módulo del servidor en este proceso: el mezclador lee esta variable al cargarse.
process.env.DOCKIT_MIXER_HELPER = path.join(__dirname, 'mocks', 'mock-mixer.js');
var testSrv = require('./test-server'), PORT = 0; // puerto propio del servidor de prueba (nunca el 3000)
// Once horas seguidas desde las 10, para el clima simulado.
var HORAS = { time: [], temperature_2m: [], weather_code: [], is_day: [] };
for (var hh = 10; hh <= 23; hh++) { HORAS.time.push('2026-01-01T' + hh + ':00'); HORAS.temperature_2m.push(11 + hh); HORAS.weather_code.push(2); HORAS.is_day.push(1); }
var tokenN = 0, valid = 'AT0', stats = { search: 0, token: 0, queue: 0, pl: 0, al: 0, player: 0, plq: '', verificador: '', clima: 0, climaQ: '' }, lastPlayBody = null, lastLib = null;

function mockSpotify() {
  return http.createServer(function (req, res) {
    var u = new URL(req.url, 'http://x'), p = u.pathname, body = '';
    req.on('data', function (c) { body += c; });
    req.on('end', function () {
      function send(s, o, h) { res.writeHead(s, Object.assign({ 'Content-Type': 'application/json' }, h || {})); res.end(s === 204 ? undefined : JSON.stringify(o)); }
      if (p === '/api/token') {
        stats.token++;
        // PKCE: sin clave secreta ni cabecera Authorization; el Client ID va en el cuerpo y el código pide su verificador.
        var f = new URLSearchParams(body);
        if (req.headers.authorization || f.get('client_id') !== HEX) return send(401, { error: 'invalid_client' });
        if (f.get('grant_type') === 'authorization_code') { stats.verificador = f.get('code_verifier') || ''; if (!/^[A-Za-z0-9_-]{43,128}$/.test(stats.verificador)) return send(400, { error: 'invalid_grant' }); }
        valid = 'AT' + (++tokenN);
        return send(200, { access_token: valid, refresh_token: 'RT', expires_in: 3600, scope: 'x' });
      }
      if (p === '/__expire') { valid = 'EXPIRED'; return send(200, {}); }
      if (p === '/__stats') return send(200, stats);
      if (req.headers.authorization !== 'Bearer ' + valid) return send(401, { error: { status: 401 } });
      if (p === '/v1/me') return send(200, { display_name: 'Tester' });
      if (p === '/v1/me/library/contains') return send(200, [true]);
      if (p === '/v1/me/library' && (req.method === 'PUT' || req.method === 'DELETE')) { lastLib = req.method + ' ' + u.search; return send(200, {}); }
      if (p === '/v1/me/top/artists' || p === '/v1/me/player/recently-played') return send(200, { items: [] });
      if (p === '/v1/me/playlists') { stats.pl++; stats.plq = u.search; return send(200, { items: [], next: null }); }
      if (p === '/v1/me/albums') { stats.al++; return send(200, { items: [], next: null }); }
      if (p === '/v1/me/player' && req.method === 'GET') { stats.player++; return send(200, { is_playing: true, item: { id: 'a', name: 'Song' } }); }
      if (false) return send(200, { is_playing: true, item: { id: 'a', name: 'Song' } });
      if (p === '/v1/me/player/pause') return send(204);
      if (p === '/v1/me/player/play') { lastPlayBody = body; return send(204); }
      if (p === '/v1/search') { stats.search++; return setTimeout(function () { send(200, { tracks: { items: [] } }); }, 150); }
      if (p === '/v1/me/player/queue' && req.method === 'POST') { stats.queue++; return send(429, { error: 'rate' }, { 'Retry-After': '2' }); }
      send(404, {});
    });
  }).listen(4000, '127.0.0.1');
}
function mockLrc() {
  return http.createServer(function (req, res) {
    var u = new URL(req.url, 'http://x'), t = u.searchParams.get('track_name');
    function send(s, o) { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); }
    if (u.pathname === '/api/get') {
      if (t === 'Song') return send(200, { plainLyrics: 'linea 1\nlinea 2\n', instrumental: false });
      if (t === 'Beat') return send(200, { instrumental: true });
      if (t === 'Sync') return send(200, { plainLyrics: 'uno\ndos\ntres', syncedLyrics: '[00:01.00] uno\n[00:03.50] dos\n[00:06.25][00:20.00] tres\n' });
      return send(404, {});
    }
    // Open-Meteo simulado (clima y buscador de ciudades) en el mismo puerto.
    if (u.pathname === '/v1/forecast') { stats.clima++; stats.climaQ = u.search; return send(200, { current: { time: '2026-01-01T10:00', temperature_2m: 21.4, weather_code: 2, is_day: 1 }, daily: { temperature_2m_max: [25, 26], temperature_2m_min: [15, 16], weather_code: [2, 0] }, hourly: HORAS }); }
    if (u.pathname === '/v1/search' && u.searchParams.get('name') === 'Caido') return send(500, {});
    if (u.pathname === '/v1/search' && u.searchParams.get('name') === 'Raro') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"results":[null,{"name":"Lejos","latitude":200,"longitude":0},{"name":7,"latitude":1,"longitude":1}]}'); }
    if (u.pathname === '/v1/search' && u.searchParams.get('name') === 'Nulo') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('null'); }
    if (u.pathname === '/v1/search') return send(200, u.searchParams.get('name') === 'Nada' ? {} : { results: [{ name: 'Córdoba', admin1: 'Córdoba', country: 'Argentina', latitude: -31.4135, longitude: -64.18105 }, { name: 'Sin coordenadas' }] });
    if (u.pathname === '/api/search') return send(200, t === 'Rare' ? [{ trackName: 'Rare', duration: 100, plainLyrics: 'otra' }, { trackName: 'Rare', duration: 200, plainLyrics: 'rara' }] : []);
    send(404, {});
  }).listen(4001, '127.0.0.1');
}
function call(method, p, opt) {
  opt = opt || {};
  return new Promise(function (ok, no) {
    var h = Object.assign({}, opt.headers || {});
    if (opt.cors !== false && method !== 'GET') h['X-Dockit'] = '1';
    var r = http.request({ host: '127.0.0.1', port: testSrv.guard(PORT), method: method, path: p, headers: h }, function (res) {
      var b = ''; res.on('data', function (c) { b += c; }); res.on('end', function () { var j = null; try { j = JSON.parse(b); } catch (e) { /* no JSON */ } ok({ s: res.statusCode, b: b, j: j, h: res.headers }); });
    });
    r.on('error', no); if (opt.body) r.write(opt.body); r.end();
  });
}
var pass = 0, fail = 0;
function t(name, cond) { if (cond) { pass++; console.log('  OK   ' + name); } else { fail++; console.log('  FALLA ' + name); } }
function J(o) { return { body: JSON.stringify(o) }; }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
// El mezclador sin uso, con una copia propia del módulo que espera 600 ms en lugar de 10 minutos.
async function sinUso() {
  var cp = require('child_process'), ruta = require.resolve('../server/modules/audio/mixer'), antes = require.cache[ruta], spawn = cp.spawn, hijos = [], i, r, m;
  function vivo(h) { return h.exitCode === null && h.signalCode === null; }
  delete require.cache[ruta];
  process.env.DOCKIT_MIXER_IDLE = '600';
  cp.spawn = function () { var h = spawn.apply(cp, arguments); hijos.push(h); return h; };
  try {
    m = require('../server/modules/audio/mixer');
    for (i = 0; i < 6; i++) { r = await m.request('list'); await sleep(250); }
    t('mezclador en uso: no se cierra', r.ok && hijos.length === 1 && vivo(hijos[0]), hijos.length);
    await sleep(900); t('sin uso se cierra', !vivo(hijos[0]));
    m.warm(); r = await m.request('list'); t('y al volver a usarlo se abre, sin error', r.ok && r.sessions.length === 4 && hijos.length === 2, hijos.length);
    await sleep(1100); m.warm(); await sleep(200); t('el precalentado no lo vuelve a abrir', hijos.length === 2 && !vivo(hijos[1]), hijos.length);
    for (i = 0; i < 3; i++) { r = await m.request('list'); await sleep(595 + i * 5); r = r.ok && (await m.request('list')).ok; if (!r) break; await sleep(900); }
    t('un pedido justo cuando se cierra no da error', r === true);
    m.request('volume', { key: 'hang', volume: 1 }).catch(function () { }); i = hijos.length; await sleep(900);
    t('con un pedido en curso, espera', vivo(hijos[i - 1]));
    hijos[i - 1].kill(); await sleep(100);
  } finally {
    cp.spawn = spawn; delete process.env.DOCKIT_MIXER_IDLE; delete require.cache[ruta]; if (antes) require.cache[ruta] = antes;
  }
}

(async function () {
  var sp = mockSpotify(), lr = mockLrc();
  var srv;
  try {
    // Medios simulados: una notificación que ya estaba antes de arrancar (no se tiene que avisar).
    fs.writeFileSync(path.join(tmp, 'medios.json'), JSON.stringify({ notif: [{ nid: 99, app: 'Vieja', aumid: 'Vieja.App', titulo: 'Ya estaba', texto: 'x', t: 1 }] }));
    srv = await testSrv.start({ DOCKIT_MOCK_MEDIOS: path.join(tmp, 'medios.json'), DOCKIT_WX_BASE: 'http://127.0.0.1:4001', DOCKIT_GEO_BASE: 'http://127.0.0.1:4001', SPOTIFY_API_BASE: 'http://127.0.0.1:4000/v1', SPOTIFY_ACCOUNTS_BASE: 'http://127.0.0.1:4000', LRCLIB_BASE: 'http://127.0.0.1:4001', DOCKIT_DATA_DIR: tmp, DOCKIT_MIXER_HELPER: path.join(__dirname, 'mocks', 'mock-mixer.js'), DOCKIT_MIXER_TIMEOUT: '1500' });
    PORT = srv.port;
  } catch (e) { console.log('  FALLA ' + e.message + ' (no se mandó ningún pedido)'); sp.close(); lr.close(); process.exit(1); }
  try {
    var r;
    console.log('Estáticos y seguridad');
    r = await call('GET', '/'); t('GET / sirve web/index.html', r.s === 200 && r.b.indexOf('<title>Dockit</title>') > 0);
    var junto = (await call('GET', '/todo.js')).b, sueltos = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8').split('<body>')[1].match(/src="[^"]+\.js"/g);
    t('el código y los estilos van juntos, en el mismo orden', r.b.match(/<script src/g).length === 2 && r.b.match(/rel="stylesheet"/g).length === 1 && sueltos.length > 30 && junto === sueltos.map(function (x) { return fs.readFileSync(path.join(__dirname, '..', 'web', x.slice(5, -1)), 'utf8'); }).join('\n;\n') && (await call('GET', '/styles/todo.css')).b.indexOf('--primary') > 0);
    r = await call('GET', '/', { headers: { 'Accept-Encoding': 'gzip' } }); t('estáticos de texto con gzip', r.s === 200 && r.h['content-encoding'] === 'gzip' && /-gz"$/.test(r.h.etag));
    r = await call('GET', '/no-existe.js'); t('archivo inexistente → 404', r.s === 404);
    r = await call('GET', '/api/no-existe'); t('ruta de API inexistente → 404 JSON', r.s === 404 && r.j && r.j.error === 'not_found');
    r = await call('GET', '/..%2fserver%2findex.js'); t('no permite salir de web/ (server/)', r.s === 404);
    r = await call('GET', '/..%2f.env.example'); t('no permite salir de web/ (.env)', r.s === 404);
    r = await call('GET', '/', { headers: { Host: 'evil.com' } }); t('rechaza Host ajeno (DNS rebinding)', r.s === 403);
    r = await call('GET', '/api/auth/status', { headers: { Origin: 'http://evil.com' } }); t('rechaza Origin ajeno', r.s === 403);
    r = await call('POST', '/api/auth/logout', { cors: false }); t('POST sin cabecera X-Dockit rechazado', r.s === 403);
    r = await call('GET', '/sw.js');
    t('/sw.js con versión por contenido y la lista de web/', r.s === 200 && /var VERSION = 'sk-[0-9a-f]{12}';/.test(r.b) && r.b.indexOf('"/index.html"') > 0 && r.b.indexOf('"/todo.js"') > 0 && r.b.indexOf('/api.js') < 0 && r.b.indexOf('"/sw.js"') < 0 && r.h['service-worker-allowed'] === '/');
    t('el marco del control remoto no va en la caché (el WebView no lo dejaría abrir el canal)', r.b.indexOf('/canal.html') < 0 && (await call('GET', '/canal.html')).s === 200);
    t('carpeta de datos (en Windows, %APPDATA%\\Dockit), puerto 3000 y nombre de producto.json', (function () {
      var e = {}, k; for (k in process.env) if (k.indexOf('DOCKIT_') !== 0) e[k] = process.env[k];
      e.APPDATA = e.XDG_DATA_HOME = path.join(tmp, 'appdata'); e.DOCKIT_SIN_ENV = '1'; var en = path.join(e.APPDATA, process.platform === 'linux' ? 'dockit' : 'Dockit');
      var o = JSON.parse(cp.execFileSync(process.execPath, ['-e', "var c = require('./server/entorno'); process.stdout.write(JSON.stringify([c.PUERTO, c.DATOS, c.APPS, c.PRODUCTO.nombre]))"], { cwd: path.join(__dirname, '..'), env: e }).toString());
      return o[0] === 3000 && o[1] === en && o[2] === path.join(en, 'apps') && o[3] === 'Dockit';
    })());
    console.log('Configuración (página de la PC)');
    r = await call('GET', '/api/auth/status'); t('sin Client ID: Spotify sin configurar', r.j && r.j.configured === false && r.j.connected === false);
    r = await call('GET', '/login'); t('sin Client ID no se puede iniciar sesión', r.s === 400 && /Client ID/.test(r.b));
    r = await call('GET', '/api/config'); t('configuración de fábrica: sin clima ni Spotify, mezclador y temperaturas activos', r.s === 200 && r.j.clima === null && r.j.spotify.clientId === '' && r.j.mezclador === true && r.j.temperaturas === true && r.j.fijos.join() === 'idioma' && r.j.spotify.redirect === 'http://127.0.0.1:' + PORT + '/callback');
    r = await call('POST', '/api/config', { body: JSON.stringify({ spotify: { clientId: HEX } }), cors: false }); t('cambiar la configuración sin X-Dockit → 403', r.s === 403);
    r = await call('POST', '/api/config', J({ spotify: { clientId: 'no-es-un-id' } })); t('Client ID inválido → 400 y no se guarda', r.s === 400 && r.j.error === 'bad_client_id' && !fs.existsSync(path.join(tmp, 'config.json')));
    r = await call('POST', '/api/config', J({ clima: { lat: 200, lon: 0 } })); t('coordenadas fuera de rango → 400', r.s === 400 && r.j.error === 'bad_location');
    r = await call('GET', '/api/interfaz'); var iu = r.j;
    t('personalización de fábrica', r.s === 200 && iu.tema === 'dockit' && iu.letra === 'normal' && iu.avisos === 'txt' && iu.lugares === null && iu.inicio.tablet === null && r.h['x-interfaz'] === iu.v);
    r = await call('POST', '/api/config', J({ interfaz: { tema: 'fucsia' } })); t('tema que no existe → 400 y no cambia nada', r.s === 400 && r.j.error === 'bad_interface' && r.h['x-interfaz'] === iu.v);
    r = await call('POST', '/api/config', J({ interfaz: { reloj: 'cuadrado' } })); t('reloj que no existe → 400 y queda el clásico', r.s === 400 && r.h['x-interfaz'] === iu.v && iu.reloj === 'clasico');
    r = await call('POST', '/api/config', J({ interfaz: { reloj: 'galleta' } })); t('cambia el reloj', r.s === 200 && r.j.interfaz.reloj === 'galleta' && r.h['x-interfaz'] !== iu.v);
    await call('POST', '/api/config', J({ interfaz: { reloj: 'clasico' } }));
    r = await call('POST', '/api/config', J({ interfaz: { reloj: 'gordo', relojSus: 'pildora' } })); t('el reloj de la suspensión es el de Inicio: no se elige aparte', r.s === 200 && r.j.interfaz.reloj === 'gordo' && !('relojSus' in r.j.interfaz));
    r = await call('POST', '/api/config', J({ interfaz: { relojClima: false, discordAbre: { tablet: false } } })); t('reloj sin clima y Discord que no se abre en la tablet: de fábrica, sí en los dos', iu.relojClima && iu.discordAbre.tablet && iu.discordAbre.celular && r.s === 200 && !r.j.interfaz.relojClima && JSON.stringify(r.j.interfaz.discordAbre) === '{"tablet":false,"celular":true}');
    r = await call('POST', '/api/config', J({ interfaz: { relojClima: 1 } })); t('algo que no es sí o no → 400', r.s === 400);
    await call('POST', '/api/config', J({ interfaz: { relojClima: true, discordAbre: { tablet: true } } }));
    await call('POST', '/api/config', J({ interfaz: { reloj: 'clasico' } }));
    r = await call('POST', '/api/config', J({ interfaz: { suspension: 0 } })); t('suspensión: 30 minutos de fábrica, y se puede poner en nunca', iu.suspension === 30 && r.s === 200 && r.j.interfaz.suspension === 0);
    r = await call('POST', '/api/config', J({ interfaz: { suspension: 7 } })); t('un tiempo de suspensión que no está en la lista → 400', r.s === 400);
    await call('POST', '/api/config', J({ interfaz: { suspension: 30 } }));
    r = await call('POST', '/api/config', J({ interfaz: { ocultar: { tablet: { lateral: true, musica: false } } } })); t('barras: a la vista de fábrica, y se ocultan en cada dispositivo por su lado', !iu.ocultar.tablet.lateral && !iu.ocultar.celular.musica && r.s === 200 && r.j.interfaz.ocultar.tablet.lateral === true && r.j.interfaz.ocultar.celular.lateral === false);
    r = await call('POST', '/api/config', J({ interfaz: { ocultar: { tablet: { lateral: 1 } } } })); t('barras que no son sí o no → 400', r.s === 400);
    await call('POST', '/api/config', J({ interfaz: { ocultar: { tablet: { lateral: false, musica: false } } } }));
    var L = require('../web/nucleo/lugares'), O = L.original();
    delete O.inv.lol; O.q[3] = { a: 0, m: [null, null] };
    r = await call('POST', '/api/config', J({ interfaz: { lugares: L.original() } })); t('lugares con LoL, que todavía no está → 400', r.s === 400);
    r = await call('POST', '/api/config', J({ interfaz: { lugares: { q: 1, inv: { constructor: [0, 0] } } } })); t('lugares de otra forma → 400', r.s === 400);
    r = await call('POST', '/api/config', J({ interfaz: { tema: 'menta', lugares: O } }));
    t('guarda solo lo que se manda y cambia la marca que ven los dispositivos', r.s === 200 && r.j.interfaz.tema === 'menta' && r.j.interfaz.letra === 'normal' && r.j.interfaz.lugares.q[3].m[0] === null && r.h['x-interfaz'] !== iu.v);
    r = await call('POST', '/api/config', J({ interfaz: { inicio: { tablet: [{ id: 'a:steam', f: 3, c: 7, z: 'u', de: 'más' }] } } })); t('la cuadrícula de Inicio se guarda con lo justo', r.s === 200 && JSON.stringify(r.j.interfaz.inicio) === '{"tablet":[{"id":"a:steam","f":3,"c":7,"z":"u"}],"celular":null}');
    r = await call('POST', '/api/config', J({ interfaz: { inicio: { celular: { grande: true, normal: [[{ id: 'pc', f: 0, c: 0, z: 'g', de: 'más' }], []], grandes: null, otro: 1 } } } })); t('la del celular, aparte: no toca la de la tablet', r.s === 200 && r.j.interfaz.inicio.tablet.length === 1 && JSON.stringify(r.j.interfaz.inicio.celular) === '{"grande":true,"normal":[[{"id":"pc","f":0,"c":0,"z":"u"}],[]],"grandes":null}');
    r = await Promise.all([{ grande: 1, normal: null, grandes: null }, { grande: false, normal: [[{ id: 'notas', f: 0, c: 0, z: 'a' }], []], grandes: null }, 'x', []].map(function (x) { return call('POST', '/api/config', J({ interfaz: { inicio: { celular: x } } })); })); t('la del celular mal armada → 400', r.every(function (x) { return x.s === 400; }));
    r = await call('POST', '/api/config', J({ interfaz: { inicio: { tablet: [{ id: 'pc', f: 4, c: 7, z: 'm' }] } } })); t('una que no entra → 400', r.s === 400);
    r = await call('POST', '/api/config', J({ interfaz: { inicio: {} } })); t('una vacía → 400', r.s === 400);
    await call('POST', '/api/config', J({ interfaz: { inicio: { tablet: null, celular: null } } }));
    r = await call('POST', '/api/config', J({ interfaz: { pomodoro: { foco: 200, corto: 5, rondas: 4 } } })); t('pomodoro fuera de rango → 400', r.s === 400);
    r = await call('POST', '/api/config', J({ interfaz: { pomodoro: { foco: 50, corto: 10, rondas: 2, otro: 1 } } })); t('tiempos del pomodoro', r.s === 200 && JSON.stringify(r.j.interfaz.pomodoro) === '{"foco":50,"corto":10,"rondas":2}');
    t('la pantalla completa del pomodoro, apagada de fábrica', iu.pomodoro.pleno === false);
    r = await call('POST', '/api/config', J({ interfaz: { pomodoro: { foco: 50, corto: 10, rondas: 2, pleno: true } } })); t('y se guarda', r.s === 200 && r.j.interfaz.pomodoro.pleno === true);
    r = await call('POST', '/api/config', J({ interfaz: { pomodoro: { foco: 50, corto: 10, rondas: 2, pleno: 'si' } } })); t('si no es sí o no → 400', r.s === 400);
    await call('POST', '/api/config', J({ interfaz: { pomodoro: iu.pomodoro } }));
    r = await call('POST', '/api/config', J({ interfaz: { celular: { p: [['dir1'], ['claude', 'spotify']], dir1: 'abcdefghijklmno'.split(''), dir2: [], otro: 1 } } })); t('Inicio del celular: páginas en su orden y hasta 15 accesos', r.s === 200 && JSON.stringify(r.j.interfaz.celular.p) === '[["dir1"],["claude","spotify"]]' && r.j.interfaz.celular.dir1.length === 15 && !('otro' in r.j.interfaz.celular));
    r = await Promise.all([{ p: [['pc'], []], dir1: [], dir2: [] }, { p: [['claude'], ['claude']], dir1: [], dir2: [] }, { p: [[], []], dir1: 'abcdefghijklmnop'.split(''), dir2: [] }, { p: [[], []], dir1: ['../x'], dir2: [] }, ['claude'], 'claude', null].map(function (x) { return call('POST', '/api/config', J({ interfaz: { celular: x } })); })); t('uno desconocido, repetido o de otra forma → 400', r.every(function (x) { return x.s === 400; }));
    r = await call('POST', '/api/config', J({ interfaz: { directos: { dir1: ['steam', 'discord'], dir2: [] }, lugares: O } })); t('accesos directos: los elegidos, en su orden, y la fila', r.s === 200 && r.j.interfaz.directos.dir1.join() === 'steam,discord' && r.j.interfaz.lugares.q[1].t === 1);
    r = await Promise.all([{ dir1: [] }, { dir1: ['a', 'a'], dir2: [] }, { dir1: ['../x'], dir2: [] }, { dir1: 'abcdefg'.split(''), dir2: [] }, null].map(function (x) { return call('POST', '/api/config', J({ interfaz: { directos: x } })); })); t('incompletos, repetidos, inválidos o más de 6 → 400', r.every(function (x) { return x.s === 400; }));
    await call('POST', '/api/config', J({ interfaz: { directos: iu.directos } }));
    r = await call('POST', '/api/config', J({ interfaz: { celular: iu.celular, tema: 'dockit', lugares: null } })); t('volver a lo de fábrica vuelve a la misma marca', r.h['x-interfaz'] === iu.v);
    // Lo que se guardó con los íconos sueltos y la lista vieja del celular pasa a lo de ahora.
    (function () {
      var d = fs.mkdtempSync(path.join(require('os').tmpdir(), 'dockit-antes-')), i;
      fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify({ interfaz: { reloj: 'gordo', celular: ['claude'], lugares: { q: [{ a: 0, m: ['acc1', 'pomodoro'] }, { a: 1, m: ['acc2', null] }, { a: 1, m: ['clima', null] }, { a: 1, m: ['pc', null] }], inv: {} } } }));
      i = JSON.parse(require('child_process').execFileSync(process.execPath, ['-e', 'var C=require(process.argv[1]);C.init(process.argv[2]);console.log(JSON.stringify(C.interfaz()))', path.join(__dirname, '..', 'server', 'config.js'), d], { encoding: 'utf8' }).trim().split('\n').pop());
      t('una configuración de antes conserva los lugares', i.lugares && i.lugares.q[0].m.join() === 'dir1,pomodoro' && i.lugares.q[1].m[0] === 'dir2' && i.lugares.q[1].t === 1 && JSON.stringify(i.celular.p) === '[["dir1","resumen"],["claude"]]');
      t('conserva el reloj, y Discord sin un lugar no se abre en ninguno', i.reloj === 'gordo' && i.relojClima === true && !i.discordAbre.tablet && !i.discordAbre.celular);
      fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify({ interfaz: { tema: 'menta', inicio: { tablet: [{ id: 'pc', f: 0, c: 0, z: 'm' }], celular: { grande: false, normal: [[{ id: { toString: 1 }, f: 0, c: 0, z: 'm' }], []], grandes: null } } } }));
      i = JSON.parse(require('child_process').execFileSync(process.execPath, ['-e', 'var C=require(process.argv[1]);C.init(process.argv[2]);console.log(JSON.stringify(C.interfaz()))', path.join(__dirname, '..', 'server', 'config.js'), d], { encoding: 'utf8' }).trim().split('\n').pop());
      t('una cuadrícula del celular dañada no borra la de la tablet ni lo demás', i.tema === 'menta' && i.inicio.tablet.length === 1 && i.inicio.celular === null && i.reloj === 'clasico' && i.discordAbre.tablet);
      // Discord era un widget fijo: sale, y su lugar es donde se abre.
      function leer(x) { fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify({ interfaz: x })); return JSON.parse(require('child_process').execFileSync(process.execPath, ['-e', 'var C=require(process.argv[1]);C.init(process.argv[2]);console.log(JSON.stringify(C.interfaz()))', path.join(__dirname, '..', 'server', 'config.js'), d], { encoding: 'utf8' }).trim().split('\n').pop()); }
      i = leer({ discordAbre: false, inicio: { tablet: [{ id: 'pc', f: 0, c: 0, z: 'm' }, { id: 'discord', f: 1, c: 3, z: 'a' }] } });
      t('Discord sale de la cuadrícula y se abre en el cuarto más cercano', i.inicio.tablet.length === 1 && i.inicio.tablet[0].id === 'pc' && JSON.stringify(i.discord) === '{"tablet":{"t":2,"l":[2,1],"pe":true,"so":true},"celular":{"t":2,"l":null}}' && i.discordAbre.tablet);
      i = leer({ lugares: { q: [{ a: 1, m: ['clima', null] }, { a: 1, m: ['discord', null] }, { a: 1, m: ['dir1', null] }, { a: 1, m: ['pc', null] }], inv: {} } });
      t('también si venía de los cuatro lugares', JSON.stringify(i.discord.tablet) === '{"t":2,"l":[2,0],"pe":true,"so":true}' && i.discordAbre.tablet);
      function leer2(x) { fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify({ interfaz: x })); return JSON.parse(require('child_process').execFileSync(process.execPath, ['-e', 'var C=require(process.argv[1]);C.init(process.argv[2]);console.log(JSON.stringify(C.get().interfaz))', path.join(__dirname, '..', 'server', 'config.js'), d], { encoding: 'utf8' }).trim().split('\n').pop()); }
      // Una de la 0.6.2 entera: lo que era para los dos se copia a cada uno, y no se pierde nada.
      var mt = { patio: 'fogon', cuero: 'suela', cumple: [5, 20], fechas: false, avisos: true }, ti = [{ id: 'reloj', f: 0, c: 0, z: 'a' }], ci = { grande: true, normal: [[{ id: 'pc', f: 0, c: 0, z: 'u' }], []], grandes: null };
      i = leer({ tema: 'rosa', reloj: 'gordo', relojSus: 'galleta', relojClima: false, discordAbre: false, discord: { tablet: { t: 1, l: [3, 1] }, celular: { t: 1, l: null } }, letra: 'grande', suspension: 5, ocultar: { lateral: true, musica: false }, mate: mt, inicio: { tablet: ti, celular: ci } });
      t('una de la 0.6.2 se abre sin perder nada', i.tema === 'rosa' && i.reloj === 'gordo' && !i.relojClima && i.letra === 'grande' && i.suspension === 5 && JSON.stringify([i.mate, i.inicio.tablet, i.inicio.celular]) === JSON.stringify([mt, ti, ci]) &&
        JSON.stringify([i.ocultar, i.discordAbre, i.discord]) === '[{"tablet":{"lateral":true,"musica":false},"celular":{"lateral":true,"musica":false}},{"tablet":false,"celular":false},{"tablet":{"t":1,"l":[3,1],"pe":true,"so":true},"celular":{"t":1,"l":null}}]', JSON.stringify(i));
      i = leer({ reloj: 'ninguno' }); t('sin reloj de antes de elegir el de la suspensión, el clásico', i.relojSus === 'clasico');
      i = leer2({ disenos: { tablet: { a: 9, l: [{ id: 7, n: 'Bueno', o: { lateral: true, musica: false }, g: false, p: [[{ id: 'pc', f: 0, c: 0, z: 'm' }]] }, { id: 9, n: 'Malo', p: 1 }] } } }).disenos.tablet;
      t('un diseño dañado no arrastra a los demás, y los tamaños viejos se ponen al día', i.a === 0 && i.l.length === 1 && i.l[0].n === 'Bueno' && i.l[0].p[0][0].z === 'u', JSON.stringify(i));
      i = leer({ reloj: 'ninguno', relojSus: 'galleta' }); t('sin reloj, la suspensión conserva el suyo', i.reloj === 'ninguno' && i.relojSus === 'galleta');
      fs.rmSync(d, { recursive: true, force: true });
    })();
    r = await call('POST', '/api/config', J({ interfaz: { discord: { tablet: { t: 1, l: [3, 1] } } } })); t('Discord: tamaño y lugar, cada dispositivo por su lado', r.s === 200 && JSON.stringify(r.j.interfaz.discord) === '{"tablet":{"t":1,"l":[3,1],"pe":true,"so":true},"celular":{"t":2,"l":null}}');
    r = await Promise.all([null, {}, { tablet: { t: 3, l: null } }, { tablet: { t: 1 } }, { celular: { t: 1, l: [4, 0] } }, { celular: { t: 1, l: [0, 2] } }, { celular: { t: 1, l: '00' } }].map(function (x) { return call('POST', '/api/config', J({ interfaz: { discord: x } })); })); t('Discord: lo que no cierra → 400', r.every(function (x) { return x.s === 400; }));
    r = await call('POST', '/api/config', J({ interfaz: { discord: { tablet: { t: 2, l: null, pe: false, so: true } } } })); t('Discord: qué muestra en la tablet', r.s === 200 && r.j.interfaz.discord.tablet.pe === false && r.j.interfaz.discord.tablet.so === true);
    r = await call('POST', '/api/config', J({ interfaz: { discord: { tablet: { t: 2, l: null, pe: false, so: false } } } })); t('sin personas ni sonidos → 400', r.s === 400);
    await call('POST', '/api/config', J({ interfaz: { discord: { tablet: { t: 2, l: null } } } }));
    // Diseños: los que guarda la persona. El dispositivo no los baja.
    var D1 = { id: 7, n: 'Noche', o: { lateral: true, musica: false }, g: false, p: [[{ id: 'reloj', f: 0, c: 0, z: 'a' }]] }, DC = { id: 8, n: 'Celu', o: { lateral: false, musica: false }, g: true, p: [[{ id: 'a:steam', f: 0, c: 0, z: 'u' }], []] };
    r = await call('POST', '/api/config', J({ interfaz: { disenos: { tablet: { a: 7, l: [D1] } } } })); t('diseños: se guardan', r.s === 200 && JSON.stringify(r.j.interfaz.disenos.tablet) === JSON.stringify({ a: 7, l: [D1] }) && !r.j.interfaz.disenos.celular.l.length, JSON.stringify(r.j));
    r = await call('POST', '/api/config', J({ interfaz: { disenos: { celular: { a: 0, l: [DC] } } } })); t('los del celular, aparte', r.s === 200 && r.j.interfaz.disenos.tablet.a === 7 && JSON.stringify(r.j.interfaz.disenos.celular) === JSON.stringify({ a: 0, l: [DC] }));
    var ic = await call('GET', '/api/interfaz'); t('no viajan al dispositivo ni cambian su marca', !('disenos' in ic.j) && ic.h['x-interfaz'] === iu.v, ic.h['x-interfaz'] + ' ' + iu.v);
    r = await Promise.all([null, { a: 1 }, { a: 0, l: 'x' }, { a: 0, l: [Object.assign({}, D1, { p: [[{ id: 'reloj', f: 9, c: 0, z: 'a' }]] })] }, { a: 0, l: [D1, D1] }, { a: 0, l: [Object.assign({}, D1, { n: '' })] }, { a: 0, l: Array.from({ length: 21 }, function (x, k) { return Object.assign({}, D1, { id: k + 1 }); }) }].map(function (x) { return call('POST', '/api/config', J({ interfaz: { disenos: { tablet: x } } })); })); t('diseños: uno elegido que no es un número → 400', (await call('POST', '/api/config', J({ interfaz: { disenos: { tablet: { a: 'constructor', l: [D1] } } } }))).s === 400); t('diseños: rotos, repetidos, sin nombre o más de 20 → 400', r.every(function (x) { return x.s === 400; }), r.map(function (x) { return x.s; }).join());
    await call('POST', '/api/config', J({ interfaz: { disenos: { tablet: { a: 0, l: [] }, celular: { a: 0, l: [] } } } }));
    t('los temas son los de temas.css', require('../server/config').TEMAS.slice().sort().join() === (fs.readFileSync(path.join(__dirname, '..', 'web', 'styles', 'temas.css'), 'utf8').match(/^\[data-tema="\w+"\]/gm) || []).map(function (x) { return x.slice(12, -2); }).sort().join());
    fs.unlinkSync(path.join(tmp, 'config.json')); await sleep(1100);
    r = await call('POST', '/api/config', J({ mezclador: 'no' })); t('valor que no es sí/no → 400', r.s === 400);
    r = await call('POST', '/api/config', J({ spotify: { clientId: ' ' + HEX.toUpperCase() + ' ', mercado: 'ar' } }));
    t('guarda el Client ID y el país (normalizados) en config.json', r.s === 200 && r.j.spotify.clientId === HEX && r.j.spotify.mercado === 'AR' && JSON.parse(fs.readFileSync(path.join(tmp, 'config.json'), 'utf8')).spotify.clientId === HEX);
    r = await call('GET', '/api/config/ciudades?q=Cor'); t('buscador de ciudades: nombre, zona y coordenadas (descarta las incompletas)', r.s === 200 && r.j.resultados.length === 1 && r.j.resultados[0].zona === 'Córdoba, Argentina' && r.j.resultados[0].lat === -31.4135);
    r = await call('GET', '/api/config/ciudades?q=Nada'); t('buscador sin resultados: lista vacía', r.s === 200 && r.j.resultados.length === 0);
    r = await call('GET', '/api/config/ciudades?q=Caido'); t('buscador con Open-Meteo caído: 502 con motivo', r.s === 502 && /conexión/.test(r.j.reason));
    r = await call('GET', '/api/config/ciudades?q=Raro'); t('buscador: descarta resultados nulos, fuera de rango o sin nombre', r.s === 200 && r.j.resultados.length === 0);
    r = await call('GET', '/api/config/ciudades?q=Nulo'); t('buscador: una respuesta null no da 500', r.s === 200 && r.j.resultados.length === 0);
    r = await call('GET', '/api/config', { headers: { Origin: 'http://evil.com' } }); t('leer la configuración desde otro sitio → 403', r.s === 403);
    r = await call('GET', '/api/config/ciudades?q=C'); t('búsqueda de una letra: no consulta afuera', r.s === 200 && r.j.resultados.length === 0);
    var permisos = require('../server/modules/wifi/permisos');
    t('por WiFi no se puede leer ni cambiar la configuración', !!permisos.negar('GET', '/api/config', {}) && !!permisos.negar('POST', '/api/config', {}) && !!permisos.negar('GET', '/api/config/ciudades', {}));
    t('por WiFi no se puede iniciar sesión en Spotify', !!permisos.negar('GET', '/login', {}) && !!permisos.negar('GET', '/callback', {}));
    t('una variable de entorno deja el campo fijo y gana a lo guardado', (function () {
      var e = {}, k; for (k in process.env) if (k.indexOf('DOCKIT_') !== 0 && k.indexOf('SPOTIFY_') !== 0) e[k] = process.env[k];
      e.DOCKIT_MIXER = 'off'; e.DOCKIT_WX_LAT = '-31.4'; e.DOCKIT_WX_LON = '-64.18';
      var o = JSON.parse(cp.execFileSync(process.execPath, ['-e', "var c = require('./server/config'); c.init(process.argv[1]); c.set({ mezclador: true }); process.stdout.write(JSON.stringify(c.get()))", tmp], { cwd: path.join(__dirname, '..'), env: e }).toString());
      return o.mezclador === false && o.clima.lat === -31.4 && o.fijos.indexOf('mezclador') >= 0 && o.fijos.indexOf('clima') >= 0 && o.spotify.clientId === HEX;
    })());
    t('una variable vacía o inválida no fija nada (y se avisa la inválida)', (function () {
      var e = {}, k; for (k in process.env) if (k.indexOf('DOCKIT_') !== 0 && k.indexOf('SPOTIFY_') !== 0) e[k] = process.env[k];
      e.SPOTIFY_CLIENT_ID = ''; e.SPOTIFY_MARKET = 'argentina'; e.DOCKIT_WX_LAT = 'x'; e.DOCKIT_WX_LON = '1';
      var r2 = cp.spawnSync(process.execPath, ['-e', "var c = require('./server/config'); c.init(process.argv[1]); process.stdout.write(JSON.stringify(c.get()))", tmp], { cwd: path.join(__dirname, '..'), env: e });
      var o = JSON.parse(r2.stdout.toString()), err = r2.stderr.toString();
      return o.fijos.length === 0 && o.spotify.clientId === HEX && o.spotify.mercado === 'AR' && /SPOTIFY_MARKET/.test(err) && /DOCKIT_WX_LAT/.test(err) && !/SPOTIFY_CLIENT_ID/.test(err);
    })());
    var CFG = path.join(tmp, 'config.json'), cfg0 = fs.readFileSync(CFG, 'utf8');
    fs.writeFileSync(CFG, JSON.stringify({ clima: { lat: 10, lon: 20, ciudad: 'A mano' }, spotify: { clientId: HEX, mercado: 'AR' }, mezclador: 'no' }));
    await sleep(1100); r = await call('GET', '/api/config');
    t('config.json editado a mano: se relee y lo inválido se descarta', r.j.clima && r.j.clima.ciudad === 'A mano' && r.j.mezclador === true);
    r = await call('GET', '/api/pc/stats'); var cv = r.j.config;
    fs.writeFileSync(CFG, '{"clima": roto'); await sleep(1100); r = await call('GET', '/api/config');
    t('config.json roto: no rompe nada y sigue lo último bueno', r.s === 200 && r.j.clima && r.j.clima.ciudad === 'A mano');
    r = await call('POST', '/api/config', J({ clima: null }));
    t('al guardar sobre un archivo roto, el roto queda como config.json.roto', r.s === 200 && fs.readFileSync(CFG + '.roto', 'utf8') === '{"clima": roto' && JSON.parse(fs.readFileSync(CFG, 'utf8')).clima === null);
    r = await call('GET', '/api/pc/stats'); t('cada cambio de configuración sube la versión que ve la tablet', typeof cv === 'number' && r.j.config > cv);
    fs.writeFileSync(CFG, cfg0); await sleep(1100);
    console.log('Autenticación');
    r = await call('GET', '/api/auth/status'); t('estado inicial: configurado y desconectado', r.j && r.j.configured === true && r.j.connected === false);
    r = await call('GET', '/api/s/me/player'); t('sin sesión: 401 not_connected', r.s === 401 && r.j && r.j.dockit === 'not_connected');
    r = await call('GET', '/login'); var url = new URL(r.h.location), st = url.searchParams.get('state');
    t('login arma URL de Spotify con redirect, scopes y state', r.s === 302 && url.searchParams.get('redirect_uri') === 'http://127.0.0.1:' + PORT + '/callback' && /user-modify-playback-state/.test(url.searchParams.get('scope')) && st.length === 32 && !r.b.toLowerCase().includes('secret'));
    var reto = url.searchParams.get('code_challenge');
    t('login con PKCE: reto S256 y el Client ID de la configuración', url.searchParams.get('code_challenge_method') === 'S256' && /^[A-Za-z0-9_-]{43}$/.test(reto) && url.searchParams.get('client_id') === HEX);
    var sc = url.searchParams.get('scope');
    t('login pide los permisos de v2 (Me gusta, recientes, más escuchados)', /user-library-modify/.test(sc) && /user-read-recently-played/.test(sc) && /user-top-read/.test(sc));
    r = await call('GET', '/callback?code=abc&state=malo'); t('callback con state inválido rechazado', r.s === 400);
    r = await call('GET', '/login'); var st2 = new URL(r.h.location).searchParams.get('state');
    await call('POST', '/api/config', J({ spotify: { clientId: 'c'.repeat(32) } }));
    r = await call('GET', '/callback?code=abc&state=' + st2); t('si cambió el Client ID entre el login y el callback, se rechaza', r.s === 400 && /Client ID/.test(r.b));
    await call('POST', '/api/config', J({ spotify: { clientId: HEX } }));
    r = await call('GET', '/callback?code=abc&state=' + st); t('callback válido conecta Spotify', r.s === 200 && /conectado/i.test(r.b));
    t('el canje manda el verificador que corresponde al reto', crypto.createHash('sha256').update(stats.verificador).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') === reto);
    r = await call('GET', '/callback?code=abc&state=' + st); t('el state no se puede reutilizar', r.s === 400);
    r = await call('GET', '/api/auth/status'); t('estado: conectado como Tester', r.j.connected === true && r.j.user === 'Tester');
    t('el estado informa el país configurado', r.j.market === 'AR');
    t('detecta sesión con permisos viejos (pide reconectar)', r.j.needs_reauth === true && r.j.missing_scopes.indexOf('user-library-modify') >= 0);
    t('tokens guardados en la carpeta de datos', fs.existsSync(path.join(tmp, 'tokens.json')));
    t('el estado nunca expone tokens', !/AT\d|"RT"|access_token|refresh_token/.test(r.b));
    console.log('Proxy de Spotify');
    r = await call('GET', '/api/s/me/player'); t('GET /me/player reenvía con el token', r.s === 200 && r.j.item.name === 'Song');
    r = await call('PUT', '/api/s/me/player/pause'); t('PUT pause → 204', r.s === 204);
    r = await call('PUT', '/api/s/me/player/play?device_id=x', { body: '{"context_uri":"spotify:album:1"}' }); t('PUT play reenvía el cuerpo JSON', r.s === 204 && lastPlayBody === '{"context_uri":"spotify:album:1"}');
    r = await call('GET', '/api/s/me/top/albums'); t('ruta fuera de la lista permitida → 403', r.s === 403);
    r = await call('GET', '/api/s/me/top/artists?limit=5'); t('permitida: más escuchados', r.s === 200);
    r = await call('GET', '/api/s/me/player/recently-played?limit=5'); t('permitida: escuchado recientemente', r.s === 200);
    r = await call('GET', '/api/s/me/library/contains?uris=spotify:track:1'); t('permitida: consultar Me gusta', r.s === 200 && r.j[0] === true);
    r = await call('PUT', '/api/s/me/library?uris=spotify:track:1'); t('permitida: guardar en biblioteca (PUT /me/library)', r.s === 200 && lastLib === 'PUT ?uris=spotify:track:1');
    r = await call('DELETE', '/api/s/me/library?uris=spotify:track:1'); t('permitida: quitar de biblioteca (DELETE /me/library)', r.s === 200 && lastLib === 'DELETE ?uris=spotify:track:1');
    r = await call('PUT', '/api/s/me/following?type=artist'); t('seguir artistas sigue bloqueado', r.s === 403);
    r = await call('DELETE', '/api/s/me/player'); t('método no permitido → 403', r.s === 403);
    r = await call('GET', '/api/s/me/player/%2e%2e/%2e%2e/me/top/albums'); t('intento de path traversal → 403', r.s === 403);
    await Promise.all([call('GET', '/api/s/search?q=a'), call('GET', '/api/s/search?q=a'), call('GET', '/api/s/search?q=a')]);
    r = await call('GET', '/__nada'); var s2 = await new Promise(function (ok) { http.get('http://127.0.0.1:4000/__stats', function (x) { var b = ''; x.on('data', function (c) { b += c; }); x.on('end', function () { ok(JSON.parse(b)); }); }); });
    t('3 búsquedas idénticas simultáneas → 1 sola solicitud a Spotify', s2.search === 1);
    await new Promise(function (ok) { http.get('http://127.0.0.1:4000/__expire', function (x) { x.resume(); x.on('end', ok); }); });
    var before = stats.token; r = await call('GET', '/api/s/me/player');
    t('token vencido (401): renueva y reintenta', r.s === 200 && stats.token === before + 1);
    console.log('Tokens en disco (se releen si cambian)');
    var TKF = path.join(tmp, 'tokens.json'), tk0 = fs.readFileSync(TKF, 'utf8');
    // El archivo cambió por fuera: Dockit debe usar el del disco sin pedir uno nuevo.
    valid = 'AT_DISCO'; await sleep(20);
    fs.writeFileSync(TKF, JSON.stringify({ access_token: 'AT_DISCO', refresh_token: 'RT', expires_at: Date.now() + 3600000, scope: 'x' }));
    r = await call('GET', '/api/auth/status'); t('tokens.json sin Client ID: no se usa', r.j.connected === false);
    fs.writeFileSync(TKF, JSON.stringify({ access_token: 'AT_DISCO', refresh_token: 'RT', expires_at: Date.now() + 3600000, scope: 'x', cliente: HEX }));
    before = stats.token; r = await call('GET', '/api/s/me/player');
    t('relee tokens.json del disco antes de usarlo (sin renovar)', r.s === 200 && stats.token === before);
    fs.unlinkSync(TKF); r = await call('GET', '/api/auth/status');
    t('si se borra tokens.json, Dockit queda desconectado', r.j.connected === false);
    r = await call('GET', '/api/s/me/player'); t('sin tokens.json: 401 not_connected', r.s === 401 && r.j.dockit === 'not_connected');
    fs.writeFileSync(TKF, '{"access_token":'); r = await call('GET', '/api/auth/status');
    t('tokens.json a medio escribir: no rompe nada', r.s === 200);
    fs.writeFileSync(TKF, tk0.replace(/"access_token":"[^"]*"/, '"access_token":"AT_DISCO"'));
    r = await call('GET', '/api/auth/status'); t('al volver el archivo, la sesión vuelve sin iniciar sesión otra vez', r.j.connected === true && r.j.user === 'Tester');
    console.log('Caché del servidor (datos estables sí, datos dinámicos no)');
    r = await call('GET', '/api/s/me/playlists?limit=12'); var h1 = r.h['x-dockit-cache'];
    r = await call('GET', '/api/s/me/playlists?limit=12'); t('lista estable: la segunda lectura sale de la caché (1 sola consulta a Spotify)', stats.pl === 1 && h1 === 'miss' && r.h['x-dockit-cache'] === 'hit');
    r = await call('GET', '/api/s/me/playlists?limit=12&_f=1'); t('_f fuerza datos frescos y no se reenvía a Spotify', stats.pl === 2 && stats.plq === '?limit=12');
    r = await call('GET', '/api/s/me/playlists?limit=20'); t('otra consulta (distinto limit) no reutiliza la caché', stats.pl === 3);
    await call('GET', '/api/s/me/albums'); await call('GET', '/api/s/me/albums'); var al1 = stats.al;
    await call('PUT', '/api/s/me/library?uris=spotify:track:9'); await call('GET', '/api/s/me/albums');
    t('guardar en la biblioteca invalida la caché de álbumes', al1 === 1 && stats.al === 2);
    var pb = stats.player; await call('GET', '/api/s/me/player'); await call('GET', '/api/s/me/player'); t('el estado de reproducción nunca se cachea', stats.player === pb + 2);
    r = await call('GET', '/index.html'); var et = r.h.etag; t('archivos estáticos con ETag', !!et && r.s === 200);
    r = await call('GET', '/index.html', { headers: { 'If-None-Match': et } }); t('revalidación: 304 sin reenviar el archivo', r.s === 304 && r.b === '');
    r = await call('GET', '/api/weather'); t('clima sin ubicación: 503 weather_not_configured, sin consultar afuera', r.s === 503 && r.j.error === 'weather_not_configured' && stats.clima === 0);
    await call('POST', '/api/config', J({ clima: { lat: -31.4135, lon: -64.18105, ciudad: 'Córdoba' } }));
    r = await call('GET', '/api/weather'); t('con ubicación: clima de esas coordenadas, con la ciudad elegida', r.s === 200 && r.j.city === 'Córdoba' && r.j.temp === 21 && /latitude=-31.4135&longitude=-64.181/.test(stats.climaQ));
    r = await call('GET', '/api/weather'); t('clima en caché: no vuelve a consultar', stats.clima === 1);
    await call('POST', '/api/config', J({ clima: { lat: -31.4135, lon: -64.18105, ciudad: 'Cba' } }));
    r = await call('GET', '/api/weather'); t('cambiar solo el nombre no vuelve a consultar', r.j.city === 'Cba' && stats.clima === 1);
    await call('POST', '/api/config', J({ clima: { lat: 40.4168, lon: -3.7038, ciudad: 'Madrid' } }));
    r = await call('GET', '/api/weather'); t('otra ubicación: se consulta de nuevo, sin esperar la caché', r.j.city === 'Madrid' && stats.clima === 2 && /latitude=40.4168/.test(stats.climaQ));
    await call('POST', '/api/config', J({ clima: null }));
    r = await call('GET', '/api/weather'); t('sacar la ubicación vuelve a weather_not_configured', r.s === 503 && r.j.error === 'weather_not_configured');
    await call('POST', '/api/config', J({ temperaturas: false }));
    r = await call('GET', '/api/thermals'); t('temperaturas apagadas desde la PC: lo informa sin consultar sensores', /desactivadas en la PC/.test(r.b));
    await call('POST', '/api/config', J({ temperaturas: true }));
    console.log('Medios y notificaciones de Windows');
    var MED = path.join(tmp, 'medios.json'), med = function () { return JSON.parse(fs.readFileSync(MED, 'utf8')); };
    var ponerMed = function (o) { var x = med(); Object.assign(x, o); fs.writeFileSync(MED, JSON.stringify(x)); };
    var nombreApp = require('../server/modules/medios').nombreApp;
    t('nombre de la app a partir del AUMID', nombreApp('SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify') === 'Spotify' && nombreApp('Chrome') === 'Chrome' && nombreApp('vlc.exe') === 'Vlc' && nombreApp('Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic') === 'ZuneMusic');
    var esSpotify = require('../server/modules/medios').esSpotify;
    t('qué cuenta como Spotify', esSpotify('SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify') && esSpotify('Spotify.exe') && esSpotify('spotifast.exe') && !esSpotify('Chrome') && !esSpotify(null));
    r = await call('GET', '/api/medios'); t('sin nada sonando: hay false', r.s === 200 && r.j.supported === true && r.j.hay === false);
    ponerMed({ medio: { app: 'SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify', titulo: 'Tema', artista: 'Banda', album: 'Disco', sonando: true, pos: 1000, dur: 200000, tapa: true } });
    await sleep(450); r = await call('GET', '/api/medios');
    var tk = r.j.tapa;
    t('lo que suena: título, app, posición, controles y volumen general', r.j.hay === true && r.j.titulo === 'Tema' && r.j.app === 'Spotify' && r.j.spotify === true && r.j.sonando === true && r.j.dur === 200000 && r.j.puede.sig === true && r.j.volumen && r.j.volumen.v === 40 && /^[0-9a-f]{16}$/.test(tk));
    r = await call('GET', '/api/medios/tapa?k=' + tk); t('tapa de lo que suena', r.s === 200 && r.h['content-type'] === 'image/png');
    r = await call('GET', '/api/medios/tapa?k=0123456789abcdef'); t('tapa de otra canción → 404', r.s === 404);
    r = await call('GET', '/api/medios/tapa?k=../x'); t('clave de tapa inválida → 404', r.s === 404);
    r = await call('POST', '/api/medios/accion', J({ a: 'toggle' })); t('reproducir o pausar', r.s === 200 && r.j.hecho === true && med().ultimaAccion === 'toggle');
    r = await call('GET', '/api/medios'); t('después de un comando se lee de nuevo, sin caché', r.j.sonando === false);
    r = await call('POST', '/api/medios/accion', J({ a: 'seek', pos: 5000.4 })); t('ir a una posición', r.s === 200 && med().ultimaAccion === 'seek:5000');
    r = await call('POST', '/api/medios/accion', J({ a: 'seek' })); t('ir a una posición sin posición → 400', r.s === 400);
    r = await call('POST', '/api/medios/accion', J({ a: 'formatear' })); t('acción desconocida → 400', r.s === 400);
    r = await call('POST', '/api/medios/accion', { body: '{"a":"next"}', cors: false }); t('comando sin X-Dockit → 403', r.s === 403);
    ponerMed({ medio: null }); await sleep(450);
    r = await call('POST', '/api/medios/accion', J({ a: 'next' })); t('comando sin nada sonando → 409', r.s === 409);
    r = await call('GET', '/api/notificaciones?desde=0'); t('las notificaciones que ya estaban al arrancar no se avisan', r.s === 200 && r.j.supported === true && r.j.items.length === 0);
    ponerMed({ notif: med().notif.concat([{ nid: 7, app: 'Telegram', aumid: 'Telegram.TelegramDesktop', titulo: 'Nico', texto: 'Hola', t: Date.now() }]) });
    await sleep(1100); r = await call('GET', '/api/notificaciones?desde=0');
    var nt = r.j.items[0];
    t('notificación nueva: app, remitente, texto y número', r.j.items.length === 1 && nt.app === 'Telegram' && nt.titulo === 'Nico' && nt.texto === 'Hola' && nt.id === r.j.ultimo && /^[0-9a-f]{16}$/.test(nt.logo));
    t('las notificaciones traen la hora de la PC (el reloj de la tablet puede estar corrido)', typeof r.j.ahora === 'number' && Math.abs(r.j.ahora - Date.now()) < 5000);
    r = await call('GET', '/api/notificaciones?desde=' + nt.id); t('con desde = la última, no se repite', r.j.items.length === 0);
    await sleep(1100); r = await call('GET', '/api/notificaciones?desde=0'); t('la misma notificación no se cuenta dos veces', r.j.items.length === 1);
    var habia = med().notif;
    r = await call('GET', '/api/notificaciones/logo?a=' + nt.logo); t('la app es una marca: su dibujo y su color', r.s === 200 && r.h['content-type'] === 'image/svg+xml' && /^#[0-9a-f]{6}$/.test(nt.color) && !nt.silueta);
    async function llega(nid, app, aumid) { ponerMed({ notif: med().notif.concat([{ nid: nid, app: app, aumid: aumid, titulo: 'x', texto: '', t: Date.now() }]) }); await sleep(1100); var x = (await call('GET', '/api/notificaciones?desde=0')).j.items; return x[x.length - 1]; }
    var a1, a2, t0 = Date.now();
    a1 = await llega(8, 'Programa Raro', 'raro.exe'); t('separar el dibujo tarda: el aviso espera como mucho 1 s', a1.titulo === 'x' && Date.now() - t0 < 3500 && !a1.logo, JSON.stringify(a1));
    if (process.platform === 'win32') { await sleep(6000); a2 = await llega(9, 'Programa Raro', 'raro.exe'); t('la próxima ya lo tiene: no se separa, va la inicial sobre el color de su ícono', a2.id === a1.id + 1 && !a2.logo && /^#[0-9a-f]{6}$/.test(a2.color), JSON.stringify(a2)); }
    a1 = await llega(10, '', ''); t('sin nombre ni ícono: sale igual', a1.app === '' && a1.logo === '' && a1.color === '');
    ponerMed({ notif: habia });
    r = await call('GET', '/api/notificaciones/logo?a=ffffffffffffffff'); t('ícono de una app desconocida → 404', r.s === 404);
    t('por WiFi: lo que suena siempre; las notificaciones, con permiso', !permisos.negar('GET', '/api/medios', {}) && !permisos.negar('POST', '/api/medios/accion', {}) && !!permisos.negar('GET', '/api/notificaciones/logo', {}) && !permisos.negar('GET', '/api/notificaciones/logo', { notificaciones: true }));
    ponerMed({ acceso: 'Denied' }); await sleep(1100);
    r = await call('GET', '/api/notificaciones'); t('sin acceso del sistema: lo explica', r.s === 200 && r.j.supported === false && (process.platform === 'linux' ? /notificaciones/ : /Privacidad/).test(r.j.reason));
    ponerMed({ acceso: 'Allowed' });
    await call('POST', '/api/config', J({ notificaciones: false, medios: false }));
    r = await call('GET', '/api/notificaciones'); t('notificaciones apagadas desde la PC', r.j.supported === false && /desactivadas/.test(r.j.reason));
    r = await call('GET', '/api/medios'); t('controles multimedia apagados desde la PC', r.j.supported === false);
    r = await call('POST', '/api/medios/accion', J({ a: 'next' })); t('apagados: los comandos no llegan al ayudante', r.s === 409);
    await call('POST', '/api/config', J({ notificaciones: true, medios: true }));
    await sleep(1100); r = await call('GET', '/api/notificaciones?desde=0'); t('al volver a prenderlas, lo que ya estaba no se avisa de nuevo', r.j.supported === true && r.j.items.length === 0);
    var habia0 = med().notif || [], cuando = Date.now(), sigue = call('GET', '/api/notificaciones?espera=1&desde=' + r.j.ultimo); await sleep(700); ponerMed({ notif: habia0.concat({ nid: 'espera', app: 'Prueba', titulo: 'Llegó', texto: '', t: Date.now() }) });
    r = await sigue; t('con espera contesta cuando llega una', Date.now() - cuando > 600 && r.j.items.length === 1 && r.j.items[0].titulo === 'Llegó'); ponerMed({ notif: habia0 });
    console.log('Imágenes y letras');
    r = await call('GET', '/api/img?u=' + encodeURIComponent('https://evil.com/a.png')); t('proxy de imágenes rechaza hosts ajenos', r.s === 403);
    r = await call('GET', '/api/img?u=' + encodeURIComponent('http://i.scdn.co/a.png')); t('proxy de imágenes exige https', r.s === 403);
    r = await call('GET', '/api/lyrics?track=Song&artist=A&album=B&duration=200'); t('letra encontrada', r.s === 200 && r.j.text === 'linea 1\nlinea 2');
    r = await call('GET', '/api/lyrics?track=Beat&artist=A&duration=100'); t('tema instrumental', r.j.text.indexOf('instrumental') > 0);
    r = await call('GET', '/api/lyrics?track=Rare&artist=A&duration=201'); t('búsqueda alternativa respeta la duración', r.j.text === 'rara');
    r = await call('GET', '/api/lyrics?track=Nada&artist=A&duration=100'); t('sin letra: mensaje claro', r.s === 200 && r.j.text.indexOf('No se encontró') === 0);
    r = await call('GET', '/api/lyrics?artist=A'); t('sin título → 400', r.s === 400);
    r = await call('GET', '/api/lyrics?track=Sync&artist=A&duration=10'); t('letras sincronizadas: líneas con marcas de tiempo', r.j.found === true && r.j.synced && r.j.synced.length === 4 && r.j.synced[0][0] === 1000 && r.j.synced[2][1] === 'tres');
    r = await call('GET', '/api/lyrics?track=Song&artist=A&duration=200'); t('letras sin marcas → synced null', r.j.synced === null && r.j.found === true);
    console.log('Ajustes del servidor');
    r = await call('GET', '/api/settings'); t('ajustes iniciales vacíos', r.s === 200 && r.j.favorites.length === 0);
    r = await call('POST', '/api/settings', { body: JSON.stringify({ favorites: ['spotify', 'discord', 'spotify'] }) }); t('guarda favoritos (sin duplicados)', r.s === 200 && r.j.favorites.join() === 'spotify,discord');
    t('ajustes guardados en la carpeta de datos', fs.existsSync(path.join(tmp, 'settings.json')));
    r = await call('GET', '/api/settings'); t('los favoritos persisten', r.j.favorites.length === 2);
    fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ favorites: ['spotify', 'discord'], powerPrev: '381b4222-f694-41f0-9685-ff5bb260df2e' }));
    r = await call('GET', '/api/settings'); t('settings.json editado por fuera: se relee', r.j.powerPrev === '381b4222-f694-41f0-9685-ff5bb260df2e');
    r = await call('POST', '/api/settings', { body: JSON.stringify({ favorites: ['discord'] }) });
    t('guardar favoritas no pisa el plan de energía guardado', r.j.powerPrev === '381b4222-f694-41f0-9685-ff5bb260df2e' && r.j.favorites.join() === 'discord');
    r = await call('POST', '/api/settings', { body: JSON.stringify({ favorites: 'x' }) }); t('ajustes inválidos (no lista) → 400', r.s === 400);
    r = await call('POST', '/api/settings', { body: JSON.stringify({ favorites: ['a"b'] }) }); t('ajustes con comillas → 400', r.s === 400);
    r = await call('POST', '/api/settings', { body: JSON.stringify({ favorites: new Array(30).join('x,').split(',') }) }); t('demasiados favoritos → 400', r.s === 400);
    r = await call('POST', '/api/settings', { body: '{"favorites":[]}', cors: false }); t('ajustes sin X-Dockit → 403', r.s === 403);
    // El plan de energía de antes del Modo juego, que se sacó en la 0.6.0 (server/ajustes.js en el mismo proceso, carpeta aparte).
    var stg = require('../server/ajustes'), stDir = path.join(tmp, 'ajustes-juego');
    stg.init(stDir); stg.setPower('381b4222-f694-41f0-9685-ff5bb260df2e'); stg.set({ favorites: ['spotify'] }); stg.init(stDir);
    t('guardar favoritos preserva powerPrev, también al reiniciar', stg.get().powerPrev === '381b4222-f694-41f0-9685-ff5bb260df2e' && stg.get().favorites.join() === 'spotify');
    t('y se limpia', stg.setPower(null) === null && stg.get().powerPrev === null);
    console.log('Mezclador de volumen (ayudante simulado, sin Windows)');
    r = await call('GET', '/api/mixer'); t('lista: general + 4 sesiones con advertencias', r.s === 200 && r.j.supported === true && r.j.master.volume === 40 && r.j.sessions.length === 4 && r.j.warnings.length === 1 && r.j.id === undefined);
    t('lista: sesión sin nombre legible lleva nota', r.j.sessions[3].note && r.j.sessions[3].key === 'pid:99');
    r = await call('POST', '/api/mixer/volume', J({ key: 'spotify', volume: 25 })); t('cambiar volumen de una aplicación', r.s === 200);
    r = await call('GET', '/api/mixer'); t('el cambio se refleja en la lista', r.j.sessions[0].volume === 25);
    r = await call('POST', '/api/mixer/mute', J({ key: 'discord', mute: true })); r = await call('GET', '/api/mixer'); t('silenciar una aplicación', r.j.sessions[1].muted === true);
    r = await call('POST', '/api/mixer/volume', J({ key: 'master', volume: 55 })); r = await call('GET', '/api/mixer'); t('volumen general de Windows', r.j.master.volume === 55);
    r = await call('POST', '/api/mixer/volume', J({ key: 'spotify', volume: 101 })); t('volumen > 100 rechazado', r.s === 400);
    r = await call('POST', '/api/mixer/volume', J({ key: 'spotify', volume: -1 })); t('volumen negativo rechazado', r.s === 400);
    r = await call('POST', '/api/mixer/volume', J({ key: 'spotify', volume: '50' })); t('volumen no numérico rechazado', r.s === 400);
    r = await call('POST', '/api/mixer/volume', J({ key: 'a"; calc.exe', volume: 5 })); t('clave con comillas rechazada', r.s === 400);
    r = await call('POST', '/api/mixer/volume', J({ key: 'x'.repeat(81), volume: 5 })); t('clave demasiado larga rechazada', r.s === 400);
    r = await call('POST', '/api/mixer/volume', J({ volume: 5 })); t('falta la clave → 400', r.s === 400);
    r = await call('POST', '/api/mixer/mute', J({ key: 'spotify', mute: 'si' })); t('mute no booleano rechazado', r.s === 400);
    r = await call('POST', '/api/mixer/volume', { body: '{no es json' }); t('JSON inválido → 400', r.s === 400);
    r = await call('POST', '/api/mixer/volume', { body: JSON.stringify({ key: 'a', volume: 1, pad: 'x'.repeat(3000) }) }); t('cuerpo demasiado grande rechazado', r.s === 400);
    r = await call('POST', '/api/mixer/volume', { body: '{"key":"spotify","volume":5}', cors: false }); t('POST del mezclador sin X-Dockit → 403', r.s === 403);
    r = await call('POST', '/api/mixer/volume', J({ key: 'noexiste', volume: 5 })); t('aplicación sin sesión → 404', r.s === 404);
    console.log('Dispositivos de audio de Windows e íconos');
    r = await call('GET', '/api/mixer/devices'); t('lista de salidas con la actual marcada', r.s === 200 && r.j.supported === true && r.j.devices.length === 3 && r.j['default'] === '{0.0.0.00000000}.{aaaa-1}' && r.j.id === undefined);
    r = await call('POST', '/api/mixer/default', J({ id: '{0.0.0.00000000}.{bbbb-2}' })); t('cambiar la salida predeterminada', r.s === 200 && r.j['default'] === '{0.0.0.00000000}.{bbbb-2}');
    r = await call('GET', '/api/mixer/devices'); t('el cambio se confirma al volver a leer', r.j['default'] === '{0.0.0.00000000}.{bbbb-2}' && r.j.devices[1]['default'] === true);
    r = await call('POST', '/api/mixer/default', J({ id: '{0.0.0.00000000}.{cccc-3}' })); t('si Windows no confirma, se informa el error', r.s === 502 && /no confirm/.test(r.j.detail));
    r = await call('GET', '/api/mixer/devices'); t('tras el rechazo la salida real no cambió', r.j['default'] === '{0.0.0.00000000}.{bbbb-2}');
    r = await call('POST', '/api/mixer/default', J({ id: '{0.0.0.00000000}.{dead-beef-9}' })); t('id inexistente → 404', r.s === 404);
    r = await call('POST', '/api/mixer/default', J({ id: 'calc.exe & dir' })); t('id con formato inválido → 400', r.s === 400);
    r = await call('POST', '/api/mixer/default', { body: '{"id":"{0.0.0.00000000}.{aaaa-1}"}', cors: false }); t('cambiar salida sin X-Dockit → 403', r.s === 403);
    // Precalentado (server/modules/audio/mixer.js): abre el ayudante una vez, sin errores a la vista. Sin uso se cierra, y vuelve al usarlo.
    process.env.DOCKIT_MIXER_HELPER = path.join(__dirname, 'mocks', 'mock-mixer.js');
    var mx = require('../server/modules/audio/mixer'); mx.warm(); r = await mx.request('list'); t('precalentado: el ayudante queda listo', r.ok === true);
    r = await mx.request('volume', { key: 'boom', volume: 1 }).then(function () { return null; }, function (e) { return e.code; }); t('ayudante caído: falla controlada', r === 'helper_failed');
    await sleep(2100); r = await mx.request('list'); t('el próximo pedido lo vuelve a iniciar', r.ok === true);
    await sinUso();
    r = await call('POST', '/api/mixer/volume', J({ key: 'boom', volume: 5 })); t('si el ayudante se cae → 503 (sin tumbar el servidor)', r.s === 503);
    r = await call('GET', '/api/s/me/player'); t('Spotify sigue funcionando tras la caída del mezclador', r.s === 200);
    await sleep(2300); r = await call('GET', '/api/mixer'); t('el ayudante se reinicia solo', r.s === 200 && r.j.sessions.length === 4);
    var t0 = Date.now(), hang = call('POST', '/api/mixer/volume', J({ key: 'hang', volume: 5 })), sp1 = await call('GET', '/api/s/me/player'), dt = Date.now() - t0;
    t('mezclador colgado no bloquea a Spotify', sp1.s === 200 && dt < 800);
    r = await hang; t('mezclador colgado → 503 por tiempo de espera', r.s === 503 && r.j.error === 'timeout');
    await sleep(100); r = await call('GET', '/api/mixer'); t('el mezclador responde tras el cuelgue', r.s === 200 || r.s === 503);
    console.log('Límites y cierre de sesión');
    r = await call('POST', '/api/s/me/player/queue?uri=spotify:track:1'); t('429 de Spotify se reenvía con Retry-After', r.s === 429 && r.h['retry-after'] === '2');
    r = await call('GET', '/api/s/me/player'); t('durante la pausa no se consulta a Spotify', r.s === 429);
    await call('POST', '/api/config', J({ mezclador: false }));
    r = await call('GET', '/api/mixer'); t('mezclador apagado desde la PC', r.s === 200 && r.j.supported === false && /desactivado en la PC/.test(r.j.reason));
    await call('POST', '/api/config', J({ mezclador: true }));
    await sleep(700);   // pasa la caché de 600 ms de la lista: la respuesta tiene que venir del ayudante nuevo
    r = await call('GET', '/api/mixer'); t('al volver a prenderlo enseguida, el ayudante arranca de nuevo', r.s === 200 && r.j.supported === true && r.j.sessions.length === 4);
    await call('POST', '/api/config', J({ spotify: { clientId: 'b'.repeat(32) } }));
    r = await call('GET', '/api/auth/status'); t('con otro Client ID, la sesión anterior no vale', r.j.configured === true && r.j.connected === false);
    await call('POST', '/api/config', J({ spotify: { clientId: HEX } }));
    r = await call('GET', '/api/auth/status'); t('al volver al Client ID original, la sesión vuelve', r.j.connected === true);
    r = await call('POST', '/api/auth/logout'); r = await call('GET', '/api/auth/status');
    t('logout borra la sesión y los tokens', r.j.connected === false && !fs.existsSync(path.join(tmp, 'tokens.json')));
  } catch (e) { fail++; console.log('  FALLA excepción: ' + e.message); }
  srv.kill(); sp.close(); lr.close();
  console.log('\n' + pass + ' correctas, ' + fail + ' con fallas');
  process.exit(fail ? 1 : 0);
})();
