'use strict';
// La app de Android se actualiza sola por cable (server/modules/sistema/adb.js, actualizarSola), con un adb de mentira.
var fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), testSrv = require('./test-server'), ok = 0, mal = 0;
var ID = require('../producto.json').idAndroid, MOCK = path.join(__dirname, 'mocks', 'mock-adb.js'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dockit-sola-')), turno = 0;
process.env.DOCKIT_ADB = '1'; process.env.DOCKIT_ADB_HELPER = MOCK; process.env.DOCKIT_SOLA_MS = '300'; process.env.DOCKIT_APK_DIR = path.join(dir, 'apk');
function t(n, c, d) { if (c) { ok++; console.log('  OK   ' + n); } else { mal++; console.log('  FALLA ' + n + (d === undefined ? '' : ': ' + JSON.stringify(d))); } }
function espera(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
async function hasta(fn, ms) { var fin = Date.now() + ms, v; while (!(v = await fn()) && Date.now() < fin) await espera(50); return v; }
function apk(codigo) { fs.mkdirSync(process.env.DOCKIT_APK_DIR, { recursive: true }); fs.writeFileSync(path.join(process.env.DOCKIT_APK_DIR, 'dockit-launcher.apk'), 'PK'); fs.writeFileSync(path.join(process.env.DOCKIT_APK_DIR, 'dockit-launcher.json'), JSON.stringify({ version: codigo / 10 + '.0', codigo: codigo })); }
apk(91);
var adb = require('../server/modules/sistema/adb');

// Cada caso, con su carpeta: o.app, la versión que tiene el dispositivo; o.marcas, los archivos del simulador.
function caso(o) {
  var d = o.dir || path.join(dir, String(turno++)), f = path.join(d, 'adb.txt'), c = { dir: d, f: f, ocupada: !!o.ocupada, registro: [] }, antes = global.setInterval;
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(f, 'R52 device model:SM_T510\n');
  if (o.app) fs.writeFileSync(f + '.app', String(o.app));
  (o.marcas || []).forEach(function (m) { fs.writeFileSync(f + m, m === '.falla' ? 'INSTALL_FAILED_USER_RESTRICTED: x' : ''); });
  process.env.DOCKIT_MOCK_ADB = f;
  // La revisión es cada 10 s: acá, cada 250 ms.
  global.setInterval = function (fn) { return (c.reloj = antes(fn, 250)); };
  c.usb = adb.vigilar(3000, function () { c.registro.push([].join.call(arguments, ' ')); }, path.join(d, 'pantallas.json'), { puerto: function (s, cb) { cb(0); }, soltar: function () { }, cambio: function () { }, formato: function () { return 'auto'; }, deConexion: function () { return ''; }, hay: function () { return false; } }, function () { return c.ocupada; });
  global.setInterval = antes;
  c.leer = function (m) { try { return fs.readFileSync(f + m, 'utf8').trim(); } catch (e) { return ''; } };
  c.veces = function () { return c.leer('.instaladas').split('\n').filter(Boolean).length; };
  c.estado = function () { return c.usb.estado(true).lista[0] || {}; };
  return c;
}
// Se frena antes de seguir: el simulador es uno por vez, y un vigía de antes miraría el dispositivo del caso siguiente.
async function cortar(c) { clearInterval(c.reloj); fs.writeFileSync(c.f, ''); await espera(1200); }

(async function () {
  var c, r;
  try {
    c = caso({ app: 90, marcas: ['.frente'] });
    t('con una versión vieja: la actualiza sola', await hasta(function () { return c.estado().app === 'bien'; }, 8000) && c.leer('.app') === '91', c.estado());
    await hasta(function () { return c.leer('.shell'); }, 3000);
    t('si se estaba viendo, la vuelve a abrir, y solo con la pantalla prendida', c.leer('.shell') === '' ? false : /am start -n/.test(c.leer('.shell')) && /Awake &&/.test(c.leer('.shell')), c.leer('.shell'));
    await espera(1200); t('una sola vez', c.veces() === 1, c.veces());
    t('queda anotado, sin el número de serie', /"codigo":91/.test(fs.readFileSync(path.join(c.dir, 'app-sola.json'), 'utf8')) && !/R52/.test(fs.readFileSync(path.join(c.dir, 'app-sola.json'), 'utf8')));
    await cortar(c);

    c = caso({ app: 90 });
    await hasta(function () { return c.estado().app === 'bien'; }, 8000); await espera(600);
    t('si se estaba viendo otra cosa, no la abre', c.veces() === 1 && c.leer('.shell') === '', c.leer('.shell'));
    await cortar(c);

    c = caso({});
    await hasta(function () { return c.estado().app === 'falta'; }, 5000); await espera(1500);
    t('donde no está, no la instala', c.estado().app === 'falta' && c.veces() === 0 && !c.leer('.miradas'), c.estado());
    await cortar(c);

    c = caso({ app: 120 }); await hasta(function () { return c.estado().app === 'bien'; }, 5000); await espera(1200);
    t('una más nueva no se toca', c.veces() === 0);
    await cortar(c);

    c = caso({ app: 90, marcas: ['.apagada'] });
    await hasta(function () { return c.leer('.miradas').split('\n').length >= 2; }, 6000);
    t('con la pantalla apagada espera, y no la prende', c.veces() === 0 && c.leer('.pantalla') === '' && c.estado().app === 'vieja', c.leer('.pantalla'));
    fs.unlinkSync(c.f + '.apagada');
    t('y al prenderla la persona, la actualiza', await hasta(function () { return c.estado().app === 'bien'; }, 8000), c.estado());
    await cortar(c);

    c = caso({ app: 90, ocupada: true });
    await hasta(function () { return c.estado().app === 'vieja'; }, 5000); await espera(1500);
    t('con el control remoto o el pomodoro en uso, espera', c.veces() === 0 && c.leer('.miradas') === '', c.veces());
    c.ocupada = false;
    t('y al terminar, la actualiza', await hasta(function () { return c.estado().app === 'bien'; }, 8000), c.estado());
    await cortar(c);

    c = caso({ app: 90, marcas: ['.falla'] });
    r = await hasta(function () { return c.estado().error && c.estado(); }, 8000);
    t('si el dispositivo no lo permite, dice el motivo y queda el botón', r && r.app === 'vieja' && !r.instalando, r);
    await espera(1500); t('y no insiste', c.veces() === 1, c.veces());
    await cortar(c);
    c = caso({ dir: c.dir, app: 90, marcas: ['.falla'] });
    await hasta(function () { return c.estado().app === 'vieja'; }, 5000); await espera(1500);
    t('tampoco al reiniciar Dockit, y el motivo sigue', c.veces() === 1 && !!c.estado().error, c.estado());
    fs.unlinkSync(c.f + '.falla'); c.usb.instalar(c.estado().id);
    t('a mano se puede', await hasta(function () { return c.estado().app === 'bien' && !c.estado().error; }, 8000), c.estado());
    await cortar(c);

    c = caso({ app: 90, marcas: ['.falla'] }); await hasta(function () { return c.estado().error; }, 8000); await cortar(c);
    apk(92); fs.unlinkSync(c.f + '.falla'); c = caso({ dir: c.dir, app: 90 });
    t('con otra versión, prueba de nuevo', await hasta(function () { return c.estado().app === 'bien'; }, 8000) && c.leer('.app') === '92', c.estado());
    await cortar(c);

    c = caso({ dir: path.join(dir, 'roto'), app: 90 }); await cortar(c);
    fs.writeFileSync(path.join(c.dir, 'app-sola.json'), '{"x":1,"aaaaaaaaaaaa":null,'); fs.writeFileSync(c.f + '.app', '90');
    c = caso({ dir: c.dir, app: 90 });
    t('un archivo dañado no molesta', await hasta(function () { return c.estado().app === 'bien'; }, 8000), c.estado());
    await cortar(c);

    // De dónde sale que está ocupado: el servidor de verdad.
    // La revisión va cada 10 s: los tres a la vez.
    r = await Promise.all(['', 'pomodoro', 'control'].map(async function (que, n) {
      var d = path.join(dir, 'srv' + n), f = path.join(d, 'adb.txt'), s, cn, late, hizo;
      fs.mkdirSync(d); fs.writeFileSync(f, 'R52 device model:SM_T510\n'); fs.writeFileSync(f + '.app', '90');
      s = await testSrv.start({ DOCKIT_DATA_DIR: d, DOCKIT_MOCK_ADB: f, DOCKIT_SOLA_MS: '2000', DOCKIT_ADB: '1', DOCKIT_ADB_HELPER: MOCK, DOCKIT_APK_DIR: process.env.DOCKIT_APK_DIR, DOCKIT_CONTROL_HELPER: path.join(__dirname, 'mocks', 'mock-control.js') });
      function P() { return testSrv.guard(s.port); }
      if (que === 'pomodoro') await fetch('http://127.0.0.1:' + P() + '/api/meta', { headers: { 'X-Dockit': '1', 'X-Pomodoro': '1' } });
      if (que === 'control') {
        cn = net.connect(P(), '127.0.0.1'); cn.on('error', function () { /* cortado */ }); cn.resume();
        cn.write('GET /api/control?equipo=tablet HTTP/1.1\r\nHost: 127.0.0.1:' + P() + '\r\nOrigin: http://127.0.0.1:' + P() + '\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n');
        late = setInterval(function () { cn.write(Buffer.from([0x81, 0x81, 0, 0, 0, 0, 0x70])); }, 1000);   // «p»: callado, el canal se corta
      }
      hizo = await hasta(function () { return fs.readFileSync(f + '.app', 'utf8') !== '90'; }, 13500);
      clearInterval(late); if (cn) cn.destroy();
      s.kill();
      return !!hizo;
    }));
    t('con el servidor: la actualiza, y espera si corre el pomodoro o se usa el control remoto', r.join() === 'true,false,false', r);
    t('la página avisa que corre el pomodoro', /setRequestHeader\('X-Pomodoro', '1'\)/.test(fs.readFileSync(path.join(__dirname, '..', 'web', 'nucleo', 'api.js'), 'utf8')));
  } catch (e) { mal++; console.log('  FALLA ' + e.stack); }
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  console.log('\n' + ok + ' OK, ' + mal + ' fallas');
  process.exit(mal ? 1 : 0);
})();
