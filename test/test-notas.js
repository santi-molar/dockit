'use strict';
// Pruebas de las notas: las cuentas de web/nucleo/notas.js, sin DOM, y las rutas con el servidor.
var fs = require('fs'), os = require('os'), path = require('path');
var N = require('../web/nucleo/notas'), permisos = require('../server/modules/wifi/permisos'), testSrv = require('./test-server'), ok = 0, mal = 0;
function t(n, c, d) { if (c) { ok++; console.log('  OK   ' + n); } else { mal++; console.log('  FALLA ' + n + (d ? ': ' + d : '')); } }
function medir(s) { return s.length * 0.5; }   // cada letra, medio cuadrado
function lista(n, hechas) { var l = [], i; for (i = 0; i < n; i++) l.push({ id: 'm' + i, t: 'Tarea ' + i, ok: i < (hechas || 0) }); return l; }
var C = { w: 150, h: 152, max: 22, fila: 36 };

// El toque que frena la lista. Con un elemento de mentira: oye lo mismo que uno real.
function freno() {
  var oye = {}, vale = false, r = { scrollTop: 0, addEventListener: function (n, f) { oye[n] = f; } }, corrida = N.frenar(r, function () { return vale; });
  function mueve(y, ms) { r.scrollTop = y; oye.scroll({ timeStamp: ms }); }
  // Si el toque llega a la tarea.
  function toca(ms, entre) { var pasa = true; oye.touchstart({ timeStamp: ms }); if (entre) entre(); oye.touchend({}); oye.click({ stopPropagation: function () { pasa = false; }, preventDefault: function () { } }); return pasa; }
  t('tocar con la lista quieta vale, también recién abierta', toca(10) && toca(60));
  mueve(40, 1000); t('el toque que la frena no vale y el siguiente sí', !toca(1030) && toca(1080));
  mueve(50, 2000); t('ya quieta, vale', toca(2200));
  t('si se seguía moviendo con el dedo apoyado, no vale', !toca(3000, function () { mueve(60, 3010); }) && toca(3060));
  r.scrollTop = 70; t('ni si se movió y el aviso todavía no llegó', !toca(4000)); mueve(71, 4010);
  r.scrollTop = 20; corrida(); oye.scroll({ timeStamp: 5000 }); t('correrla por código no cuenta: se puede tildar enseguida', toca(5010));
  mueve(30, 6000); oye.touchstart({ timeStamp: 6010 }); oye.touchcancel({}); t('deslizar de nuevo no se come el toque que sigue', toca(6300));
  mueve(40, 7000); vale = true; t('«N más» varias veces seguidas vale', toca(7020));
}
function cuentas() {
  var a;
  t('renglones: corta por palabras', N.renglones('aaaa bbbb cccc', 50, 10, medir) === 2 && N.renglones('a\nb\n', 50, 10, medir) === 3);
  t('renglones: una palabra más larga que el papel se parte', N.renglones(new Array(26).join('x'), 50, 10, medir) === 3);
  a = N.ajustar({ k: 'texto', t: 'Hola' }, C, medir); t('un texto corto va con la letra más grande', a.fs === 22);
  a = N.ajustar({ k: 'texto', t: new Array(60).join('palabra ') }, C, medir); t('uno largo baja hasta 14 y se corta', a.fs === 14 && a.lineas === 8, JSON.stringify(a));
  a = N.ajustar({ k: 'lista', items: lista(4) }, C, medir); t('cuatro tareas entran en una mediana, de 36 px como mínimo', a.items.length === 4 && !a.mas);
  a = N.ajustar({ k: 'lista', items: lista(9, 3) }, C, medir);
  t('si no entran, primero las pendientes y se dice cuántas faltan', a.items[0].id === 'm3' && a.items.every(function (m) { return !m.ok; }) && a.items.length + a.mas === 9 && a.items.length * 36 + a.lh <= C.h, JSON.stringify(a));
  a = N.ajustar({ k: 'lista', items: [{ id: 'a', t: new Array(40).join('largo '), ok: false }] }, C, medir); t('siempre se ve al menos una', a.items.length === 1);
  a = N.ajustar({ k: 'lista', items: lista(9, 3) }, C, medir); t('una lista larga trae también las que no se ven, en el mismo orden', a.todas.length === 9 && a.items.every(function (m, i) { return m === a.todas[i]; }) && a.todas.slice(-3).every(function (m) { return m.ok; }));
  a = N.ajustar({ k: 'lista', items: lista(9, 3) }, Object.assign({ quietas: { m1: 1, m8: 2 } }, C), medir); t('una recién tildada o destildada no cambia de lugar', a.todas[0].id === 'm1' && a.todas[8].id === 'm8', a.todas.map(function (m) { return m.id; }).join());
  a = N.ajustar({ k: 'lista', items: lista(3) }, C, medir); t('si entra todo no hay nada para recorrer', !a.mas && !a.todas && !N.ajustar({ k: 'texto', t: 'Hola' }, C, medir).sobra && N.ajustar({ k: 'texto', t: new Array(60).join('palabra ') }, C, medir).sobra);
  t('«N más» no deja asomar medio renglón', N.tapa([36, 72, 108, 144, 180, 216], 150, 18) === 42 && N.tapa([36, 90, 144, 200], 152, 18) === 22 && N.tapa([400, 440], 152, 18) === 22 && N.tapa(null, 152, 18) === 152 - 7 * 18);
  freno();
  t('nada fijo adentro de lo que se desplaza: en la Tab 2 baja a la mitad de cuadros', !/sticky/.test(require('fs').readFileSync(require('path').join(__dirname, '..', 'web', 'styles', 'notas.css'), 'utf8')));
  a = N.lugar({ k: 'texto', s: 2, x: 500, y: -20, g: 0 }); t('una nota no se sale del tablero: quedan 8 px', a.x + a.w === 596 - 8 && a.y === 8, JSON.stringify(a));
  tablero();
  t('dibujo: un punto solo se ve, y la curva pasa por el medio', N.curva('5 6') === 'M5 6L5 6' && N.curva('0 0 10 0 10 10') === 'M0 0Q10 0 10 5L10 10');
  t('dibujo: el centro de la nota es el centro del papel, sin salirse', N.punto(0, 1.46, 180, 146).join() === '500,375' && N.punto(999, -999, 180, 146).join() === '1000,0');
  a = N.hueco([{ k: 'texto', s: 2, x: 0, y: 0 }], 'texto', 0); t('una nueva busca un lugar libre', a.x >= 200 || a.y >= 196, JSON.stringify(a));
}

// En cualquier tablero, tamaño y giro: las esquinas de la nota girada quedan a 8 px o más del borde, y contra un borde, a 8 justos.
function tablero() {
  var bien = true, borde = true, vuelta = true, sigue = true, T = [[596, 342], [628, 342], [596, 388], [628, 388]], n, m, p, a, c, g, s, xs, ys;
  ['texto', 'lista', 'imagen', 'dibujo'].forEach(function (k) {
    for (s = 0; s < 3; s++) for (g = -N.GIRO; g <= N.GIRO; g += 5) T.forEach(function (x) {
      var t0 = { w: x[0], h: x[1] };
      [[0, 0], [1, 1], [0, 1], [.4, .7]].forEach(function (f) {
        n = { k: k, s: s, g: g }; N.ponerParte(n, { x: f[0], y: f[1] });
        p = N.lugar(n, t0); a = g * Math.PI / 180; xs = []; ys = [];
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (e) { var dx = e[0] * p.w / 2, dy = e[1] * p.h / 2; xs.push(p.x + p.w / 2 + dx * Math.cos(a) - dy * Math.sin(a)); ys.push(p.y + p.h / 2 + dx * Math.sin(a) + dy * Math.cos(a)); });
        c = [Math.min.apply(null, xs), Math.min.apply(null, ys), t0.w - Math.max.apply(null, xs), t0.h - Math.max.apply(null, ys)];
        if (c.some(function (v) { return v < 8 - 1e-6; })) bien = false;
        if (f[0] % 1 === 0 && (Math.abs(c[f[0] ? 2 : 0] - 8) > 1e-6 || Math.abs(c[f[1] ? 3 : 1] - 8) > 1e-6)) borde = false;
        m = { k: k, s: s, g: g }; N.poner(m, p.x, p.y, t0);
        if (m.x !== n.x || m.y !== n.y) vuelta = false;
        m = N.parte(n); n.s = (s + 1) % 3; N.ponerParte(n, m);
        if (f[0] % 1 === 0 && (N.parte(n).x !== f[0] || N.parte(n).y !== f[1])) sigue = false;
      });
    });
  });
  t('tablero: ninguna nota girada pasa los 8 px del borde', bien);
  t('tablero: contra un borde quedan 8 px justos, en cualquier medida', borde);
  t('tablero: poner() deshace la cuenta de lugar()', vuelta);
  t('tablero: al cambiar de tamaño sigue contra el mismo borde', sigue);
  n = { k: 'texto', s: 1, g: 0 }; N.poner(n, -500, 9999, N.DE_FABRICA); t('tablero: lo que se arrastra más allá se frena en el borde', n.x === 0 && n.y === N.ALTO - 160);
}

async function servidor() {
  var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dockit-notas-')), base, s, r, v, i, arch = path.join(tmp, 'notas.json');
  async function call(m, p, b) {
    var x = await fetch(base + p, { method: m, headers: Object.assign({ 'X-Dockit': '1' }, b ? { 'Content-Type': 'application/json' } : {}), body: b ? JSON.stringify(b) : undefined });
    return { s: x.status, j: await x.json(), marca: x.headers.get('x-notas') };
  }
  async function abrir() { s = await testSrv.start({ DOCKIT_DATA_DIR: tmp, DOCKIT_MIXER_HELPER: path.join(__dirname, 'mocks', 'mock-mixer.js') }); base = 'http://127.0.0.1:' + testSrv.guard(s.port); }
  function nota(o) { return Object.assign({ id: 'a1', k: 'texto', t: 'Hola', c: 'rosa', s: 1, x: 10, y: 20, g: 3, z: 1 }, o); }
  try {
    await abrir();
    r = await call('POST', '/api/notas/rapida', { id: 'q1', c: 'verde', t: '  - Pan\r\n-\r\n-Yerba ' });
    i = JSON.parse(fs.readFileSync(arch, 'utf8')).notas[0];
    t('nota rápida: con guiones es una lista', r.s === 200 && r.j.ok && r.j.tablet === true && i.k === 'lista' && i.c === 'verde' && i.items.map(function (m) { return m.t; }).join() === 'Pan,Yerba', JSON.stringify(i));
    await call('POST', '/api/notas/rapida', { id: 'q2', c: 'rosa', t: 'Regalo\n- para Ana' });
    r = await call('POST', '/api/notas/rapida', { id: 'q2', c: 'rosa', t: 'Regalo\npara Ana' }); i = JSON.parse(fs.readFileSync(arch, 'utf8')).notas;
    t('nota rápida: reintentar no la repite, y busca un lugar libre', r.s === 200 && i.length === 2 && i[1].k === 'texto' && i[1].t === 'Regalo\npara Ana' && i[1].x >= 178, JSON.stringify(i));
    await call('POST', '/api/notas/rapida', { id: 'q2', c: 'rosa', t: '-' + new Array(150).join('x') }); i = JSON.parse(fs.readFileSync(arch, 'utf8')).notas;
    t('nota rápida: lo que no entra como tarea queda como texto', i[1].k === 'texto' && i[1].t.length === 150);
    for (i of [{ id: 'q3', c: 'rosa', t: ' - \n-' }, { id: 'q3', c: 'rosa', t: new Array(502).join('x') }, { id: 'q3', c: 'no', t: 'x' }, { c: 'rosa', t: 'x' }, []]) { r = await call('POST', '/api/notas/rapida', i); if (r.s !== 400) break; }
    t('nota rápida vacía, larguísima o inválida → 400', r.s === 400 && r.j.notas.length === 2);
    r = await call('GET', '/api/notas/atajo'); t('atajo: de fábrica, Alt + Shift + N', r.j.teclas.join() === 'alt,shift,n' && r.j.estado === 'sinapp', JSON.stringify(r.j));
    for (i of [['ctrl', 'c'], ['n'], ['ctrl', 'alt'], 'x', undefined, ['ctrl', 'alt', 'a', 'b']]) { r = await call('POST', '/api/notas/atajo', { teclas: i }); if (r.s !== 400) break; }
    t('atajo: exige dos modificadores y una tecla', r.s === 400 && r.j.reason, JSON.stringify(i));
    r = await call('POST', '/api/notas/atajo', { teclas: ['f9', 'shift', 'ctrl'] }); t('atajo: se cambia', r.s === 200 && r.j.teclas.join() === 'ctrl,shift,f9');
    r = await call('POST', '/api/notas/atajo', { teclas: null }); i = await call('GET', '/api/config'); t('atajo: se puede sacar', r.s === 200 && r.j.teclas === null && i.j.atajoNota === null);
    for (i of ['q1', 'q2']) await call('POST', '/api/notas/borrar', { id: i });
    r = await call('GET', '/api/notas'); v = r.j.v; t('de fábrica, sin notas', r.s === 200 && !r.j.notas.length && !!v && r.marca === v);
    r = await call('POST', '/api/notas', nota({ x: 9999, g: -90, otro: 1 }));
    t('agregar: queda acotada y sin lo que no corresponde', r.s === 200 && JSON.stringify(r.j.notas) === JSON.stringify([{ id: 'a1', k: 'texto', c: 'rosa', s: 1, x: 528, y: 20, g: -15, z: 1, t: 'Hola' }]), JSON.stringify(r.j));
    r = await call('GET', '/api/meta'); t('toda respuesta lleva la marca nueva (X-Notas)', r.marca && r.marca !== v);
    for (i of [nota({ t: '  ' }), nota({ k: 'otro' }), nota({ c: 'constructor' }), nota({ id: '../x' }), nota({ x: 'a' }), nota({ k: 'lista', items: [{ id: 'm', t: '' }] }), []]) { r = await call('POST', '/api/notas', i); if (r.s !== 400) break; }
    t('una nota vacía o inválida → 400', r.s === 400 && r.j.reason && r.j.notas.length === 1);
    r = await call('POST', '/api/notas', nota({ id: 'l1', k: 'lista', items: [{ id: 'm1', t: 'Pan', ok: false }, { id: 'm1', t: 'Repetida' }, { id: 'm2', t: '' }, { id: 'm3', t: 'Yerba', ok: true }] }));
    t('lista: sin tareas vacías ni repetidas', JSON.stringify(r.j.notas[1].items) === '[{"id":"m1","t":"Pan","ok":false},{"id":"m3","t":"Yerba","ok":true}]');
    r = await call('POST', '/api/notas/tilde', { nota: 'l1', tarea: 'm1', ok: true }); t('tildar', r.s === 200 && r.j.notas[1].items[0].ok);
    r = await call('POST', '/api/notas', nota({ id: 'l1', k: 'lista', items: [{ id: 'm1', t: 'Pan lactal', ok: false }, { id: 'm4', t: 'Queso', ok: true }] }));
    t('escribir en la PC no pierde lo que se tildó en el dispositivo', r.j.notas[1].items[0].ok && r.j.notas[1].items[0].t === 'Pan lactal' && r.j.notas[1].items[1].ok);
    r = await call('POST', '/api/notas/tilde', { nota: 'l1', tarea: 'no', ok: true }); t('tildar una que ya no está → 404', r.s === 404 && r.j.notas.length === 2);
    r = await call('POST', '/api/notas/tilde', { nota: 'l1', tarea: 'm1', ok: 'si' }); t('tilde inválida → 404', r.s === 404);
    r = await call('POST', '/api/notas', nota({ id: 'd1', k: 'dibujo', trazos: ['1 2 3 4', 'M0 0"/><script>', '5', '7 8'] }));
    t('dibujo: solo quedan los trazos válidos', r.s === 200 && JSON.stringify(r.j.notas[2].trazos) === '["1 2 3 4","7 8"]', JSON.stringify(r.j.notas[2]));
    r = await call('POST', '/api/notas', nota({ id: 'd2', k: 'dibujo', trazos: [new Array(5000).join('10 10 ') + '1 1'] })); t('dibujo enorme o sin trazos → 400', r.s === 400);
    var JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
    async function subir(b) { var x = await fetch(base + '/api/notas/imagen', { method: 'POST', headers: { 'X-Dockit': '1' }, body: b }); return { s: x.status, j: await x.json() }; }
    r = await subir(Buffer.from('<svg onload=alert(1)>')); t('subir algo que no es JPEG → 400', r.s === 400);
    r = await subir(Buffer.concat([JPG, Buffer.alloc(1100000)])); t('más de 1 MB → 400', r.s === 400);
    r = await subir(JPG); var img = r.j.img; t('subir una imagen', r.s === 200 && /^[a-f0-9]{16}$/.test(img));
    r = await call('POST', '/api/notas', nota({ id: 'i1', k: 'imagen', t: ' Bariloche ', img: img })); t('nota con imagen', r.s === 200 && r.j.notas[3].img === img && r.j.notas[3].t === 'Bariloche');
    r = await call('POST', '/api/notas', nota({ id: 'i2', k: 'imagen', t: '', img: '0123456789abcdef' })); t('con una imagen que no está → 400', r.s === 400);
    r = await fetch(base + '/api/notas/imagen?h=' + img); t('la imagen se sirve como JPEG y queda en el dispositivo', r.status === 200 && r.headers.get('content-type') === 'image/jpeg' && /immutable/.test(r.headers.get('cache-control')) && Buffer.from(await r.arrayBuffer()).equals(JPG));
    r = await fetch(base + '/api/notas/imagen?h=' + encodeURIComponent('../notas')); t('no se sale de su carpeta', r.status === 404); await r.text();
    await subir(Buffer.concat([JPG, JPG])); t('la que todavía no tiene nota se conserva un rato', fs.readdirSync(path.join(tmp, 'notas')).length === 2);
    function envejecer() { fs.readdirSync(path.join(tmp, 'notas')).forEach(function (f) { fs.utimesSync(path.join(tmp, 'notas', f), 1e9, 1e9); }); }
    for (i = 4; i < N.MAX; i++) await call('POST', '/api/notas', nota({ id: 'n' + i }));
    r = await call('POST', '/api/notas', nota({ id: 'demas' })); t('hasta ' + N.MAX + ' notas', r.s === 409 && r.j.notas.length === N.MAX);
    r = await call('POST', '/api/notas', nota({ t: 'Cambiada' })); t('con el tablero lleno se puede cambiar una', r.s === 200 && r.j.notas[0].t === 'Cambiada');
    r = await call('POST', '/api/notas/borrar', { id: 'n5' }); t('borrar', r.s === 200 && r.j.notas.length === N.MAX - 1);
    v = r.j.v; s.kill(); await abrir(); t('una recién subida no se borra al abrir', fs.readdirSync(path.join(tmp, 'notas')).length === 2);
    s.kill(); envejecer(); await abrir();
    r = await call('GET', '/api/notas'); t('quedan al reiniciar', r.j.v === v);
    t('al abrir se borran las imágenes sin nota', fs.readdirSync(path.join(tmp, 'notas')).join() === img + '.jpg');
    s.kill(); fs.writeFileSync(arch, '{roto "img": "' + img + '"'); await abrir();
    await call('POST', '/api/notas', nota()); t('un archivo roto se guarda aparte antes de pisarlo', fs.readFileSync(arch + '.roto', 'utf8') .indexOf('{roto') === 0 && JSON.parse(fs.readFileSync(arch, 'utf8')).notas.length === 1);
    s.kill(); await abrir(); t('las imágenes que nombra un archivo roto se conservan', fs.existsSync(path.join(tmp, 'notas', img + '.jpg')));
    t('por WiFi se leen y se tildan, pero no se escriben ni se borran', !permisos.negar('GET', '/api/notas', {}) && !permisos.negar('GET', '/api/notas/imagen', {}) && permisos.negar('POST', '/api/notas/imagen', {}) && !permisos.negar('POST', '/api/notas/tilde', {}) && permisos.negar('POST', '/api/notas', {}) && permisos.negar('POST', '/api/notas/borrar', {}) && permisos.negar('POST', '/api/notas/rapida', {}) && permisos.negar('POST', '/api/notas/atajo', {}));
  } finally { if (s) s.kill(); setTimeout(function () { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* lo borra Windows */ } }, 300); }
}
(async function () {
  console.log('Notas');
  cuentas(); await servidor();
  console.log('\n' + ok + ' OK, ' + mal + ' fallas');
  process.exitCode = mal ? 1 : 0;
})().catch(function (e) { console.error(e); process.exit(1); });
