'use strict';
// Pruebas de «Se ve como» (server/modules/sistema/cable.js y adb.js): automático, tablet o celular para cada dispositivo por cable, con
// el adb simulado. El que tiene algo elegido entra por un puerto propio; los demás, por el de siempre.
var fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), net = require('net'), cp = require('child_process');
var testSrv = require('./test-server'), cables = require('../server/modules/sistema/cable'), ok = 0, mal = 0;
function t(n, c, d) { if (c) { ok++; console.log('  OK   ' + n); } else { mal++; console.log('  FALLA ' + n + (d === undefined ? '' : ': ' + (typeof d === 'string' ? d : JSON.stringify(d)))); } }
function espera(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
async function hasta(fn, ms) { var fin = Date.now() + ms, v; while (!(v = await fn()) && Date.now() < fin) await espera(50); return v; }

(async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dockit-cable-')), f = path.join(dir, 'adb.txt'), datos = path.join(dir, 'datos'), arch = path.join(datos, 'cable.json'), s, P, r, x, y, a, ocupa, hijo;
  function leer(z) { try { return fs.readFileSync(f + z, 'utf8'); } catch (e) { return ''; } }
  function destino(serie) { var m = new RegExp('^' + serie + ' tcp:' + P + ' tcp:(\\d+)$', 'm').exec(leer('.tuneles')); return m ? +m[1] : 0; }
  // Un pedido como el del dispositivo: entra por `puerto`, pero para él siempre es el 3000 (acá, P).
  function pedir(puerto, ruta, o) {
    o = o || {};
    return new Promise(function (listo) {
      var q = http.request({ host: '127.0.0.1', port: testSrv.guard(puerto), path: ruta, method: o.metodo || 'GET', agent: o.agente, headers: Object.assign({ Host: '127.0.0.1:' + P, 'X-Dockit': '1' }, o.cab) }, function (z) {
        var b = ''; z.on('data', function (c) { b += c; }); z.on('end', function () { var d = null; try { d = JSON.parse(b); } catch (e) { /* no es JSON */ } listo({ s: z.statusCode, f: z.headers['x-formato'], cierra: z.headers.connection === 'close', d: d, reusada: q.reusedSocket }); });
      });
      q.on('error', function () { listo({ s: 0 }); });
      q.end(o.cuerpo ? JSON.stringify(o.cuerpo) : undefined);
    });
  }
  function elegir(serie, formato) { return pedir(P, '/api/dispositivos/formato', { metodo: 'POST', cuerpo: { id: cables.id(serie), formato: formato } }); }
  function canal(puerto, origen) {
    return new Promise(function (listo) {
      var q = http.request({ host: '127.0.0.1', port: testSrv.guard(puerto), path: '/api/control?equipo=tablet', headers: { Host: '127.0.0.1:' + P, Origin: origen, Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==' } });
      q.on('upgrade', function (z, c) { c.destroy(); listo(z.statusCode); }); q.on('response', function (z) { z.resume(); listo(z.statusCode); }); q.on('error', function () { listo(0); });
      q.end();
    });
  }
  async function arrancar() {
    // El puerto no cambia entre un arranque y otro, como el 3000 real: por eso no se usa testSrv.start.
    var env = {}, k, salida = '';
    for (k in process.env) if (!/^(DOCKIT|SPOTIFY|DISCORD)_/.test(k)) env[k] = process.env[k];
    Object.assign(env, { DOCKIT_PORT: String(testSrv.guard(P)), DOCKIT_DATA_DIR: datos, DOCKIT_SIN_ENV: '1', DOCKIT_LANG: 'es', DOCKIT_WARM: '0', DOCKIT_CLAUDE_DIR: path.join(dir, 'claude'), DOCKIT_THERMALS: 'off', DOCKIT_NOTIFICATIONS: 'off', DOCKIT_UPDATES: 'off', DOCKIT_MEDIOS_HELPER: path.join(__dirname, 'mocks', 'mock-medios.js'), DOCKIT_CONTROL_HELPER: path.join(__dirname, 'mocks', 'mock-control.js'),
      DOCKIT_MIXER_HELPER: path.join(__dirname, 'mocks', 'mock-mixer.js'), DOCKIT_BATERIA_HELPER: path.join(__dirname, 'mocks', 'mock-bateria.js'), DOCKIT_ADB: '1', DOCKIT_ADB_HELPER: path.join(__dirname, 'mocks', 'mock-adb.js'), DOCKIT_MOCK_ADB: f });
    hijo = cp.spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: env, stdio: ['ignore', 'pipe', 'inherit'] });
    hijo.stdout.on('data', function (c) { salida += c; });
    if (!await hasta(function () { return salida.indexOf('Dockit escuchando') >= 0; }, 10000)) throw new Error('no arrancó: ' + salida);
  }
  function parar() { return new Promise(function (listo) { if (!hijo) return listo(); hijo.on('exit', listo); hijo.kill(); hijo = null; }); }
  async function vistos() { return hasta(async function () { var d = (await pedir(P, '/api/dispositivos')).d; return d && d.usb.length && d.usb.every(function (u) { return u.tunel; }) && d.usb; }, 8000); }

  try {
    P = await testSrv.freePort();
    fs.mkdirSync(datos);
    fs.writeFileSync(path.join(datos, 'config.json'), '{"idioma":"es"}');   // de una versión anterior: sin nada de esto
    fs.writeFileSync(f, 'TAB device model:Lenovo\nCEL device model:Pixel\n');
    await arrancar();
    r = await vistos();
    t('sin elegir nada, los dos quedan en automático', r && r.length === 2 && r.every(function (u) { return u.formato === 'auto'; }), r);
    t('automático: el túnel es el de siempre, y una sola orden', leer('.ordenes').split('\n').filter(Boolean).sort().join('|') === 'CEL tcp:' + P + ' tcp:' + P + '|TAB tcp:' + P + ' tcp:' + P, leer('.ordenes'));
    a = new http.Agent({ keepAlive: true }); r = await pedir(P, '/api/interfaz', { agente: a }); a.destroy();   // Node 18, sin esto, pide cerrar
    t('automático: responde igual, sin cerrar la conexión, y no guarda nada', r.s === 200 && r.f === 'auto' && !r.cierra && !fs.existsSync(arch), r);

    // Elegir.
    a = new http.Agent({ keepAlive: true, maxSockets: 1 });
    await pedir(P, '/api/interfaz', { agente: a });
    r = await elegir('TAB', 'tablet');
    t('elegir tablet: la página lo ve enseguida', r.s === 200 && r.d.usb[0].formato === 'tablet' && r.d.usb[1].formato === 'auto', r);
    x = await hasta(function () { var d = destino('TAB'); return d && d !== P && d; }, 5000);
    t('elegir tablet: su túnel va a un puerto propio, y el otro no se toca', x && destino('CEL') === P, leer('.tuneles'));
    await vistos();
    await hasta(async function () { return (await pedir(P, '/api/interfaz')).f === 'auto'; }, 5000);   // el simulador anota el túnel antes de que Dockit sepa que quedó hecho
    r = await pedir(x, '/api/interfaz'); y = await pedir(P, '/api/interfaz');
    t('por su puerto le llega «tablet»; por el de siempre, «auto»', r.s === 200 && r.f === 'tablet' && y.f === 'auto', [r.f, y.f]);
    r = await pedir(P, '/api/interfaz', { agente: a }); y = await pedir(P, '/api/interfaz', { agente: a });
    t('la conexión que ya estaba abierta se cierra, así el dispositivo vuelve a entrar', r.reusada && r.cierra && !y.reusada && !y.cierra, [r, y]);
    a.destroy();

    // Los mismos controles que el puerto de siempre.
    t('puerto propio: rechaza otro Host', (await pedir(x, '/api/interfaz', { cab: { Host: 'otro.com' } })).s === 403);
    t('puerto propio: rechaza otro origen', (await pedir(x, '/api/interfaz', { cab: { Origin: 'http://otro.com' } })).s === 403);
    t('puerto propio: exige la cabecera propia', (await pedir(x, '/api/dispositivos/formato', { metodo: 'POST', cab: { 'X-Dockit': '0' } })).s === 403);
    r = Object.values(os.networkInterfaces()).flat().filter(function (i) { return i.family === 'IPv4' && !i.internal; }).map(function (i) { return i.address; })[0];
    if (r) t('puerto propio: no se ve desde la red', await new Promise(function (listo) { var c = net.connect(x, r); c.on('connect', function () { c.destroy(); listo(false); }); c.on('error', function () { listo(true); }); setTimeout(function () { c.destroy(); listo(true); }, 2000); }));
    r = [await canal(x, 'http://127.0.0.1:' + P), await canal(x, 'http://otro.com'), await canal(x, '')];
    t('control remoto por el puerto propio: entra, y con otro origen no', r.join() === '101,403,403', r);

    // Dos distintos, cambiar, y lo que no vale.
    await elegir('CEL', 'celular');
    y = await hasta(function () { var d = destino('CEL'); return d && d !== P && d; }, 5000);
    t('dos dispositivos con elecciones distintas', y && y !== x && (await pedir(x, '/api/interfaz')).f === 'tablet' && (await pedir(y, '/api/interfaz')).f === 'celular', [x, y]);
    r = await elegir('TAB', 'celular'); await vistos();
    t('cambiar de tablet a celular: el mismo puerto, otra respuesta', destino('TAB') === x && (await pedir(x, '/api/interfaz')).f === 'celular');
    await elegir('TAB', 'tablet');
    t('un formato que no existe o un dispositivo que no está', (await elegir('TAB', 'constructor')).s === 400 && (await elegir('NADIE', 'tablet')).s === 409);
    t('no se guarda el número de serie', !/TAB|CEL/.test(fs.readFileSync(arch, 'utf8')), fs.readFileSync(arch, 'utf8'));
    r = require('../server/modules/wifi/permisos').negar('POST', '/api/dispositivos/formato', { notificaciones: true, energia: true, control: true, claude: true });
    t('la ruta no se habilita por WiFi', !!r);

    // Reinicio: el túnel que ya estaba sigue sirviendo, con el mismo puerto.
    await parar(); fs.writeFileSync(f + '.ordenes', '');
    await arrancar();
    r = await pedir(x, '/api/interfaz');
    t('al reiniciar Dockit, el mismo puerto contesta enseguida', r.s === 200 && r.f === 'tablet', r);
    await vistos();
    t('y no hace falta rehacer ningún túnel', destino('TAB') === x && destino('CEL') === y && leer('.ordenes') === '', leer('.ordenes'));
    // Con su puerto tomado por otro programa, usa otro.
    await parar();
    ocupa = net.createServer(); await new Promise(function (l) { ocupa.listen(x, '127.0.0.1', l); });
    await arrancar();
    r = await hasta(function () { var d = destino('TAB'); return d !== x && d !== P && d; }, 6000);
    t('si otro programa tomó su puerto, pasa a uno nuevo', r && (await pedir(r, '/api/interfaz')).f === 'tablet' && fs.readFileSync(arch, 'utf8').indexOf(String(r)) > 0, r);
    ocupa.close(); x = r; await vistos();

    // Volver a automático.
    r = await elegir('TAB', 'auto');
    await hasta(function () { return destino('TAB') === P; }, 5000); await vistos();
    t('volver a automático: el túnel de siempre', r.d.usb[0].formato === 'auto' && destino('TAB') === P && destino('CEL') === y);
    t('volver a automático: se le dice, para que olvide lo guardado', (await pedir(P, '/api/interfaz')).f === 'auto');
    t('volver a automático: su puerto se cierra', await hasta(async function () { return (await pedir(x, '/api/interfaz')).s === 0; }, 3000));
    await elegir('CEL', 'auto'); await hasta(function () { return destino('CEL') === P; }, 5000);
    t('sin nada elegido no queda nada guardado', !fs.existsSync(arch));

    // El túnel propio falla: nunca sin conexión.
    fs.writeFileSync(f, 'NOPROPIO device model:Rara\n');
    await hasta(async function () { var d = (await pedir(P, '/api/dispositivos')).d; return d.usb.length === 1 && d.usb[0].tunel; }, 13000);
    await elegir('NOPROPIO', 'tablet'); await espera(1500);
    r = (await pedir(P, '/api/dispositivos')).d.usb[0];
    t('si falla el túnel propio, queda con el de siempre', r.tunel === true && !r.fallo && destino('NOPROPIO') === P && r.formato === 'tablet', r);
    t('y mientras tanto no se le dice que se olvide', (await pedir(P, '/api/interfaz')).f === undefined);

    // Con el número de conexión que da el adb real, no se vuelve a preguntar por el túnel en cada vuelta; elegir se nota igual enseguida.
    await elegir('NOPROPIO', 'auto'); fs.writeFileSync(f, 'VIA device model:Real transport_id:7\n');
    await hasta(async function () { var d = (await pedir(P, '/api/dispositivos')).d; return d && d.usb.length === 1 && d.usb[0].nombre === 'Real' && d.usb[0].tunel; }, 13000);
    await elegir('VIA', 'tablet');
    r = await hasta(function () { var d = destino('VIA'); return d !== P && d; }, 4000); await vistos();
    t('misma conexión: elegir cambia el túnel enseguida', r && (await pedir(r, '/api/interfaz')).f === 'tablet', r);
    await elegir('VIA', 'auto');
    t('misma conexión: volver a automático, también', await hasta(function () { return destino('VIA') === P; }, 4000));
    fs.writeFileSync(arch, '{"zz":{"formato":"tablet"},"aaaaaaaaaaaa":{"formato":"x"},"bbbbbbbbbbbb":{"formato":"tablet","puerto":80},"cccccccccccc":null}');
    r = cables.crear(arch, function () {}, function () {});
    t('un archivo dañado no molesta', r.hay() === true && r.formato('TAB') === 'auto');
    await parar();

    // No se puede abrir ningún puerto.
    x = net.createServer; fs.rmSync(arch, { force: true });
    net.createServer = function () { var z = new (require('events'))(); z.listen = function () { setImmediate(function () { z.emit('error', new Error('no se puede')); }); }; z.close = function () {}; return z; };
    a = []; r = cables.crear(arch, function () {}, function () { a.push([].join.call(arguments, ' ')); });
    r.elegir('TAB', 'tablet');
    y = [await new Promise(function (l) { r.puerto('TAB', l); }), await new Promise(function (l) { r.puerto('TAB', l); })];
    net.createServer = x;
    t('si no se puede abrir un puerto, va por el de siempre y se anota una vez', y.join() === '0,0' && a.length === 1 && r.formato('TAB') === 'tablet', [y, a]);
    t('y cuando se puede, se abre', await new Promise(function (l) { r.puerto('TAB', l); }) > 0);
  } catch (e) { mal++; console.log('  FALLA ' + e.stack); }
  await parar();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  console.log('\n' + ok + ' OK, ' + mal + ' fallas');
  process.exit(mal ? 1 : 0);
})();
