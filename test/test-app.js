'use strict';
// Pruebas del servidor con la app de la PC: el canal @dockit (server/app.js), que termine cuando la app se va y los
// dispositivos por USB, con un adb simulado. La app de Windows (el .exe) se prueba con test-app-exe.js.
var fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
var testSrv = require('./test-server'), adb = require('../server/modules/sistema/adb'), RAIZ = path.join(__dirname, '..'), ok = 0, mal = 0;
function t(n, c, d) { if (c) { ok++; console.log('  OK   ' + n); } else { mal++; console.log('  FALLA ' + n + (d ? ': ' + d : '')); } }
function espera(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
async function hasta(fn, ms) { var fin = Date.now() + ms, v; while (!(v = await fn()) && Date.now() < fin) await espera(50); return v; }

// El servidor como lo arranca la app: con la entrada abierta. mensajes: lo que dijo por el canal.
function arrancar(puerto, dir, extra) {
  var env = {}, k, r = { mensajes: [], salio: null };
  for (k in process.env) if (k.indexOf('DOCKIT_') !== 0 && k.indexOf('SPOTIFY_') !== 0) env[k] = process.env[k];
  Object.assign(env, { DOCKIT_APP: '1', DOCKIT_PORT: String(testSrv.guard(puerto)), DOCKIT_DATA_DIR: dir, DOCKIT_SIN_ENV: '1', DOCKIT_WARM: '0', DOCKIT_ADB: '0', DOCKIT_MEDIOS_HELPER: path.join(__dirname, 'mocks', 'mock-medios.js'), DOCKIT_CONTROL_HELPER: path.join(__dirname, 'mocks', 'mock-control.js') }, extra);
  r.hijo = cp.spawn(process.execPath, [path.join(RAIZ, 'server', 'index.js')], { env: env, cwd: RAIZ, stdio: ['pipe', 'pipe', 'ignore'] });
  var resto = '';
  r.hijo.stdout.on('data', function (c) {
    var l = (resto + c).split('\n'); resto = l.pop();
    l.forEach(function (x) { if (x.indexOf('@dockit ') === 0) r.mensajes.push(JSON.parse(x.slice('@dockit '.length))); });
  });
  r.hijo.on('exit', function (c) { r.salio = c; });
  r.dijo = function (k, v) { return r.mensajes.some(function (m) { return k in m && (v === undefined || m[k] === v); }); };
  return r;
}

(async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dockit-app-')), puerto = await testSrv.freePort(), s, s2, base, r, j, f = path.join(dir, 'adb.txt'), viejo;
  function api(m, u, b) { return fetch(base + u, { method: m, headers: { 'X-Dockit': '1' }, body: b ? JSON.stringify(b) : undefined }).then(function (x) { return x.json(); }); }
  try {
    var l = adb.leerLista('* daemon started successfully\nList of devices attached\nR52  device product:gta model:SM_T510 device:gta transport_id:1\nABC\tunauthorized transport_id:2\nemulator-5554\toffline\n\n');
    t('adb: lee serie, estado y modelo', l.length === 3 && l[0].serie === 'R52' && l[0].nombre === 'SM T510' && l[0].via === '1' && !('via' in l[2]) && l[1].estado === 'unauthorized' && l[1].nombre === '' && l[2].estado === 'offline', JSON.stringify(l));
    t('adb: sin dispositivos o sin salida, lista vacía', !adb.leerLista('List of devices attached\n\n').length && !adb.leerLista('').length);

    fs.writeFileSync(f, 'R52 device model:SM_T510\nABC unauthorized\nFALLA device model:Rota\n');
    var apkDir = path.join(dir, 'apk ñ'); fs.mkdirSync(apkDir); fs.writeFileSync(path.join(apkDir, 'dockit-launcher.apk'), 'PK'); fs.writeFileSync(path.join(apkDir, 'dockit-launcher.json'), '{"version":"9.1","codigo":91}');
    fs.writeFileSync(f + '.systemctl', '#!/bin/sh\nexec "' + process.execPath + '" "' + path.join(__dirname, 'mocks', 'mock-suspender.js') + '"\n', { mode: 493 });
    s = arrancar(puerto, dir, { DOCKIT_SYSTEMCTL: f + '.systemctl', DOCKIT_APK_DIR: apkDir, DOCKIT_ADB: '1', DOCKIT_ADB_HELPER: path.join(__dirname, 'mocks', 'mock-adb.js'), DOCKIT_MOCK_ADB: f, DOCKIT_SUSPENDER_HELPER: path.join(__dirname, 'mocks', 'mock-suspender.js'), DOCKIT_APP_EXE: 'C:\\Dockit.exe' });
    await hasta(function () { return s.dijo('url') || s.salio !== null; }, 10000);
    t('canal: primero dice el idioma y después la dirección', /^(es|en)$/.test(s.mensajes[0].idioma) && s.mensajes[1].url === 'http://127.0.0.1:' + puerto + '/pc', JSON.stringify(s.mensajes));
    base = 'http://127.0.0.1:' + puerto;

    // El atajo de la nota rápida: la app contesta por la entrada si Windows se lo dio (acá, ctrl + shift + f9 lo tiene otro).
    var OCUPADO = 120;
    function contestar() { s.mensajes.forEach(function (m) { if (m.atajo && !m.visto) { m.visto = 1; s.hijo.stdin.write('basura\n{"atajo":' + m.atajo.n + ',"bien":' + (m.atajo.tecla !== OCUPADO) + '}\n'); } }); }
    await hasta(function () { return s.dijo('atajo'); }, 3000);
    r = s.mensajes.filter(function (m) { return m.atajo; })[0]; t('atajo: le dice a la app Alt + Shift + N', r && r.atajo.mods === 5 && r.atajo.tecla === 78, JSON.stringify(r));
    var tc = setInterval(contestar, 20);
    r = await api('GET', '/api/notas/atajo'); t('atajo: la app lo escucha', r.estado === 'bien', JSON.stringify(r));
    r = await api('POST', '/api/notas/atajo', { teclas: ['ctrl', 'shift', 'f9'] }); j = s.mensajes[s.mensajes.length - 1].atajo;
    t('atajo: si lo tiene otro programa, sigue el de antes', r.error === 'busy' && r.reason && r.teclas.join() === 'alt,shift,n' && r.estado === 'bien' && j.tecla === 78, JSON.stringify(r));
    r = await api('POST', '/api/notas/atajo', { teclas: ['ctrl', 'win', 'q'] }); j = s.mensajes[s.mensajes.length - 1].atajo;
    t('atajo: cambiarlo le avisa a la app una vez', r.estado === 'bien' && j.mods === 10 && j.tecla === 81 && s.mensajes[s.mensajes.length - 2].atajo.tecla === 78);
    // Sin el widget de notas en ningún dispositivo, las teclas quedan libres; al volver, son las mismas.
    r = await api('POST', '/api/config', { interfaz: { inicio: { tablet: [], celular: { grande: false, normal: [[], []], grandes: [[], []] } } } }); j = s.mensajes[s.mensajes.length - 1].atajo;
    t('atajo: sin el widget de notas no se escucha, y no se pierde', !('tecla' in j) && r.atajoNota.join() === 'ctrl,win,q', JSON.stringify(j));
    await api('POST', '/api/config', { interfaz: { inicio: { tablet: null } } }); await hasta(function () { return s.mensajes[s.mensajes.length - 1].atajo.tecla === 81; }, 2000); j = s.mensajes[s.mensajes.length - 1].atajo;
    t('atajo: con el widget de vuelta, sí', j.mods === 10 && j.tecla === 81, JSON.stringify(j));
    r = await api('POST', '/api/notas/atajo', { teclas: null }); j = s.mensajes[s.mensajes.length - 1].atajo;
    t('atajo: sacarlo deja de escuchar', r.estado === 'apagado' && !('tecla' in j));
    clearInterval(tc);

    // El control remoto: la app sabe quién maneja la PC, y puede cortarlo.
    function controles() { return s.mensajes.filter(function (m) { return 'control' in m; }).map(function (m) { return m.control; }).join(); }
    var canal = require('net').connect(puerto, '127.0.0.1'), llego = Buffer.alloc(0);
    canal.on('data', function (d) { llego = Buffer.concat([llego, d]); }); canal.on('error', function () { /* cortado */ });
    canal.write('GET /api/control?equipo=celular HTTP/1.1\r\nHost: 127.0.0.1:' + puerto + '\r\nOrigin: http://127.0.0.1:' + puerto + '\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n');
    t('control remoto: le dice a la app qué dispositivo es', await hasta(function () { return controles() === 'celular'; }, 3000), controles());
    s.hijo.stdin.write('{"control":"cortar"}\n');
    t('control remoto: «Cortar» lo frena y se lo dice al dispositivo', await hasta(function () { return controles() === 'celular,'; }, 3000) && await hasta(function () { return llego.indexOf(Buffer.from([0x88, 2, 0x0F, 0xA2])) > 0; }, 2000), controles());
    canal.destroy();

    j = await hasta(async function () { var x = await api('GET', '/api/dispositivos'); return x.usb.length === 3 && x; }, 8000);
    t('USB: hace el túnel al arrancar, sin esperar', j && j.adb === true && j.usb[0].nombre === 'SM T510' && j.usb[0].tunel === true && fs.readFileSync(f + '.tuneles', 'utf8') === 'R52 tcp:' + puerto + ' tcp:' + puerto + '\n', JSON.stringify(j));
    t('USB: distingue el que no está autorizado y el que falla', j && j.usb[1].estado === 'unauthorized' && !j.usb[1].tunel && j.usb[2].estado === 'device' && !j.usb[2].tunel && j.usb[2].fallo && !j.usb[0].fallo);
    t('canal: un error de adb no puede hacerse pasar por un mensaje', !s.dijo('instalar'), JSON.stringify(s.mensajes));
    t('USB: no muestra los números de serie', j && JSON.stringify(j).indexOf('R52') < 0);
    t('USB: la ruta no se habilita por WiFi', !!require('../server/modules/wifi/permisos').negar('GET', '/api/dispositivos', { notificaciones: true, energia: true }));

    // Instalar la app por el cable.
    function disp(fn) { return hasta(async function () { var x = await api('GET', '/api/dispositivos'); return fn(x.usb[0]) && x.usb[0]; }, 12000); }
    j = await disp(function (d) { return d.app; });
    t('app por USB: ve que falta', j && j.app === 'falta', JSON.stringify(j));
    t('app por USB: con un dispositivo que no está, lo dice', (await api('POST', '/api/dispositivos/instalar', { id: 'nada' })).error === 'no_instala');
    fs.writeFileSync(f + '.falla', 'INSTALL_FAILED_UPDATE_INCOMPATIBLE: x');
    await api('POST', '/api/dispositivos/instalar', { id: j.id });
    r = await disp(function (d) { return d.error; });
    t('app por USB: si Android la rechaza, dice por qué', r && /firma|signature/.test(r.error) && !r.instalando && r.app === 'falta', JSON.stringify(r));
    fs.unlinkSync(f + '.falla');
    r = await api('POST', '/api/dispositivos/instalar', { id: j.id });
    t('app por USB: avisa que está instalando', r.usb[0].instalando === true && !r.usb[0].error, JSON.stringify(r));
    r = await disp(function (d) { return d.app === 'bien' && !d.instalando; });
    await hasta(function () { return fs.existsSync(f + '.shell'); }, 5000);
    t('app por USB: la instala y la abre', r && fs.readFileSync(f + '.shell', 'utf8') === 'am start -n ' + require('../producto.json').idAndroid + '/app.dockit.launcher.Principal\n', JSON.stringify(r));
    fs.writeFileSync(f + '.app', '120');
    t('app por USB: no pisa una versión más nueva', (await api('POST', '/api/dispositivos/instalar', { id: j.id })).usb && fs.readFileSync(f + '.app', 'utf8') === '120');
    t('app por USB: no se maneja por WiFi', !!require('../server/modules/wifi/permisos').negar('POST', '/api/dispositivos/instalar', { notificaciones: true, energia: true }));

    // Las pantallas se apagan y se prenden con la PC: lo avisa la app.
    var pan = f + '.pantalla', anotados = path.join(dir, 'pantallas.json');
    function hizo() { try { return fs.readFileSync(pan, 'utf8').trim().split('\n').sort().join(); } catch (e) { return ''; } }
    function listas() { return s.mensajes.filter(function (m) { return m.pantalla === 'lista'; }).length; }
    async function dormir(veces) { var n = listas(); fs.rmSync(pan, { force: true }); for (var i = 0; i < (veces || 1); i++) s.hijo.stdin.write('{"pantalla":"dormir"}\n'); await hasta(function () { return listas() === n + (veces || 1); }, 5000); return hizo(); }
    async function despertar(que) { fs.rmSync(pan, { force: true }); s.hijo.stdin.write('{"pantalla":"despertar"}\n'); await hasta(function () { return hizo() === que && !fs.existsSync(anotados); }, 5000); return hizo(); }
    fs.writeFileSync(f, 'R52 device model:SM_T510\nCEL device model:Pixel\n');
    r = await dormir(); t('pantallas: apaga la tablet y no el celular en otra cosa', r === 'R52 223', r);
    r = await despertar('R52 224'); t('pantallas: al volver prende solo la tablet', r === 'R52 224', r);
    fs.writeFileSync(f + '.frente', '');
    r = await dormir(2); t('pantallas: bloquear y suspender juntos la apagan una vez', r === 'CEL 223,R52 223', r);
    fs.unlinkSync(f + '.frente');
    r = await dormir(); t('pantallas: anota lo que apagó, también después de repetir', JSON.parse(fs.readFileSync(anotados, 'utf8')).sort().join() === 'CEL,R52', r);
    fs.writeFileSync(f, ''); fs.rmSync(pan, { force: true });
    s.hijo.stdin.write('{"pantalla":"despertar"}\n'); await espera(700); fs.writeFileSync(f, 'R52 device model:SM_T510\nCEL device model:Pixel\n');
    await hasta(function () { return hizo() === 'CEL 224,R52 224'; }, 6000);
    t('pantallas: si el USB tarda, insiste; y prende el celular que apagó', hizo() === 'CEL 224,R52 224' && await hasta(function () { return !fs.existsSync(anotados); }, 2000), hizo());
    fs.writeFileSync(f, ''); s.hijo.stdin.write('{"pantalla":"despertar"}\n'); await espera(300);
    fs.writeFileSync(f, 'R52 device model:SM_T510\n'); await dormir(); await espera(2500);
    t('pantallas: si se bloquea de nuevo, deja de intentar prenderla', hizo() === 'R52 223', hizo());
    await despertar('R52 224');
    await api('POST', '/api/config', { pantallas: false });
    fs.writeFileSync(f, 'R52 device model:SM_T510\n');
    r = await dormir() + await (async function () { s.hijo.stdin.write('{"pantalla":"despertar"}\n'); await espera(500); return hizo(); })();
    t('pantallas: apagado en /pc, no toca nada y contesta igual', r === '', r);

    // Suspender desde Dockit: primero las pantallas. suspende() → [{ tardó, pantallas ya apagadas }] con cada vez que se suspendió.
    var sus = f + '.suspendida', de;
    // En Linux contesta cuando se dio la orden, para poder decir si el sistema no dejó.
    async function suspende(veces, ms) {
      fs.rmSync(pan, { force: true }); fs.rmSync(sus, { force: true }); de = Date.now();
      var x = await Promise.all(Array(veces || 1).fill(0).map(function () { return api('POST', '/api/pc/power', { action: 'suspend' }); }));
      if (!x.every(function (y) { return y.ok; }) || Date.now() - de > (process.platform === 'win32' ? 1000 : 4500)) return [{ tardo: -1, p: 'no contestó enseguida' }];
      await hasta(function () { return fs.existsSync(sus); }, 6000); await espera(ms || 300);
      try { return fs.readFileSync(sus, 'utf8').trim().split('\n').map(function (y) { y = JSON.parse(y); return { tardo: y.t - de, p: y.p }; }); } catch (e) { return []; }
    }
    r = await suspende(); t('suspender: con las pantallas apagadas en /pc, suspende sin tocarlas', r.length === 1 && r[0].p === '' && hizo() === '', JSON.stringify(r));
    await api('POST', '/api/config', { pantallas: true });
    r = await suspende(2, 900); t('suspender: primero apaga la pantalla; dos pedidos seguidos suspenden una vez', r.length === 1 && r[0].p === 'R52 223', JSON.stringify(r));
    r = await dormir(); t('suspender: el aviso de Windows que llega después no la apaga de nuevo', r === '', r);
    r = await despertar('R52 224'); t('suspender: al volver se prende', r === 'R52 224', r);
    r = await dormir(); t('suspender: y bloquear la PC la vuelve a apagar', r === 'R52 223', r); await despertar('R52 224');
    fs.writeFileSync(f, 'R52 device model:SM_T510\nRECHAZA device model:Otra\n');
    r = await suspende(); t('suspender: uno que rechaza la orden no demora', r.length === 1 && r[0].p === 'R52 223' && r[0].tardo < 2500, JSON.stringify(r));
    fs.rmSync(pan, { force: true }); await hasta(function () { return hizo() === 'R52 224'; }, 14000);
    t('suspender: si la PC no llega a suspenderse, la pantalla vuelve sola', hizo() === 'R52 224' && Date.now() - de > 9000, hizo());
    fs.writeFileSync(f, 'R52 device model:SM_T510\nCUELGA device model:Otra\n');
    r = await suspende(); t('suspender: uno colgado demora 3 s como mucho', r.length === 1 && r[0].p === 'R52 223' && r[0].tardo > 2500 && r[0].tardo < 4200, JSON.stringify(r));
    fs.writeFileSync(f, 'R52 device model:SM_T510\n'); await despertar('R52 224');
    if (process.platform === 'linux') {
      var x;
      await api('POST', '/api/apps/save', { order: [], nuevos: [{ type: 'accion', accion: 'suspender', name: 'Suspender' }] }); x = (await api('GET', '/api/apps')).apps.filter(function (y) { return y.accion === 'suspender'; })[0];
      fs.rmSync(pan, { force: true }); fs.rmSync(sus, { force: true }); x = await api('POST', '/api/apps/launch', { app: x && x.id });
      t('Linux: el acceso de suspender también apaga antes la pantalla', x.ok && fs.existsSync(sus) && JSON.parse(fs.readFileSync(sus, 'utf8')).p === 'R52 223', JSON.stringify(x)); await despertar('R52 224');
      fs.writeFileSync(f + '.systemctl', '#!/bin/sh\necho no >&2; exit 1\n'); fs.rmSync(pan, { force: true }); x = await api('POST', '/api/pc/power', { action: 'suspend' }); await hasta(function () { return /224/.test(hizo()); }, 4000);
      t('Linux: si el sistema no deja suspender, lo dice y prende la pantalla', x.error === 'power_failed' && /224/.test(hizo()), JSON.stringify(x) + hizo());
    }
    fs.writeFileSync(f, 'R52 device model:SM_T510\nABC unauthorized\nFALLA device model:Rota\n');

    viejo = s.mensajes[0].idioma;
    await api('POST', '/api/config', { idioma: viejo === 'es' ? 'en' : 'es' });
    t('canal: avisa cuando cambia el idioma', await hasta(function () { return s.dijo('idioma', viejo === 'es' ? 'en' : 'es'); }, 3000));

    s2 = arrancar(puerto, dir);
    await hasta(function () { return s2.salio !== null; }, 10000);
    t('canal: con el puerto ocupado lo dice y termina', s2.salio === 1 && s2.dijo('error', 'puerto') && s2.dijo('puerto', puerto) && !s2.dijo('url'), JSON.stringify(s2.mensajes));

    // Actualizaciones, inicio con Windows y sensores (modules/instalacion). Instalar de verdad: test-instalador.js.
    var A = require('../server/modules/instalacion/actualizaciones'), D = 'https://github.com/a/b/releases/download/', sha = 'sha256:' + new Array(65).join('a');
    function pub(v, cambio) { return { tag_name: v, assets: [Object.assign({ name: 'Dockit-Setup-1.10.0.exe', browser_download_url: D + 'v1.10.0/Dockit-Setup-1.10.0.exe', size: 9, digest: sha }, cambio)] }; }
    function el(r) { return A.elegir(r, '1.9.0', 'Dockit', D); }
    t('versiones: compara por número y descarta lo que no es x.y.z', A.masNueva('v1.10.0', '1.9.9') && !A.masNueva('1.9.9', '1.10.0') && !A.masNueva('1.0.0', '1.0.0') && !A.masNueva('2.0.0-beta', '1.0.0') && !A.masNueva('', '1.0.0'));
    t('actualización: toma el instalador de una versión más nueva', el(pub('v1.10.0')) && el(pub('v1.10.0')).version === '1.10.0' && !el(pub('v1.9.0')) && !el(null));
    t('actualización: exige SHA-256, tamaño y que sea del repositorio', !el(pub('v1.10.0', { digest: null })) && !el(pub('v1.10.0', { size: 0 })) && !el(pub('v1.10.0', { browser_download_url: 'https://github.com/otro/b/releases/download/x.exe' })) && !el(pub('v1.10.0', { name: 'otro.exe' })));
    // En pausa no consulta sola; al sacarla, sí. A mano, siempre. ctx de mentira y un GitHub propio.
    var pedidos = 0, git = require('http').createServer(function (q, x) { pedidos++; x.statusCode = 404; x.end(); }), prendida = false, avisar;
    await new Promise(function (si) { git.listen(0, '127.0.0.1', si); });
    process.env.DOCKIT_GITHUB_BASE = 'http://127.0.0.1:' + git.address().port; process.env.DOCKIT_GITHUB_ESPERA = '20';
    var act = A.crear({ version: '1.0.0', log: function () {}, cfg: { DATOS: path.join(dir, 'act'), PRODUCTO: { nombre: 'Dockit', repositorio: 'a/b' } }, config: { get: function () { return { actualizaciones: prendida }; }, alCambiar: function (f) { avisar = f; } } }, true, function () {});
    delete process.env.DOCKIT_GITHUB_BASE; delete process.env.DOCKIT_GITHUB_ESPERA;
    act.vigilar(); await espera(300);
    r = pedidos; await act.buscar(true);
    t('actualizaciones en pausa: no busca sola, pero sí a mano', r === 0 && pedidos === 1 && act.estado().fase === 'aldia', r + ' ' + pedidos);
    act = null; pedidos = 0;
    process.env.DOCKIT_GITHUB_BASE = 'http://127.0.0.1:' + git.address().port;
    act = A.crear({ version: '1.0.0', log: function () {}, cfg: { DATOS: path.join(dir, 'act'), PRODUCTO: { nombre: 'Dockit', repositorio: 'a/b' } }, config: { get: function () { return { actualizaciones: prendida }; }, alCambiar: function (f) { avisar = f; } } }, true, function () {});
    delete process.env.DOCKIT_GITHUB_BASE;
    act.vigilar(); prendida = true; avisar(); avisar(); await espera(300); avisar(); await espera(100);
    git.close();
    t('al sacar la pausa busca, una sola vez', pedidos === 1, String(pedidos));
    j = await api('GET', '/api/instalacion');
    t('desde el código no ofrece actualizar, inicio ni sensores', j.version && j.actualizaciones === null && j.inicio === null && j.sensores === null, JSON.stringify(j));
    r = await Promise.all(['buscar', 'actualizar', 'sensores', 'inicio'].map(function (x) { return api('POST', '/api/instalacion/' + x, { activo: true }); }));
    t('y rechaza los pedidos', r.every(function (x) { return x.error === 'not_installed'; }), JSON.stringify(r));
    t('la instalación no se maneja por WiFi', ['GET /api/instalacion', 'POST /api/instalacion/buscar', 'POST /api/instalacion/actualizar', 'POST /api/instalacion/inicio', 'POST /api/instalacion/sensores'].every(function (x) { x = x.split(' '); return !!require('../server/modules/wifi/permisos').negar(x[0], x[1], { notificaciones: true, energia: true }); }));

    s.hijo.stdin.end();
    await hasta(function () { return s.salio !== null; }, 5000);
    t('sin la app, el servidor termina solo', s.salio === 0, String(s.salio));
  } catch (e) { t('sin errores', false, e.stack); }
  [s, s2].forEach(function (x) { if (x && x.salio === null) x.hijo.kill(); });
  await espera(200);
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  console.log('\n' + ok + ' OK, ' + mal + ' fallas');
  process.exit(mal ? 1 : 0);
})();
