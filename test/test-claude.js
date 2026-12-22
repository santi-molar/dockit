'use strict';
// Pruebas del estado de los chats de Claude Code (server/modules/claude), con archivos de sesión inventados.
var fs = require('fs'), os = require('os'), path = require('path');
var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dockit-claude-')), ses = path.join(dir, 'sessions');
process.env.DOCKIT_CLAUDE_DIR = dir;
var M = require('../server/modules/claude'), L = require('../web/nucleo/lugares');
var pass = 0, fail = 0, MIN = 60000, T = Date.now(), lugares = null, celular = { p: [[], []] }, guardado, c;
function t(n, x) { if (x) { pass++; console.log('  OK   ' + n); } else { fail++; console.log('  FALLA ' + n); } }
function pedir() {
  return new Promise(function (ok) {
    M.crear({ config: { interfaz: function () { return { lugares: lugares, celular: celular }; } } }).rutas['GET /api/claude']({}, { setHeader: function () {}, writeHead: function () {}, end: function (b) { ok(JSON.parse(b)); } });
  });
}
function poner(pid, o) { fs.writeFileSync(path.join(ses, pid + '.json'), typeof o === 'string' ? o : JSON.stringify(Object.assign({ pid: pid, cwd: 'C:\\Proyectos\\demo' }, o))); }

(async function () {
  c = M.leerChat({ status: 'busy', name: 'Temas', cwd: '/home/x/demo', promptedAt: T - 4 * MIN, statusUpdatedAt: T - MIN }, T);
  t('trabajando: desde que se le pidió', c.estado === 'trabaja' && c.desde === T - 4 * MIN && c.carpeta === 'demo' && c.nombre === 'Temas');
  c = M.leerChat({ status: 'waiting', waitingFor: 'permission prompt', statusUpdatedAt: T }, T); t('espera un permiso', c.estado === 'espera' && c.permiso && c.nombre === 'Claude');
  t('o una respuesta', !M.leerChat({ status: 'waiting', waitingFor: 'input needed' }, T).permiso && !M.leerChat({ status: 'waiting' }, T).permiso);
  c = M.leerChat({ status: 'idle', promptedAt: T - 8 * MIN, statusUpdatedAt: T - 2 * MIN }, T); t('terminó, y cuánto tardó', c.estado === 'listo' && c.tardo === 6 * MIN);
  t('a la media hora ya no', M.leerChat({ status: 'idle', promptedAt: T - 40 * MIN, statusUpdatedAt: T - 31 * MIN }, T).estado === 'reposo');
  t('abierto sin usar: en reposo', M.leerChat({ status: 'idle', startedAt: T }, T).estado === 'reposo');
  t('lo que no se entiende se saltea', [null, 3, {}, { status: 'otro' }].every(function (x) { return M.leerChat(x, T) === null; }));

  t('sin el widget puesto no se informa nada', (await pedir()).puesto === false);
  lugares = L.original(); lugares.q[2] = { a: 1, m: ['claude', null] };
  t('la distribución vale', L.valida(lugares));
  guardado = lugares; lugares = null; celular = { p: [['dir1'], ['claude']] };
  t('alcanza con tenerlo en el celular', (await pedir()).puesto === true);
  lugares = guardado; celular = { p: [[], []] };
  c = await pedir(); t('sin sesiones: Claude Code está, sin chats', c.puesto && c.supported && !c.chats.length);
  fs.mkdirSync(ses);
  poner(process.pid, { name: 'Vivo', status: 'busy', promptedAt: T - 5000, messagingSocketPath: 'secreto', sessionId: 'abc' });
  poner(process.ppid, { name: 'Otro', status: 'waiting', statusUpdatedAt: T });
  if (process.platform === 'win32') {
    poner(process.ppid, { name: 'Fantasma', status: 'waiting', procStart: '134000000000000000' });
    c = await pedir(); t('un número de proceso reutilizado no cuenta', c.chats.length === 1 && c.chats[0].nombre === 'Vivo');
    poner(process.ppid, { name: 'Otro', status: 'waiting', statusUpdatedAt: T });
  }
  poner(99999999, { name: 'Cerrado', status: 'busy' });
  fs.writeFileSync(path.join(ses, process.pid + '.abc.key'), 'clave');
  c = await pedir();
  t('solo los que siguen abiertos; primero el que espera', c.chats.length === 2 && c.chats[0].nombre === 'Otro' && c.chats[1].nombre === 'Vivo' && c.cuenta.espera === 1 && c.cuenta.trabaja === 1);
  t('segundos transcurridos, no la hora', c.chats[1].hace >= 5 && c.chats[1].hace < 60);
  t('no sale nada más que lo que se muestra', !/secreto|abc|clave|Proyectos/.test(JSON.stringify(c)));
  poner(process.pid, '{"a medio'); c = await pedir(); t('un archivo a medio escribir no rompe nada', c.chats.length === 1);
  fs.rmSync(dir, { recursive: true, force: true });
  t('sin Claude Code en la PC', (await pedir()).supported === false);

  console.log('\n' + pass + ' OK, ' + fail + ' fallas');
  process.exit(fail ? 1 : 0);
})();
