'use strict';
// Pruebas de Dockit por WiFi (server/modules/wifi): certificado, vinculación con código, permisos y baja de celulares.
// Todo en 127.0.0.1 y en puertos libres: no abre nada a la red, ni toca el firewall, ni apaga la PC.
var fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), tls = require('tls'), dgram = require('dgram'), net = require('net'), crypto = require('crypto'), cp = require('child_process');
var testSrv = require('./test-server'), srp = require('../server/modules/wifi/srp');
var pass = 0, fail = 0, WP = 0, P = 0, APK = null, LLAVE = crypto.randomBytes(16).toString('hex');

function t(n, c) { if (c) { pass++; console.log('  OK   ' + n); } else { fail++; console.log('  FALLA ' + n); } }
function sleep(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'skwifi-')); }

// Pedido por cable (el puerto de siempre).
function pc(metodo, p, cuerpo) {
  testSrv.guard(P);
  return new Promise(function (ok) {
    var r = http.request({ host: '127.0.0.1', port: P, path: p, method: metodo, headers: { 'X-Dockit': '1' } }, function (x) { leer(x, ok); });
    r.on('error', function () { ok({ s: 0, d: null }); });
    r.end(cuerpo ? JSON.stringify(cuerpo) : undefined);
  });
}
function leer(x, ok) {
  var b = ''; x.setEncoding('utf8'); x.on('data', function (c) { b += c; });
  x.on('end', function () { var d = null; try { d = JSON.parse(b); } catch (e) { /* sin JSON */ } ok({ s: x.statusCode, d: d, b: b }); });
}
// Conexión como la de la APK. linea(): la próxima línea, o null si se cortó.
function conectar() {
  return new Promise(function (ok, no) {
    var s = tls.connect({ host: '127.0.0.1', port: WP, rejectUnauthorized: false }, function () {
      var buf = '', fin = false, espera = [];
      function ver() { var i; while (espera.length && ((i = buf.indexOf('\n')) >= 0 || fin)) { if (i >= 0) { espera.shift()(buf.slice(0, i)); buf = buf.slice(i + 1); } else espera.shift()(null); } }
      function dato(c) { buf += c.toString('latin1'); ver(); }
      s.on('data', dato);
      s.on('close', function () { fin = true; ver(); });
      ok({ s: s, huella: s.getPeerCertificate(true).fingerprint256.replace(/:/g, '').toLowerCase(), soltar: function () { s.removeListener('data', dato); },
        linea: function () { return new Promise(function (r) { espera.push(r); ver(); }); }, mandar: function (x) { s.write(x + '\n'); }, cerrada: function () { return fin; } });
    });
    s.on('error', no);
  });
}
async function vincular(codigo, nombre, huella) {
  var c = await conectar(), r, p, k;
  c.mandar('DOCKIT1 vincular');
  k = srp.cliente(codigo, huella || c.huella);
  c.mandar(JSON.stringify({ A: k.A, nombre: nombre }));
  r = JSON.parse(await c.linea() || '{"error":"corte"}');
  if (r.error) return r;
  p = k.responder(r.s, r.B);
  c.mandar(JSON.stringify({ M1: p.m1 }));
  r = JSON.parse(await c.linea() || '{"error":"corte"}');
  r.pcProbada = r.M2 === p.m2;
  r.huella = c.huella;
  return r;
}
// El canal del control remoto (WebSocket) por WiFi: { s: estado, c: la conexión }.
async function canal(token, llave) {
  var c = await conectar(), l;
  c.mandar('DOCKIT1 ' + token + ' ' + LLAVE);
  if ((await c.linea()) !== 'OK') return { s: -1, c: c };
  c.mandar(['GET /api/control HTTP/1.1', 'Host: 127.0.0.1:3001', 'Origin: http://127.0.0.1:3001', 'Cookie: sk_llave=' + (llave || LLAVE), 'Upgrade: websocket', 'Connection: Upgrade', 'Sec-WebSocket-Version: 13', 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==', '', ''].join('\r\n').replace(/\n$/, ''));
  l = await c.linea();
  return { s: l ? +l.split(' ')[1] : 0, c: c };
}
// Pedido por WiFi con un token; h pisa las cabeceras.
async function wifi(token, metodo, p, cuerpo, h) {
  var c = await conectar(), l, txt = cuerpo ? JSON.stringify(cuerpo) : '', cab = Object.assign({ Host: '127.0.0.1:3001', Cookie: 'otra=1; sk_llave=' + LLAVE, 'X-Dockit': '1', Connection: 'close', 'Content-Length': String(Buffer.byteLength(txt)) }, h || {});
  c.mandar('DOCKIT1 ' + token + ' ' + LLAVE);
  l = await c.linea();
  if (l !== 'OK') return { s: -1, l: l };
  c.soltar();
  return new Promise(function (ok) {
    var b = '';
    c.s.on('data', function (x) { b += x; });
    c.s.on('close', function () { var m = /^HTTP\/1\.1 (\d+)/.exec(b), d = null; try { d = JSON.parse(b.slice(b.indexOf('\r\n\r\n') + 4)); } catch (e) { /* troceado o no JSON */ } ok({ s: m ? +m[1] : 0, d: d, b: b }); });
    c.s.write(metodo + ' ' + p + ' HTTP/1.1\r\n' + Object.keys(cab).filter(function (k) { return cab[k] !== null; }).map(function (k) { return k + ': ' + cab[k] + '\r\n'; }).join('') + '\r\n' + txt);
  });
}
// Pedido sin cifrar al puerto del WiFi: la descarga de la app.
function plano(p, ua, metodo) {
  return new Promise(function (ok) {
    var r = http.request({ host: '127.0.0.1', port: WP, path: p, method: metodo || 'GET', agent: false, headers: { 'User-Agent': ua || 'Mozilla/5.0 (Linux; Android 9; X) Chrome/90', 'X-Dockit': '1' } }, function (x) {
      var b = []; x.on('data', function (c) { b.push(c); }); x.on('end', function () { b = Buffer.concat(b); ok({ s: x.statusCode, h: x.headers, b: b, t: b.toString('utf8') }); });
    });
    r.on('error', function () { ok({ s: 0, t: '' }); });
    r.end();
  });
}
// Lee un QR versión 3-M como lo haría un lector: formato, máscara, corrección y texto.
function leerQr(m) {
  var F = ['101010000010010', '101000100100101', '101111001111100', '101101101001011', '100010111111001', '100000011001110', '100111110010111', '100101010100000'], N = 29, a = '', b = '', i, j, k, x, y, mas, bits = '', d, s, v;
  var M = [function (i, j) { return (i + j) % 2; }, function (i) { return i % 2; }, function (i, j) { return j % 3; }, function (i, j) { return (i + j) % 3; }, function (i, j) { return ((i >> 1) + Math.floor(j / 3)) % 2; }, function (i, j) { return i * j % 2 + i * j % 3; }, function (i, j) { return (i * j % 2 + i * j % 3) % 2; }, function (i, j) { return (i * j % 3 + (i + j) % 2) % 2; }];
  [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]].forEach(function (p) { a += m[p[0]][p[1]]; });
  for (i = 0; i < 7; i++) b += m[N - 1 - i][8];
  for (i = 0; i < 8; i++) b += m[8][N - 8 + i];
  mas = F.indexOf(a);
  if (mas < 0 || a !== b || !m[21][8]) return 'formato';
  function fijo(y, x) { return x === 6 || y === 6 || (x < 9 && y < 9) || (x > 20 && y < 9) || (x < 9 && y > 20) || (x > 19 && x < 25 && y > 19 && y < 25); }
  for (k = N - 1, j = 0; k > 0; k -= 2, j++) { if (k === 6) k--; for (i = 0; i < N; i++) for (x = k; x > k - 2; x--) { y = j % 2 ? i : N - 1 - i; if (!fijo(y, x)) bits += m[y][x] ^ (M[mas](y, x) === 0 ? 1 : 0); } }
  d = bits.match(/.{8}/g).slice(0, 70).map(function (z) { return parseInt(z, 2); });
  function por2(z) { z <<= 1; return z > 255 ? z ^ 0x11D : z; }
  function por(p, q) { var r = 0; while (q) { if (q & 1) r ^= p; p = por2(p); q >>= 1; } return r; }
  for (i = 0, v = 1; i < 26; i++, v = por2(v)) { s = 0; d.forEach(function (z) { s = por(s, v) ^ z; }); if (s) return 'corrección'; }
  k = parseInt(bits.slice(4, 12), 2);
  return bits.slice(0, 4) !== '0100' ? 'modo' : bits.slice(12, 12 + k * 8).match(/.{8}/g).map(function (z) { return String.fromCharCode(parseInt(z, 2)); }).join('');
}
function preguntar(txt) {
  return new Promise(function (ok) {
    var u = dgram.createSocket('udp4'), to = setTimeout(function () { u.close(); ok(null); }, 600);
    u.on('message', function (m) { clearTimeout(to); u.close(); ok(JSON.parse(m)); });
    u.send(txt, WP, '127.0.0.1');
  });
}

async function main() {
  var dir = tmpDir(), env, srv, r, c, cod, tok, id, tok2, i, l, f;
  WP = await testSrv.freePort();
  f = path.join(dir, 'apk'); fs.mkdirSync(f); APK = crypto.randomBytes(70000);
  fs.writeFileSync(path.join(f, 'dockit-launcher.apk'), APK); fs.writeFileSync(path.join(f, 'dockit-launcher.json'), '{"version":"9.1","codigo":91}');
  env = { DOCKIT_APK_DIR: f, DOCKIT_DATA_DIR: dir, DOCKIT_WIFI_PORT: String(WP), DOCKIT_WIFI_HOST: '127.0.0.1' };
  srv = await testSrv.start(env); P = srv.port;
  try {
    console.log('Apagado de fábrica');
    r = await pc('GET', '/api/wifi');
    t('viene apagado y sin celulares', r.s === 200 && r.d.activo === false && r.d.dispositivos.length === 0);
    t('no escucha', await conectar().then(function () { return false; }, function () { return true; }));
    t('no se puede pedir un código', (await pc('POST', '/api/wifi/codigo')).s === 409);

    console.log('Vinculación');
    r = await pc('POST', '/api/wifi', { activo: true });
    t('se activa', r.s === 200 && r.d.activo === true && !r.d.error);
    await sleep(150);
    r = await preguntar('DOCKIT1?');
    c = await conectar(); c.s.destroy();
    t('la PC contesta la búsqueda con su puerto y la huella de su certificado', r && r.puerto === WP && r.huella === c.huella);
    t('no contesta otra cosa', await preguntar('hola') === null);
    t('sin código generado no se vincula', (await vincular('123456', 'x')).error === 'sin_codigo');
    cod = (await pc('POST', '/api/wifi/codigo')).d.codigo;
    t('código de 6 números con 2 minutos', /^\d{6}$/.test(cod.codigo) && cod.resta > 110 && cod.resta <= 120);
    t('código equivocado: rechazado', (await vincular(cod.codigo === '000000' ? '000001' : '000000', 'x')).error === 'codigo_mal');
    t('certificado distinto (alguien en el medio): rechazado aunque el código esté bien', (await vincular(cod.codigo, 'x', 'ab'.repeat(32))).error === 'codigo_mal');
    r = await vincular(cod.codigo, 'Celular <b>Rojo</b>');
    tok = r.token;
    t('código correcto: devuelve la clave y la PC prueba que conoce el código', /^[0-9a-f]{64}$/.test(tok) && r.pcProbada);
    t('el código sirve una sola vez', (await vincular(cod.codigo, 'y')).error === 'sin_codigo');
    r = (await pc('GET', '/api/wifi')).d; id = r.dispositivos[0].id;
    t('aparece en la lista, sin permisos delicados y con el nombre limpio', r.vinculado && r.vinculadoId === id && !r.dispositivos[0].control && r.dispositivos.length === 1 && !r.dispositivos[0].notificaciones && !r.dispositivos[0].energia && !/[<>]/.test(r.dispositivos[0].nombre));
    f = fs.readFileSync(path.join(dir, 'wifi.json'), 'utf8');
    t('en el disco queda solo el hash de la clave', f.indexOf(tok) < 0 && f.indexOf(crypto.createHash('sha256').update(tok).digest('hex')) > 0);
    cod = (await pc('POST', '/api/wifi/codigo')).d.codigo.codigo;
    l = cod === '111111' ? '222222' : '111111';
    for (i = 0; i < 5; i++) r = await vincular(l, 'x');
    t('a los 5 códigos mal escritos no sirve ni el correcto', r.error === 'sin_codigo' && (await vincular(cod, 'x')).error === 'sin_codigo' && (await pc('GET', '/api/wifi')).d.agotado === true);
    cod = (await pc('POST', '/api/wifi/codigo')).d.codigo.codigo;
    for (i = 0; i < 5; i++) { c = await conectar(); c.mandar('DOCKIT1 vincular'); c.mandar(JSON.stringify({ A: srp.cliente(cod, c.huella).A })); await c.linea(); c.s.destroy(); }
    t('cortar sin contestar también gasta intentos', (await vincular(cod, 'x')).error === 'sin_codigo');
    cod = (await pc('POST', '/api/wifi/codigo')).d.codigo.codigo;
    c = await conectar(); c.mandar('DOCKIT1 vincular'); c.mandar(JSON.stringify({ A: '0' }));
    t('valores inválidos: corta', await c.linea() === null);
    l = { toString: 1, valueOf: 1 };
    for (i = 0; i < 3; i++) {
      c = await conectar(); c.mandar('DOCKIT1 vincular');
      c.mandar(JSON.stringify({ A: i === 0 ? l : srp.cliente(cod, c.huella).A, nombre: i === 1 ? l : 'x' }));
      if (i === 2) { await c.linea(); c.mandar(JSON.stringify({ M1: l })); }
      await c.linea(); c.s.destroy();
    }
    t('objetos en lugar de textos: no tiran el servidor', (await pc('GET', '/api/wifi')).s === 200);
    l = []; for (i = 0; i < 12; i++) l.push(await conectar());
    await sleep(100);
    i = l.filter(function (x) { return !x.cerrada(); }).length;
    t('conexiones mudas: como mucho 8 por equipo (' + i + ')', i === 8);
    l.forEach(function (x) { x.s.destroy(); }); await sleep(50);
    await pc('DELETE', '/api/wifi/codigo');
    t('código cancelado: no sirve', (await vincular(cod, 'x')).error === 'sin_codigo');

    console.log('Permisos');
    r = await wifi(tok, 'GET', '/');
    t('abre la interfaz', r.s === 200 && /<html/.test(r.b) || r.s === 200);
    t('lee el mezclador, los accesos y la sesión', (await wifi(tok, 'GET', '/api/apps')).s === 200 && (await wifi(tok, 'GET', '/api/auth/status')).s === 200);
    t('lee la personalización, que se cambia en la PC', (await wifi(tok, 'GET', '/api/interfaz')).s === 200);
    // «Se ve como»: el id viene de la vinculación. Los vinculados con una versión anterior quedan en automático.
    function formato(x) { var m = /\r\nX-Formato: (\w+)/i.exec(x.b); return m ? m[1] : null; }
    r = [formato(await wifi(tok, 'GET', '/api/interfaz'))];
    f = (await pc('POST', '/api/wifi/dispositivo', { id: id, formato: 'tablet' })).d.dispositivos.filter(function (x) { return x.id === id; })[0]; r.push(f.formato, formato(await wifi(tok, 'GET', '/api/interfaz')));
    await pc('POST', '/api/wifi/dispositivo', { id: id, formato: 'toString' }); r.push(formato(await wifi(tok, 'GET', '/api/interfaz')));
    await pc('POST', '/api/wifi/dispositivo', { id: id, formato: 'auto' }); r.push(formato(await wifi(tok, 'GET', '/api/interfaz')));
    t('formato: automático, se elige en la PC y se vuelve atrás', r.join() === 'auto,tablet,tablet,tablet,auto');
    t('la API de Spotify pasa al proxy', (await wifi(tok, 'GET', '/api/s/me')).s === 401);
    l = [['POST', '/api/apps/save'], ['POST', '/api/apps/examinar'], ['POST', '/api/apps/icono'], ['GET', '/api/apps/detalle'], ['GET', '/api/apps/installed'], ['POST', '/api/settings'], ['POST', '/api/config'], ['POST', '/api/auth/logout'], ['GET', '/api/mfy/login'], ['GET', '/api/mfy/estado'], ['POST', '/api/mfy/logout'],
      ['GET', '/login'], ['GET', '/callback'], ['GET', '/pc'], ['GET', '/pc.html'], ['GET', '/pc.js'], ['GET', '/PC.html'], ['GET', '//x//pc.html'], ['GET', '/pc-wifi.js'], ['GET', '/pc-organizar.js'], ['GET', '/pc-muestra.html'],
      ['GET', '/api/wifi'], ['POST', '/api/wifi'], ['POST', '/api/wifi/codigo'], ['POST', '/api/wifi/dispositivo'], ['GET', '/api/cualquiera'], ['HEAD', '/api/notificaciones']];
    for (i = 0, f = []; i < l.length; i++) if ((r = await wifi(tok, l[i][0], l[i][1])).s !== 403) f.push(l[i].join(' ') + ' ' + r.s);
    t('no puede cambiar accesos ni cuentas, ni ver la página de la PC' + (f.length ? ': ' + f.join(', ') : ''), !f.length);
    r = await wifi(tok, 'GET', '/api/notificaciones');
    t('notificaciones: no, con un motivo claro', r.s === 403 && /notificaciones/.test(r.b));
    t('apagar la PC: no', (await wifi(tok, 'POST', '/api/pc/power', { action: 'nada' })).s === 403);
    await pc('POST', '/api/wifi/dispositivo', { id: id, notificaciones: true });
    t('con el permiso de notificaciones: el filtro deja pasar, y apagar sigue sin poder', (await wifi(tok, 'GET', '/api/notificaciones')).s !== 403 && (await wifi(tok, 'POST', '/api/pc/power', { action: 'nada' })).s === 403);
    await pc('POST', '/api/wifi/dispositivo', { id: id, notificaciones: false, energia: true });
    t('con el permiso de apagar: llega a la ruta (acción inválida, 400), y notificaciones ya no', (await wifi(tok, 'POST', '/api/pc/power', { action: 'nada' })).s === 400 && (await wifi(tok, 'GET', '/api/notificaciones')).s === 403);

    r = await wifi(tok, 'POST', '/api/claude/responder');
    t('responderle a Claude: no, con un motivo claro; sus opciones, nunca', r.s === 403 && /Claude/.test(r.b) && (await wifi(tok, 'POST', '/api/claude/opciones')).s === 403 && (await wifi(tok, 'POST', '/api/claude/gancho')).s === 403);
    await pc('POST', '/api/wifi/dispositivo', { id: id, claude: true }); t('con el permiso, llega a la ruta', (await wifi(tok, 'POST', '/api/claude/responder')).s !== 403 && (await wifi(tok, 'POST', '/api/claude/opciones')).s === 403); await pc('POST', '/api/wifi/dispositivo', { id: id, claude: false });
    r = await wifi(tok, 'GET', '/api/control');
    t('controlar la PC: no, con un motivo claro', r.s === 403 && /controlar la PC/.test(r.b) && (await canal(tok)).s === 403);
    await pc('POST', '/api/wifi/dispositivo', { id: id, control: true });
    r = await canal(tok);
    t('el marco que abre el canal se sirve por WiFi', (await wifi(tok, 'GET', '/canal.html')).s === 200);
    t('con el permiso de controlar: abre el canal, y sin la llave de la app no', r.s === 101 && (await canal(tok, 'f'.repeat(32))).s === 403);
    await pc('POST', '/api/wifi/dispositivo', { id: id, control: false });
    await sleep(1300);
    t('al sacarle el permiso, el canal se corta', r.c.cerrada());

    console.log('Descarga de la app');
    r = await plano('/apk');
    t('cerrada: ni la página ni el archivo', r.s === 403 && /Instalar la app/.test(r.t) && (await plano('/apk/Dockit.apk')).s === 403);
    r = await pc('POST', '/api/wifi/apk');
    t('se abre desde la PC por 3 minutos', r.s === 200 && r.d.app.version === '9.1' && r.d.app.resta > 170 && r.d.app.resta <= 180);
    r = await plano('/apk');
    t('la página muestra la versión y el botón', r.s === 200 && /9\.1/.test(r.t) && /href="\/apk\/Dockit\.apk"/.test(r.t));
    r = await plano('/apk/Dockit.apk');
    t('baja la app entera, como app de Android', r.s === 200 && r.b.equals(APK) && r.h['content-type'] === 'application/vnd.android.package-archive' && /attachment/.test(r.h['content-disposition']));
    t('en un iPhone o un Android viejo lo dice y no la ofrece', !/href/.test((await plano('/apk', 'iPhone')).t) && /Android 4 /.test((await plano('/apk', 'Linux; Android 4.4.2; X')).t) && !/href/.test((await plano('/apk', 'Linux; Android 4.4.2; X')).t));
    t('en Android 5 se ofrece', /href="\/apk\/Dockit\.apk"/.test((await plano('/apk', 'Linux; Android 5.0; X')).t) && /href="\/apk\/Dockit\.apk"/.test((await plano('/apk', 'Linux; Android 5.1.1; X')).t));
    l = ['/', '/pc', '/api/meta', '/api/wifi', '/api/wifi/codigo', '/apk/../pc.html', '/apk/..%2fwifi.json', '/apk/dockit-launcher.json', '//apk'];
    for (i = 0, f = []; i < l.length; i++) if ((r = await plano(l[i])).s !== 404) f.push(l[i] + ' ' + r.s);
    t('sin cifrar no se llega a nada más de Dockit' + (f.length ? ': ' + f.join(', ') : ''), !f.length && (await plano('/apk', null, 'POST')).s === 405);
    t('una tablet que pide la versión de escritorio también puede bajarla', /href="\/apk\/Dockit\.apk"/.test((await plano('/apk', 'Mozilla/5.0 (X11; Linux x86_64) Chrome/120')).t));
    l = [];
    for (i = 0; i < 20; i++) { c = net.connect(WP, '127.0.0.1'); c.on('error', function () { /* cortada */ }); c.on('close', function () { this.fin = true; }); c.write('GET /apk HTTP/1.1\r\nX: '); l.push(c); }
    await sleep(400);
    i = l.filter(function (x) { return !x.fin; }).length;
    t('pedidos a medio hacer: como mucho 8 por equipo (' + i + ')', i === 8);
    l.filter(function (x) { return !x.fin; }).forEach(function (x, n) { if (n) x.write('a'); });
    await sleep(8500);
    t('y se cortan solos a los 8 segundos', l.every(function (x) { return x.fin; }));
    t('las tipografías de la página', (await plano('/apk/400.woff2')).s === 200 && (await plano('/apk/500.woff2')).s === 404);
    t('el celular vinculado no la abre ni la cierra', (await wifi(tok, 'POST', '/api/wifi/apk')).s === 403 && (await wifi(tok, 'DELETE', '/api/wifi/apk')).s === 403);
    await pc('DELETE', '/api/wifi/apk');
    t('al cerrar el diálogo se cierra', (await plano('/apk')).s === 403 && (await plano('/apk/Dockit.apk')).s === 403);
    await wifi(tok, 'GET', '/', null, { 'User-Agent': 'Mozilla/5.0 (Linux; Android 9) Chrome/106 DockitLauncher/90' });
    r = (await pc('GET', '/api/wifi')).d.dispositivos[0].vieja;
    await wifi(tok, 'GET', '/', null, { 'User-Agent': 'Mozilla/5.0 (Linux; Android 9) Chrome/106 DockitLauncher/91' });
    t('avisa si el dispositivo tiene una app vieja', r === true && (await pc('GET', '/api/wifi')).d.dispositivos[0].vieja === false);
    l = { window: { SK: {} } }; require('vm').runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'pc-qr.js'), 'utf8'), l); l = l.window.SK.qr;
    f = ['a', 'http://10.0.0.2:3443/apk', 'http://192.168.1.34:3443/apk', 'http://255.255.255.255:65535/apk'].concat([1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (x) { return 'http://192.168.' + x + '.' + x * 27 + ':3443/apk'; })).filter(function (x) { return leerQr(l.matriz(x)) !== x; });
    t('el QR se lee y dice la dirección' + (f.length ? ': ' + f[0] + ' → ' + leerQr(l.matriz(f[0])) : ''), !f.length && l(new Array(60).join('x')) === '');

    console.log('Otras apps del celular y conexiones ajenas');
    t('sin la llave de la APK: 403', (await wifi(tok, 'GET', '/', null, { Cookie: null })).s === 403 && (await wifi(tok, 'GET', '/', null, { Cookie: 'sk_llave=' + 'a'.repeat(32) })).s === 403);
    t('con otro Host u otro origen: 403', (await wifi(tok, 'GET', '/', null, { Host: 'evil.example' })).s === 403 && (await wifi(tok, 'POST', '/api/apps/launch', { app: 'no-existe' }, { Origin: 'http://evil.example' })).s === 403);
    t('con su propio origen: sí', (await wifi(tok, 'POST', '/api/apps/launch', { app: 'no-existe' }, { Origin: 'http://127.0.0.1:3001' })).s === 400);
    t('sin X-Dockit no cambia nada', (await wifi(tok, 'POST', '/api/apps/launch', { app: 'no-existe' }, { 'X-Dockit': null })).s === 403);
    t('clave inventada: NO', (await wifi('0'.repeat(64), 'GET', '/')).l === 'NO');
    c = await conectar(); c.s.write('GET / HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n');
    t('HTTP directo sin presentarse: corta', await c.linea() === null);
    c = await conectar(); c.s.write('x'.repeat(6000));
    t('primera línea enorme: corta', await c.linea() === null);
    c = await conectar();
    c.s.write('DOCKIT1 ' + tok + ' ' + LLAVE + '\nGET /api/meta HTTP/1.1\r\nHost: 127.0.0.1:3001\r\nCookie: sk_llave=' + LLAVE + '\r\n\r\n');
    l = [await c.linea(), await c.linea()];
    t('todo junto en un envío: también anda', l[0] === 'OK' && /^HTTP\/1\.1 200/.test(l[1])); c.s.destroy();

    console.log('Baja y reinicio');
    cod = (await pc('POST', '/api/wifi/codigo')).d.codigo.codigo;
    tok2 = (await vincular(cod, 'Otro')).token;
    c = await conectar(); c.mandar('DOCKIT1 ' + tok + ' ' + LLAVE); await c.linea();
    t('la PC lo ve conectado', (await pc('GET', '/api/wifi')).d.dispositivos[0].conectado === true);
    await pc('POST', '/api/wifi/dispositivo', { id: id, quitar: true });
    t('quitarlo corta la conexión abierta en el momento', await c.linea() === null && c.cerrada());
    t('y no puede volver; el otro sigue', (await wifi(tok, 'GET', '/')).l === 'NO' && (await wifi(tok2, 'GET', '/')).s === 200);
    r = (await vincular('1', 'x')).huella; c = await conectar(); l = c.huella; c.s.destroy();
    srv.kill(); await sleep(300);
    srv = await testSrv.start(env); P = srv.port; await sleep(200);
    c = await conectar(); c.s.destroy();
    t('después de reiniciar: mismo certificado y el celular sigue vinculado', c.huella === l && (await wifi(tok2, 'GET', '/')).s === 200);
    c = await conectar(); c.mandar('DOCKIT1 ' + tok2 + ' ' + LLAVE); await c.linea();
    f = net.connect(WP, '127.0.0.1'); f.on('error', function () { /* cortada */ }); f.on('close', function () { f.fin = true; }); f.write('GET /apk');   // descarga a medio pedir
    l = await conectar();   // conectada pero sin presentarse
    fs.mkdirSync(path.join(dir, 'wifi.json.tmp'));   // y sin poder guardar
    r = await pc('POST', '/api/wifi', { activo: false });
    t('sin poder guardar, igual se apaga y lo avisa', r.s === 500 && /se apagó/.test(r.d.reason));
    await sleep(100);
    t('apagar también corta la descarga de la app', f.fin === true);
    fs.rmdirSync(path.join(dir, 'wifi.json.tmp'));
    l.mandar('DOCKIT1 ' + tok2 + ' ' + LLAVE);
    t('una conexión a medio presentar también se corta', await l.linea() === null && (await pc('POST', '/api/wifi', { activo: false })).s === 200);
    t('apagar el WiFi corta todo y deja de escuchar', await c.linea() === null && await conectar().then(function () { return false; }, function () { return true; }));
    t('Dockit por cable sigue igual', (await pc('GET', '/api/meta')).s === 200);
  } finally { srv.kill(); }

  console.log('Acceso directo «Suspender»');
  // Nada se ejecuta: los procesos se reemplazan antes de cargar el módulo.
  var corridos = 0, falso = function () { corridos++; return { on: function () { return this; }, once: function () { return this; }, unref: function () { }, kill: function () { }, stdout: { on: function () { } , setEncoding: function () { } }, stderr: { on: function () { } }, stdin: { write: function () { }, end: function () { }, on: function () { } } }; };
  cp.spawn = cp.exec = cp.execFile = falso;
  var apps = tmpDir();
  fs.writeFileSync(path.join(apps, 'apps.json'), JSON.stringify({ apps: [{ id: 'susp', name: 'Suspender', type: 'accion', accion: 'suspender' }] }));
  var mod = require('../server/modules/sistema').crear({ cfg: { APPS: apps, DATOS: dir }, log: function () { }, modulos: {}, config: { get: function () { return { pantallas: false }; } } });
  function lanzar(energia) {
    return new Promise(function (ok) {
      var q = new (require('stream').PassThrough)(); q.socket = { dockit: { d: { energia: energia } } }; q.end('{"app":"susp"}');
      mod.rutas['POST /api/apps/launch'](q, { writeHead: function (s) { this.s = s; }, end: function (b) { ok({ s: this.s, b: b }); } });
    });
  }
  corridos = 0;
  r = await lanzar(false);
  t('sin permiso de apagar: 403 y no se ejecuta nada', r.s === 403 && corridos === 0);
  if (process.platform === 'win32') { r = await Promise.race([lanzar(true), sleep(500)]); t('con permiso: se ejecuta', corridos > 0); }

  console.log('\n' + pass + ' OK, ' + fail + ' fallas');
  process.exit(fail ? 1 : 0);
}
main().catch(function (e) { console.error(e); process.exit(1); });
