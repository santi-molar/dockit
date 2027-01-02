'use strict';
// Pruebas de la batería: cómo se leen y se nombran los dispositivos, sin tocar los de esta PC, y las rutas con el servidor y el simulador.
var fs = require('fs'), os = require('os'), path = require('path');
var L = require('../server/modules/bateria/leer'), permisos = require('../server/modules/wifi/permisos'), testSrv = require('./test-server'), ok = 0, mal = 0;
function t(n, c, d) { if (c) { ok++; console.log('  OK   ' + n); } else { mal++; console.log('  FALLA ' + n + (d === undefined ? '' : ': ' + JSON.stringify(d))); } }
function nodo(o) { return [o.g || 'EQUIPO', o.k, o.clase || '', o.con === undefined ? '1' : o.con, o.p === undefined ? '' : o.p, o.tipo || '', o.n || ''].join('\t'); }
function hc(l) { return { devices: l.map(function (x, i) { return { device: x.n, id_vendor: '0x03f0', id_product: '0x000' + i, battery: { status: 'BATTERY_' + (x.e || 'AVAILABLE'), level: x.p } }; }) }; }

function cuentas() {
  var a;
  t('nombre: sin «Wireless» ni «Hands-Free AG»', L.limpiar('HyperX Cloud II Wireless') === 'HyperX Cloud II' && L.limpiar('CMF Buds Hands-Free AG') === 'CMF Buds' && L.limpiar('Xbox Wireless Controller') === 'Xbox Controller');
  t('nombre: el del receptor no sirve, va el tipo', L.limpiar('Nearlink Mouse Dongle') === '' && L.porNombre('Nearlink Mouse Dongle') === 'mouse' && L.limpiar('USB Receiver') === '');
  t('tipo por el nombre', ['CMF Buds', 'MX Keys', 'Xbox Wireless Controller', 'HyperX Cloud II', 'BOOM 3'].map(L.porNombre).join() === 'buds,teclado,joystick,auriculares,');
  t('tipo por la clase Bluetooth', [0x240404, 0x240418, 0x240414, 0x002540, 0x002580, 0x002508, 0x5a020c].map(L.porClase).join() === 'auriculares,auriculares,,teclado,mouse,joystick,');
  a = L.deBluetooth([nodo({ k: 'a', n: 'CMF Buds', con: '0', p: 50, tipo: 2360324 }), nodo({ g: 'BTHENUM', k: 'a', n: 'CMF Buds Hands-Free AG', con: '1', p: 60 }), nodo({ g: 'BTHENUM', k: 'a', n: 'Spp6', con: '0' }),
    nodo({ k: 'b', n: 'Parlante' }), nodo({ k: 'c', n: 'Cosa', p: 30, con: '0' }), nodo({ g: 'HID', k: 'c', clase: 'Mouse' }), nodo({ g: 'HID', k: 'd', clase: 'Keyboard' }), 'basura', nodo({ k: 'e', n: 'Roto', p: 255 })].join('\r\n'));
  t('Bluetooth: varias veces el mismo es uno solo, y sin batería no está', a.length === 2 && a[0].n === 'CMF Buds' && a[0].p === 50 && a[0].on && a[0].t === 'buds', a);
  t('Bluetooth: guarda la batería aunque esté apagado, y el tipo sale de sus partes', a[1].on === false && a[1].p === 30 && a[1].t === 'mouse', a);
  a = L.deAuriculares(JSON.stringify(hc([{ n: 'HyperX Cloud II Wireless', p: 13 }, { n: 'Otro', p: -1, e: 'CHARGING' }, { n: 'Lejos', p: 40, e: 'UNAVAILABLE' }])));
  t('auriculares con receptor: prendidos, cargando y apagados', a.length === 3 && a[0].p === 13 && a[0].on && !a[0].c && a[1].on && a[1].c && a[1].p === null && !a[2].on && a[2].p === null, a);
  a = L.deReceptores(['RECEPTOR\t373b:10c9\t\t1\t40\t0\tNearlink Mouse Dongle', 'RECEPTOR\t373b:10c9\t\t1\t41\t0\tNearlink Mouse Dongle', 'RECEPTOR\t3554:f58a\t\t0\t\t0\tVXE R1', 'RECEPTOR\t3554:f58b\t\t1\t255\t0\tX', nodo({ k: 'a', p: 5 })].join('\r\n'));
  t('mouse con receptor: su porcentaje, una vez cada uno, y apagado si no contesta', a.length === 3 && a[0].on && a[0].p === 40 && a[0].n === '' && a[0].t === 'mouse' && !a[0].c && !a[1].on && a[1].p === null && !a[2].on, a);
  t('mouse con receptor: no se mezcla con lo de Bluetooth', L.deBluetooth('RECEPTOR\t373b:10c9\t\t1\t40\t0\tNearlink').length === 0);
  a = L.deSistema(['SISTEMA\taa:bb:cc:11:22:33\tauriculares\t1\t64\t0\tGalaxy Buds2', 'SISTEMA\t4082-ab\tmouse\t1\t70\t1\tMX Master 3', 'SISTEMA\tx\t\t1\t\t0\tSin porcentaje', 'SISTEMA\ty\t\t1\t30\t0\tXbox Wireless Controller'].join('\n'));
  t('Linux: lo que conoce el sistema, con su tipo', a.map(function (x) { return x.n + ':' + x.t + ':' + x.p + ':' + x.c; }).join() === 'Galaxy Buds2:buds:64:false,MX Master 3:mouse:70:true,Xbox Controller:joystick:30:false' && a[0].id !== a[1].id && /^b-/.test(a[0].id), a);
  t('auriculares: una salida rota no rompe nada', L.deAuriculares('').length === 0 && L.deAuriculares('{"devices":3}').length === 0 && L.deAuriculares('null').length === 0);
}

async function servidor() {
  var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dockit-bateria-')), base, s, falta = '', r, id, h, i, mil = path.join(tmp, 'bateria.json');
  async function call(m, p, b) { var x = await fetch(base + p, { method: m, headers: Object.assign({ 'X-Dockit': '1' }, b ? { 'Content-Type': 'application/json' } : {}), body: b ? JSON.stringify(b) : undefined }); return { s: x.status, j: await x.json() }; }
  function hay(x) { fs.writeFileSync(path.join(tmp, 'bateria-mock.json'), JSON.stringify(x)); }
  function lecturas() { try { return fs.readFileSync(path.join(tmp, 'bateria-mock.n'), 'utf8').length; } catch (e) { return 0; } }
  // Otra lectura: el servidor nuevo empieza sin nada leído, como al reiniciar la PC.
  async function abrir() { if (s) s.kill(); s = await testSrv.start({ DOCKIT_DATA_DIR: tmp, DOCKIT_BATERIA_FALTA: falta, DOCKIT_MIXER_HELPER: path.join(__dirname, 'mocks', 'mock-mixer.js') }); base = 'http://127.0.0.1:' + testSrv.guard(s.port); }
  async function con(p, e) { hay({ bluetooth: [nodo({ k: 'a', n: 'MX Master 3S', p: p, con: e === undefined ? '1' : e }), nodo({ k: 'b', n: 'Teclado Wireless', p: 50 })], auriculares: hc([{ n: 'HyperX Cloud II Wireless', p: 80 }]) }); await abrir(); return (await call('GET', '/api/bateria')).j; }
  try {
    hay({}); await abrir();
    r = await call('GET', '/api/bateria'); t('sin el widget no se lee nada', r.s === 200 && !r.j.puesto && !r.j.l.length && lecturas() === 0, r.j);
    r = await call('GET', '/api/bateria/dispositivos'); t('tampoco desde /pc', r.s === 200 && !r.j.l.length && lecturas() === 0);
    r = await call('POST', '/api/config', { interfaz: { inicio: { celular: { grande: false, normal: [[], [{ id: 'bateria', f: 0, c: 0, z: 'h' }]], grandes: null } } } }); t('el 1 × 2 se guarda en el celular', r.s === 200);
    r = await call('GET', '/api/bateria'); t('con el widget en el celular alcanza; sin dispositivos no es «ninguno elegido»', r.j.puesto && !r.j.ninguno && lecturas() === 1, r.j);
    r = await con(40);
    t('primero el que menos tiene, con el nombre limpio', r.l.map(function (x) { return x.n + x.p; }).join() === 'MX Master 3S40,Teclado50,HyperX Cloud II80', r);
    await Promise.all([call('GET', '/api/bateria'), call('GET', '/api/bateria'), call('GET', '/api/bateria/dispositivos')]);
    t('una sola lectura para todos, cada 5 minutos', lecturas() === 2, lecturas());
    id = r.l[0].id; h = r.l[2].id; i = r.v;
    r = (await call('GET', '/api/pc/stats')).j; t('el estado de la PC lleva la versión', r.bateria === i, [r.bateria, i]);
    r = await con(15); i = r.l[0].ev; t('al bajar a 20 % queda para avisar', r.l[0].p === 15 && i > 0 && !r.l[1].ev);
    r = await con(12); t('una sola vez, también si se reinicia', r.l[0].ev === i);
    r = await con(25); r = await con(18); t('sin pasar de 30 %, no vuelve a avisar', r.l[0].ev === i);
    r = await con(18, '0'); t('uno apagado desaparece', r.l.length === 2 && r.l[0].n === 'Teclado', r);
    r = (await call('GET', '/api/bateria/dispositivos')).j; t('pero en /pc queda, al final', r.l.length === 3 && r.l[2].id === id && r.l[2].p === null && r.l[2].si, r);
    falta = '300'; r = await con(18, '0'); i = r.v; hay({ bluetooth: [nodo({ k: 'a', n: 'MX Master 3S', p: 18 })] });
    for (r = 0; r < 40 && (await call('GET', '/api/pc/stats')).j.bateria === i; r++) await new Promise(function (f) { setTimeout(f, 100); });
    r = (await call('GET', '/api/bateria')).j; t('al prenderlo aparece solo, con el estado de la PC', r.v > i && r.l.length === 1 && r.l[0].p === 18, r); falta = '';
    await con(60); r = await con(20); t('después de cargarlo, sí', r.l[0].ev > i);
    r = await call('POST', '/api/bateria/dispositivos', { id: id, nombre: '  El del trabajo que uso siempre  ' }); t('otro nombre, de hasta 24 letras', r.s === 200 && r.j.l.some(function (x) { return x.n === 'El del trabajo que uso s'; }), r.j);
    r = await call('POST', '/api/bateria/dispositivos', { id: id, nombre: '' }); t('vacío, vuelve el del sistema', r.j.l.some(function (x) { return x.n === 'MX Master 3S'; }));
    r = await call('POST', '/api/bateria/dispositivos', { id: h, si: false }); i = (await call('GET', '/api/bateria')).j; t('uno que no se muestra', r.j.l.length === 3 && i.l.length === 2 && !i.ninguno);
    for (r of i.l) await call('POST', '/api/bateria/dispositivos', { id: r.id, si: false });
    r = (await call('GET', '/api/bateria')).j; t('todos sin elegir: «Ninguno elegido»', r.ninguno && !r.l.length);
    r = await Promise.all([{ id: 'x' }, { id: id, si: 1 }, { id: id, nombre: 3 }, { id: 'b-000000000000', si: true }, null].map(function (b) { return call('POST', '/api/bateria/dispositivos', b || {}); })); t('lo que no vale, 400', r.every(function (x) { return x.s === 400; }));
    fs.writeFileSync(mil, '{roto'); r = await con(50); t('con el archivo roto se empieza de nuevo', r.l.length === 3);
    t('por WiFi se lee, y no se configura', permisos.negar('GET', '/api/bateria', {}) === null && !!permisos.negar('POST', '/api/bateria/dispositivos', { control: true }) && !!permisos.negar('GET', '/api/bateria/dispositivos', {}));
  } finally { if (s) s.kill(); setTimeout(function () { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* en uso */ } }, 300); }
}
cuentas();
servidor().catch(function (e) { mal++; console.log('  FALLA ' + e.stack); }).then(function () { console.log('\nBatería: ' + ok + ' bien, ' + mal + ' mal'); process.exitCode = mal ? 1 : 0; });
