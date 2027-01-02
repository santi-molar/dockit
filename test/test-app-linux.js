'use strict';
// Prueba la app de Linux de verdad (linux/target/release/dockit, o la de DOCKIT_APP_LINUX): npm run test:app-linux, después de compilarla.
// Se abre en una pantalla virtual (Xvfb) y con su propio D-Bus: no toca la sesión de quien la corre ni su Dockit. Los clics y las teclas van a
// esa pantalla. Necesita xvfb, xdotool y dbus-run-session.
var fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), http = require('http');
if (process.platform !== 'linux') { console.log('Solo en Linux.'); process.exit(0); }
if (!process.env.DOCKIT_PRUEBA_X) {
  var r0 = cp.spawnSync('xvfb-run', ['-a', '-s', '-screen 0 1366x768x24', 'dbus-run-session', '--', process.execPath, __filename], { stdio: 'inherit', env: Object.assign({}, process.env, { DOCKIT_PRUEBA_X: '1', XDG_SESSION_TYPE: 'x11', GDK_BACKEND: 'x11', WAYLAND_DISPLAY: '' }) });
  if (r0.error) console.log('Falta xvfb-run: ' + r0.error.message);
  process.exit(r0.status === null ? 1 : r0.status);
}
var testSrv = require('./test-server'), RAIZ = path.join(__dirname, '..'), ok = 0, mal = 0, FOTOS = process.env.DOCKIT_FOTOS;
var EXE = process.env.DOCKIT_APP_LINUX || path.join(RAIZ, 'linux', 'target', 'release', 'dockit');
function t(n, c, d) { if (c) { ok++; console.log('  OK   ' + n); } else { mal++; console.log('  FALLA ' + n + (d ? ': ' + d : '')); } }
function espera(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
async function hasta(fn, ms) { var fin = Date.now() + ms, v; while (!(v = await fn()) && Date.now() < fin) await espera(100); return v; }
function x(args) { var r = cp.spawnSync('xdotool', args, { encoding: 'utf8' }); return (r.stdout || '').trim(); }
function foto(n) { if (FOTOS) cp.spawnSync('import', ['-window', 'root', path.join(FOTOS, n + '.png')]); }
if (!fs.existsSync(EXE)) { console.log('Falta ' + EXE + ': compilalo con cargo build --release en linux/'); process.exit(1); }

(async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dockit-app-')), datos = path.join(dir, 'datos'), puerto = await testSrv.freePort(), env = {}, k, app, app2, r, previo, tapon, abiertas = [];
  for (k in process.env) if (!/^(DOCKIT_|SPOTIFY_)/.test(k)) env[k] = process.env[k];
  fs.mkdirSync(datos);
  Object.assign(env, { DOCKIT_RAIZ: RAIZ, DOCKIT_PORT: String(testSrv.guard(puerto)), DOCKIT_DATA_DIR: datos, DOCKIT_SIN_ENV: '1', DOCKIT_LANG: 'es', DOCKIT_WARM: '0', DOCKIT_ADB: '1', DOCKIT_ADB_HELPER: path.join(__dirname, 'mocks', 'mock-adb.js'), DOCKIT_MOCK_ADB: path.join(dir, 'adb.txt'), DOCKIT_PERF: '1', DOCKIT_THERMALS: 'off',
    DOCKIT_MEDIOS_HELPER: path.join(__dirname, 'mocks', 'mock-medios.js'), DOCKIT_CONTROL_HELPER: path.join(__dirname, 'mocks', 'mock-control.js'), XDG_CONFIG_HOME: path.join(dir, 'config'), LIBGL_ALWAYS_SOFTWARE: '1' });
  function abrir(args) { var h = cp.spawn(EXE, args || [], { env: env, stdio: process.env.DOCKIT_VER ? 'inherit' : 'ignore' }); h.codigo = null; h.on('exit', function (c) { h.codigo = c; }); abiertas.push(h); return h; }
  function pedir(ruta, b) { return fetch('http://127.0.0.1:' + puerto + ruta, b ? { method: 'POST', headers: { 'X-Dockit': '1' }, body: JSON.stringify(b) } : {}).then(function (q) { return q.json(); }); }
  function vive() { return pedir('/api/meta').then(function () { return true; }, function () { return false; }); }
  function registro() { try { return fs.readFileSync(path.join(datos, 'dockit.log'), 'utf8'); } catch (e) { return ''; } }
  function pedidos() { return (registro().match(/\[perf\] GET \/api\/(config|apps|wifi)/g) || []).length; }
  function fin(h, ms) { return hasta(function () { return h.codigo !== null; }, ms); }
  // Por lo que corre y no por el nombre: desde Node 20 el proceso ya no se llama «node».
  function hijos(h) { return cp.spawnSync('pgrep', ['-P', String(h.pid), '-f', 'server/index\\.js'], { encoding: 'utf8' }).stdout.trim().split('\n').filter(Boolean).map(Number); }
  // Las ventanas a la vista con ese título: [{ id, x, y, w, h }].
  function ventanas(titulo) {
    return x(['search', '--onlyvisible', '--name', titulo]).split('\n').filter(Boolean).map(function (id) { var o = { id: id }; x(['getwindowgeometry', '--shell', id]).split('\n').forEach(function (l) { var p = l.split('='); o[p[0]] = +p[1]; }); return { id: id, x: o.X, y: o.Y, w: o.WIDTH, h: o.HEIGHT }; });
  }
  function clic(px, py) { x(['mousemove', String(px), String(py)]); x(['click', '1']); }
  try {
    fs.writeFileSync(path.join(dir, 'adb.txt'), 'R52 device model:SM_T510\n');
    var logind = cp.spawn('dbus-run-session', ['--', 'python3', path.join(__dirname, 'mocks', 'mock-logind.py')], { stdio: ['pipe', 'pipe', process.env.DOCKIT_VER ? 'inherit' : 'ignore'] }), dijo = '';
    abiertas.push(logind); logind.stdout.on('data', function (d) { dijo += d; });
    await hasta(function () { return /listo (.*)\n/.test(dijo); }, 5000);
    env.DBUS_SYSTEM_BUS_ADDRESS = (/listo (.*)\n/.exec(dijo) || [])[1] || '';
    app = abrir(['--bandeja']);
    t('--bandeja: arranca el servidor', await hasta(vive, 15000));
    await espera(600);
    t('--bandeja: no muestra la ventana', !ventanas('^Dockit$').length);
    t('pantallas: al iniciar prende la tablet', await hasta(function () { try { return /224/.test(fs.readFileSync(path.join(dir, 'adb.txt.pantalla'), 'utf8')); } catch (e) { return false; } }, 5000));

    // Con un logind de mentira: 223 apaga la pantalla de la tablet; 224 la prende.
    var pant = function () { return (fs.readFileSync(path.join(dir, 'adb.txt.pantalla'), 'utf8').match(/22[34]/g) || []).join(' '); }, pc = function (o) { logind.stdin.write(o + '\n'); };
    t('pantallas: la PC espera a Dockit antes de suspenderse o apagarse', /freno sleep:shutdown delay/.test(dijo), dijo);
    pc('bloquear'); t('pantallas: al bloquear se apagan', await hasta(function () { return pant() === '224 223'; }, 4000), pant());
    pc('dormir'); await hasta(function () { return /libre/.test(dijo); }, 4000); t('pantallas: al suspender, bloqueada, y la PC puede seguir', /libre/.test(dijo), dijo);
    pc('despertar'); await espera(900); r = pant(); pc('desbloquear'); t('pantallas: al volver esperan a que se desbloquee', !/224$/.test(r) && await hasta(function () { return /224$/.test(pant()); }, 4000), r + ' / ' + pant());
    // La PC se suelta cuando se apagaron o a los 1,8 s: con esta PC muy cargada puede ganar el plazo, y también está bien.
    var irse = async function () { var d = Date.now(); dijo = ''; pc('dormir'); await hasta(function () { return /libre/.test(dijo); }, 4000); return /223$/.test(pant()) || Date.now() - d > 1700; };
    r = await irse(); previo = pant(); pc('despertar'); t('pantallas: al suspender sin bloquear se apagan antes de soltar', r && await hasta(function () { return /224$/.test(pant()); }, 4000), previo + ' / ' + pant());
    // Volver y suspender otra vez antes de que venza el plazo de la primera: no la tiene que soltar ese.
    fs.writeFileSync(path.join(dir, 'adb.txt.lento'), '600'); previo = Date.now();
    await irse(); pc('despertar'); await hasta(function () { return /224$/.test(pant()); }, 4000); await espera(Math.max(0, previo + 1400 - Date.now()));
    r = await irse(); previo = pant(); pc('despertar'); t('pantallas: suspender dos veces seguidas espera también la segunda', r && await hasta(function () { return /224$/.test(pant()); }, 4000), previo + ' / ' + pant());
    fs.rmSync(path.join(dir, 'adb.txt.lento'));

    // Nota rápida: con el widget puesto, la app escucha su atajo.
    r = (await pedir('/api/config')).interfaz;
    await pedir('/api/config', { interfaz: { inicio: { tablet: [{ w: 'notas', t: '2x2', x: 0, y: 0 }] } } });
    r = await pedir('/api/notas/atajo', { teclas: ['alt', 'shift', 'n'] });
    t('nota rápida: el atajo se escucha', r.estado === 'bien', JSON.stringify(r));
    x(['key', 'alt+shift+n']);
    r = await hasta(function () { return ventanas('Nota rápida')[0]; }, 4000);
    t('nota rápida: se abre con el atajo', r);
    if (r) {
      x(['windowfocus', r.id]); await espera(500); x(['type', '--delay', '30', 'comprar yerba']); await espera(300); foto('nota');
      x(['key', 'Return']);
      t('nota rápida: Enter la pega', await hasta(async function () { return /comprar yerba/.test(JSON.stringify(await pedir('/api/notas'))); }, 4000));
      t('nota rápida: y se cierra', await hasta(function () { return !ventanas('Nota rápida').length; }, 3000));
      foto('pegada');
    }
    x(['key', 'alt+shift+n']); r = await hasta(function () { return ventanas('Nota rápida')[0]; }, 4000);
    // Sin un gestor de ventanas, el cartelito se queda con el foco al salir: se espera a que esté.
    await espera(1200);
    if (r) { x(['windowfocus', r.id]); await espera(400); x(['type', '--delay', '30', 'a medias']); await espera(300); x(['key', 'Escape']); }
    t('nota rápida: Esc la cierra', r && await hasta(function () { return !ventanas('Nota rápida').length; }, 3000) && !/a medias/.test(JSON.stringify(await pedir('/api/notas'))));
    r = abrir(['--nota']); await fin(r, 5000);
    t('--nota la abre en la que ya corre', r.codigo === 0 && await hasta(function () { return ventanas('Nota rápida').length === 1; }, 4000));
    foto('borrador'); r = ventanas('Nota rápida')[0]; if (r) { x(['windowfocus', r.id]); await espera(300); x(['key', 'Escape']); }

    // El aviso del control remoto.
    var canal = require('net').connect(puerto, '127.0.0.1'), cortado = false;
    canal.resume(); canal.on('error', function () { /* cortado */ }); canal.on('close', function () { cortado = true; });
    canal.write('GET /api/control?equipo=tablet HTTP/1.1\r\nHost: 127.0.0.1:' + puerto + '\r\nOrigin: http://127.0.0.1:' + puerto + '\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n');
    // «Nota pegada» también es un cartelito: se espera a que se vaya.
    r = await hasta(async function () { await espera(500); var l = ventanas('^Dockit$'); return l.length === 1 && l[0].y < 100 && l[0]; }, 7000);
    t('control remoto: el aviso, arriba a la derecha', r && r.x + r.w > 1340 && r.x + r.w <= 1366, JSON.stringify(ventanas('^Dockit$')));
    foto('control');
    if (r) clic(r.x + r.w - 30, r.y + r.h / 2);
    t('control remoto: «Cortar» lo corta y el aviso se va', await hasta(function () { return cortado; }, 3000) && await hasta(function () { return !ventanas('^Dockit$').length; }, 3000));
    canal.destroy();

    app2 = abrir(['--bandeja']);
    t('una segunda app termina sola', await fin(app2, 5000) && app2.codigo === 0 && app.codigo === null);
    r = pedidos(); app2 = abrir();
    t('abrirla de nuevo muestra la ventana de la primera', await fin(app2, 5000) && await hasta(function () { return ventanas('^Dockit$').length === 1; }, 8000));
    t('y carga la página de la PC', await hasta(function () { return pedidos() > r; }, 20000), registro().slice(-300));
    await espera(2500); foto('ventana');
    r = ventanas('^Dockit$')[0]; clic(r.x + r.w - 26, r.y + 20);
    t('cerrar la ventana no cierra Dockit', await hasta(function () { return !ventanas('^Dockit$').length; }, 3000) && app.codigo === null && await vive() && fs.existsSync(path.join(datos, 'aviso-bandeja')), JSON.stringify(r));
    r = pedidos(); await espera(7000);
    t('escondida, la página no consulta', pedidos() - r <= 1, r + ' → ' + pedidos());
    r = pedidos(); app2 = abrir(); await fin(app2, 5000);
    t('y al volver a abrirla, la página despierta', await hasta(function () { return pedidos() > r; }, 9000));
    r = hijos(app); if (r.length === 1) process.kill(r[0]);
    t('si el servidor se cae, lo levanta de nuevo', r.length === 1 && await hasta(async function () { var n = hijos(app); return n.length === 1 && n[0] !== r[0] && await vive(); }, 12000));
    app2 = abrir(['--salir']);
    t('--salir: cierra la app y el servidor', await fin(app2, 12000) && await fin(app, 5000) && !(await vive()));
    app2 = abrir(['--salir']);
    t('--salir sin ninguna abierta no hace nada', await fin(app2, 5000) && app2.codigo === 0);

    app = abrir(['--bandeja']); await hasta(vive, 15000); app.kill('SIGKILL');
    t('si la app se corta, el servidor termina solo', await hasta(async function () { return !(await vive()); }, 6000));
    app = abrir(['--bandeja']); await hasta(vive, 15000); app.kill('SIGTERM');
    t('al cerrar la sesión (SIGTERM) sale en orden', await fin(app, 6000) && !(await vive()));

    tapon = http.createServer(function (q, s) { s.end('otro'); });
    await new Promise(function (si) { tapon.listen(puerto, '127.0.0.1', si); });
    app = abrir(); await espera(4000); foto('ocupado');
    t('con el puerto ocupado sigue abierta', app.codigo === null && ventanas('^Dockit$').length === 1);
    app2 = abrir(['--salir']); t('y se puede cerrar', await fin(app2, 12000) && await fin(app, 5000));
    await new Promise(function (si) { tapon.close(si); tapon.closeAllConnections(); }); tapon = null;
  } catch (e) { t('sin errores', false, e.stack); }
  if (tapon) tapon.close();
  abiertas.forEach(function (h) { if (h.codigo === null) h.kill('SIGKILL'); });
  await espera(800);
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch (e) { console.log('Quedó ' + dir); }
  console.log('\n' + ok + ' OK, ' + mal + ' fallas');
  process.exit(mal ? 1 : 0);
})();
