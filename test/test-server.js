'use strict';
// Arranque SEGURO del servidor para las pruebas. Nunca usa el 3000 (el real) ni el 3001:
//  1. pide un puerto libre al sistema (listen(0)) y lo pasa por DOCKIT_PORT;
//  2. exige DOCKIT_DATA_DIR (carpeta temporal) y apaga el precalentado;
//  3. antes de cualquier pedido verifica que el que escucha es SU hijo: el hijo debe imprimir
//     "Dockit escuchando en http://127.0.0.1:<puerto>" y la marca aleatoria que se le pasa por entorno
//     (DOCKIT_TEST_MARK, que server/index.js repite en esa línea). Si no coincide, aborta sin mandar nada.
var net = require('net'), cp = require('child_process'), path = require('path'), crypto = require('crypto');
var PROHIBIDOS = [3000, 3001];

function freePort() {
  return new Promise(function (ok, no) {
    var s = net.createServer();
    s.on('error', no);
    s.listen(0, '127.0.0.1', function () { var p = s.address().port; s.close(function () { ok(p); }); });
  });
}

// Devuelve { port, child, mark, kill() }. Rechaza (sin haber mandado ningún pedido) si algo no cuadra.
async function start(env, opts) {
  opts = opts || {};
  if (!env || !env.DOCKIT_DATA_DIR) throw new Error('test-server: falta DOCKIT_DATA_DIR (carpeta temporal)');
  var port = await freePort(), i;
  for (i = 0; i < 5 && PROHIBIDOS.indexOf(port) >= 0; i++) port = await freePort();
  if (PROHIBIDOS.indexOf(port) >= 0) throw new Error('test-server: no se consiguió un puerto libre de prueba');
  var mark = crypto.randomBytes(8).toString('hex');
  // Las variables DOCKIT_*, SPOTIFY_* y DISCORD_* del entorno real no llegan al hijo: cada prueba pasa las que necesita.
  var base = {}, k;
  for (k in process.env) if (k.indexOf('DOCKIT_') !== 0 && k.indexOf('SPOTIFY_') !== 0 && k.indexOf('DISCORD_') !== 0) base[k] = process.env[k];
  var e = Object.assign(base, { DOCKIT_LANG: 'es', DOCKIT_CLAUDE_DIR: path.join(env.DOCKIT_DATA_DIR, 'claude'), DOCKIT_WARM: '0', DOCKIT_ADB: '0', DOCKIT_SIN_ENV: '1', DOCKIT_MEDIOS_HELPER: path.join(__dirname, 'mocks', 'mock-medios.js'), DOCKIT_BATERIA_HELPER: path.join(__dirname, 'mocks', 'mock-bateria.js'), DOCKIT_CONTROL_HELPER: path.join(__dirname, 'mocks', 'mock-control.js') }, env, { DOCKIT_PORT: String(port), DOCKIT_TEST_MARK: mark });
  var child = cp.spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: e, cwd: path.join(__dirname, '..'), stdio: ['ignore', 'pipe', 'pipe'] });
  var out = '', want = 'Dockit escuchando en http://127.0.0.1:' + port + ' [prueba ' + mark + ']';
  await new Promise(function (ok, no) {
    var done = false, to = setTimeout(function () { fin(new Error('test-server: el servidor de prueba no confirmó su arranque')); }, opts.timeout || 10000);
    function fin(err) { if (done) return; done = true; clearTimeout(to); if (err) { try { child.kill(); } catch (x) { /* ya cerrado */ } no(err); } else ok(); }
    child.stdout.on('data', function (c) { out += c; if (out.indexOf(want) >= 0) fin(); if (out.length > 65536) out = out.slice(-8192); });
    child.stderr.on('data', function (c) { out += c; });
    child.on('exit', function (code) { fin(new Error('test-server: el servidor de prueba terminó (código ' + code + '): ' + out.trim().slice(-300))); });
  });
  child.stdout.resume(); child.stderr.resume(); // se sigue drenando para no bloquear al hijo
  return { port: port, child: child, mark: mark, kill: function () { try { child.kill(); } catch (x) { /* ya cerrado */ } } };
}

// Para usar en cada pedido: nunca se le habla a un puerto real.
function guard(port) { if (!port || PROHIBIDOS.indexOf(port) >= 0) throw new Error('test-server: puerto ' + port + ' prohibido en pruebas'); return port; }

module.exports = { start: start, freePort: freePort, guard: guard, PROHIBIDOS: PROHIBIDOS };
