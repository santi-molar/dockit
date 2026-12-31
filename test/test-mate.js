'use strict';
// Pruebas del mate (web/nucleo/mate.js) y de sus dibujos (web/assets/mate.js), sin navegador.
//   node test/test-mate.js
var M = require('../web/nucleo/mate'), fs = require('fs'), path = require('path');
var ok = 0, fallas = 0;
function t(n, c, x) { if (c) ok++; else fallas++; console.log((c ? '  OK   ' : '  FALLA ') + n + (c || x === undefined ? '' : ': ' + JSON.stringify(x))); }
var H = 3600000, A = 1000 * H, ventana = { SK: {} };
new Function('window', fs.readFileSync(path.join(__dirname, '../web/assets/mate.js'), 'utf8'))(ventana);
var D = ventana.SK.MATE;
function poses(l) { return l.map(function (p) { return p[0]; }); }
function nuevo(x) { var e = M.nuevo({ ult: A }), k; for (k in x) e[k] = x[k]; return e; }
function dia(m, d, a) { return new Date(a || 2027, m - 1, d, 12); }

// Necesidades
var e = nuevo(), i, l, vistas = {}, r;
t('recién tomado, está tranquilo', M.sigue(e, A + 60000, .1)[0][0] === 'calma' && e.nec === 'bien');
M.sigue(e, A + H + 1, .1); t('a la hora le da sed', e.nec === 'sed' && poses(M.sigue(e, A + H + 2, .1)).join() === 'sed1,sed2');
l = M.tocar(e, A + H + 3); t('un toque le ceba uno', l[0][0] === 'ceba1' && l[l.length - 1][0] === 'rico' && e.nec === 'bien' && e.tot === 1);
t('mientras le ceban, otro toque no cuenta', M.tocar(e, A + H + 4) === null && e.tot === 1);
t('después queda calentito', M.sigue(e, A + H + 5000, .1)[0][0] === 'humo1' && e.que === '');
e = nuevo(); for (i = 0; i < 3; i++) { M.tocar(e, A + i); M.sigue(e, A + i, .1); }
l = M.tocar(e, A + 10); t('después de 3 seguidos dice gracias', l[0][2] === 'gracias' && e.tot === 3, l);
M.sigue(e, A + 11, .1); l = M.tocar(e, A + 11 * 60000); t('y al rato quiere otra vez', l[0][0] === 'ceba1' && e.tot === 4);
e = nuevo({ tot: 5 }); M.tocar(e, A); t('a los 6 se lava la yerba', e.nec === 'lav'); M.sigue(e, A, .1);
l = M.tocar(e, A + 1); t('lavada, el toque la cambia y ceba', l[0][0] === 'cambia1' && l[3][0] === 'ceba1' && e.tot === 1 && e.nec === 'bien');
// Modos
t('de noche duerme, y con música no', M.modoDe(23, false) === 'noche' && M.modoDe(3, false) === 'noche' && M.modoDe(23, true) === 'musica' && M.modoDe(12, false) === 'vida');
e = nuevo(); M.cambiar(e, 'noche'); l = M.sigue(e, A, .1); t('al dormirse, bosteza', l[0][0] === 'bosteza' && l[2][0] === 'acostado1');
t('después cambia de postura, sin bostezar', M.sigue(e, A, .1)[0][0] === 'cabeza1' && M.sigue(e, A, .1)[0][0] === 'globo1');
l = M.tocar(e, A); t('si lo tocan, se despierta un momento', l[0][0] === 'bosteza' && e.tot === 0);
e = nuevo(); M.cambiar(e, 'musica'); l = M.sigue(e, A, .1); t('con música baila y descansa 8 segundos', l.length === 17 && l[16][1] * M.PULSO === 8000 && M.sigue(e, A, .1)[0][0] === 'bombilla1');
// Avisos
e = nuevo(); l = [M.avisar(e, A)[0][0]]; t('si llegan varios juntos, mira una vez', M.avisar(e, A) === null); M.sigue(e, A, .1); l.push(M.avisar(e, A)[0][0]);
t('intercala el periscopio y el distraído', l.join() === 'per1der,chu1der');
e = nuevo(); M.tocar(e, A); t('si le están cebando, no suelta el mate', M.avisar(e, A) === null);
e = nuevo(); M.cambiar(e, 'noche'); e.entra = false; l = M.avisar(e, A); t('dormido, abre un ojo', l[0][0] === 'acostadoOder' && l[1][0] === 'acostado1');
M.avisar(e, A + 5000); t('y lo deja abierto hasta 6 segundos después del último', M.sigue(e, A + 10900, .1)[0][0] === 'acostadoOder' && M.sigue(e, A + 11001, .1)[0][0] === 'acostado1');
t('mira para donde sale el aviso, y disimula para el otro lado con el mismo dibujo', ['izq', 'cen', 'der'].every(function (d) { return poses(M.avisar(nuevo({ mira: 1 }), A, false, d)).join() === ['chu1' + d, 'chu5', 'dis1' + d, 'dis2' + d, 'dis1' + d, 'dis2' + d].join(); }));
t('el lado, por la distancia al medio de la pantalla', [[144, 'der'], [640, 'cen'], [520, 'der'], [748, 'izq'], [560, 'cen'], [1200, 'izq']].every(function (x) { return M.lado(x[0], 640, 143) === x[1]; }));
// Con el pomodoro
t('en qué anda, con el pomodoro', M.modoDe(23, true, 'foco') === 'lee' && M.modoDe(12, false, 'corto') === 'descanso' && M.modoDe(12, true, 'corto') === 'musica' && M.modoDe(23, false, 'corto') === 'descanso' && M.modoDe(12, false, 'pausa') === 'pausa' && M.modoDe(23, false, 'pausa') === 'noche' && M.modoDe(23, false, '') === 'noche');
e = nuevo({ modo: 'lee' }); l = M.sigue(e, A + 9 * H, .1); r = l.reduce(function (n, p) { return n + p[1] * M.PULSO; }, 0);
t('leyendo cambia cada 4 segundos, da vuelta la hoja una vez por minuto y no pide agua', l.slice(0, -1).every(function (p) { return p[1] * M.PULSO === 4000; }) && l[l.length - 1][0] === 'pag' && r > 50000 && r < 65000 && e.nec === 'bien');
M.cambiar(e, 'descanso'); t('en el descanso sí la pide', M.sigue(e, A + 9 * H, .1)[0][0] === 'sed1' && M.sigue(nuevo({ modo: 'descanso' }), A, .1)[1][0] === 'biz1');
e = nuevo({ modo: 'lee' }); t('con un aviso solo levanta la vista', poses(M.avisar(e, A, false, 'izq')).join() === 'avizq,cierra' && M.avisar(nuevo({ modo: 'lee' }), A, true) === null);
t('al terminar el enfoque festeja, y un aviso no lo corta', poses(M.fase(e = nuevo({ modo: 'lee' }), 'foco')).join() === 'cierra,cosq1,cosq2,cosq1,cosq2,cosq1,cosq2,bosteza' && M.avisar(e, A) === null);
t('al terminar el descanso vuelve al libro o, si era el último, festeja', M.fase(nuevo(), 'corto')[2][0] === 'mira' && M.fase(nuevo(), 'corto', true)[0][0] === 'cosq1' && M.fase(nuevo(), 'foco', false, true) === null && M.fase(nuevo({ que: 'atiende' }), 'foco') === null);
t('sin movimiento, queda en una sola pose', ['vida', 'musica', 'noche', 'lee', 'pausa', 'descanso'].every(function (m) { var x = nuevo({ modo: m }); return M.sigue(x, A, .1, true).length === 1; }));
// Ritmo: en calma cambia cada 3 a 6 segundos; ninguna pose dura cero.
e = nuevo(); l = []; for (i = 0; i < 400; i++) l = l.concat(M.sigue(e, A, (i * 37 % 100) / 100)); r = l.filter(function (p) { return p[0] === 'calma'; }).map(function (p) { return p[1] * M.PULSO; });
t('en calma cambia cada 3 a 6 segundos', Math.min.apply(0, r) >= 3000 && Math.max.apply(0, r) <= 6000);
t('come y lo visita el hornero', poses(l).indexOf('biz1') > 0 && poses(l).indexOf('pio1') > 0);
t('ningún paso dura cero', l.every(function (p) { return p[1] > 0 && p[1] % 1 === 0; }));

// Fechas
var F = { cumple: [8, 14], fechas: true };
t('las fechas', [[5, 25, 'mayo'], [6, 20, 'bandera'], [7, 9, 'julio'], [7, 20, 'amigo'], [9, 21, 'primavera'], [11, 10, 'tradicion'], [11, 30, 'mate'], [12, 7, ''], [12, 8, 'navidad'], [12, 26, 'navidad'], [12, 27, ''], [12, 31, 'anio'], [1, 1, 'anio'], [1, 2, ''], [1, 5, 'reyes'], [1, 6, 'reyes'], [1, 7, ''], [8, 14, 'cumple'], [8, 15, '']].every(function (x) { return M.fecha(dia(x[0], x[1]), F) === x[2]; }));
t('apagadas, queda el cumpleaños', M.fecha(dia(12, 25), { cumple: [8, 14], fechas: false }) === '' && M.fecha(dia(8, 14), { cumple: [8, 14], fechas: false }) === 'cumple');
t('el cumpleaños le gana a otra fecha', M.fecha(dia(12, 25), { cumple: [12, 25], fechas: true }) === 'cumple');
F = { cumple: [2, 29], fechas: true }; t('29 de febrero: el 28, solo si no hay 29', M.fecha(dia(2, 28, 2027), F) === 'cumple' && M.fecha(dia(2, 28, 2028), F) === '' && M.fecha(dia(2, 29, 2028), F) === 'cumple');
l = M.tocar(nuevo(), A, true); t('en el cumple, el toque sopla la velita', l[1][0] === 'sopla1' && l[4][2] === 'p2');
// El patio, según la luz
function luz(sale, cae) { var h = []; for (var x = 0; x < 24; x++) h.push({ h: x, d: x >= sale && x < cae ? 1 : 0 }); return { horas: h }; }
t('el patio sigue la luz del clima', M.momento(17, luz(8, 18)) === 'tarde' && M.momento(18, luz(8, 18)) === 'noche' && M.momento(12, luz(8, 18)) === 'dia' && M.momento(17, luz(6, 21)) === 'dia' && M.momento(20, luz(6, 21)) === 'tarde');
t('sin clima, por la hora', M.momento(12) === 'dia' && M.momento(19) === 'tarde' && M.momento(21) === 'noche' && M.momento(6) === 'noche' && M.momento(7) === 'dia');
// La configuración
function con(x) { var c = JSON.parse(JSON.stringify(M.FABRICA)), k; for (k in x) c[k] = x[k]; return M.valido(c); }
t('configuración válida', con({}) && con({ cumple: [2, 29], patio: 'fogon', cuero: 'negro', avisos: false }));
t('configuración inválida', !M.valido(null) && !con({ patio: 'cocina' }) && !con({ cuero: 'azul' }) && !con({ cumple: [2, 30] }) && !con({ cumple: [13, 1] }) && !con({ cumple: [1.5, 1] }) && !con({ cumple: 5 }) && !con({ avisos: 1 }));

// Los dibujos: están todos, y cada uno usa colores que existen
['vida', 'musica', 'noche', 'lee', 'pausa', 'descanso'].forEach(function (m) { for (var k = 0; k < 60; k++) { var x = nuevo({ modo: m, vueltas: k, pose: k, baile: k, entra: true }); poses(M.sigue(x, A, k / 60)).forEach(function (p) { vistas[p] = 1; }); } });
['sed', 'lav'].forEach(function (n) { poses(M.sigue(nuevo({ nec: n }), A, 0)).concat(poses(M.tocar(nuevo({ nec: n }), A))).forEach(function (p) { vistas[p] = 1; }); });
['izq', 'cen', 'der'].forEach(function (d) {
  [{}, { mira: 1 }, { modo: 'lee' }, { modo: 'noche' }, { modo: 'noche', pose: 1 }, { modo: 'noche', pose: 2 }].forEach(function (x) { poses(M.avisar(nuevo(x), A, false, d)).forEach(function (p) { vistas[p] = 1; }); });
});
[M.fase(nuevo(), 'foco'), M.fase(nuevo(), 'corto'), M.tocar(nuevo({ sat: 3 }), A), M.tocar(nuevo(), A, true), M.avisar(nuevo(), A, true), M.sigue(nuevo({ tibio: A + 1 }), A, 0)].forEach(function (l) { poses(l).forEach(function (p) { vistas[p] = 1; }); });
t('cada pose tiene su dibujo (' + Object.keys(vistas).length + ')', Object.keys(vistas).every(function (p) { return !!D.poses[p]; }), Object.keys(vistas).filter(function (p) { return !D.poses[p]; }));
var mal = [], colores = D.colores.split(' ').length;
[false, true].forEach(function (movil) {
  M.PATIOS.forEach(function (p) {
    ['', 'cumple', 'mayo', 'bandera', 'julio', 'amigo', 'primavera', 'tradicion', 'mate', 'navidad', 'anio', 'reyes'].forEach(function (f) {
      Object.keys(D.poses).forEach(function (x) { var g = M.grilla(D, { movil: movil, patio: p, fecha: f, vela: f === 'cumple', pose: x, papel: 'p1' }); if (g.length !== D.W * D.H || g.some(function (c) { return !(c > 0 && c <= colores); })) mal.push([movil, p, f, x].join()); });
    });
  });
});
t('cada cuadro queda completo, en los dos tamaños', !mal.length, mal.slice(0, 5));
t('los colores de cada hora y cada cuero', ['dia', 'tarde', 'noche'].every(function (h) { return M.CUEROS.every(function (c) { return M.colores(D, h, c, '#34d399').every(function (n) { return n >= 0 && n <= 0xffffff; }); }); }));
[[false, [29, 22, 27, 25, 21, 28]], [true, [29, 22, 27, 25, 21, 25]]].forEach(function (x) {
  var r = M.DORMIDO.reduce(function (a, p) { var m = M.marco(D, ['1', '2'].map(function (k) { return M.grilla(D, { movil: x[0], patio: null, pose: p + k }); })); return a.concat(m.w, m.h); }, []);
  t('dormido en la suspensión, sin patio: mide lo del boceto' + (x[0] ? ', en el celular' : ''), r.join() === x[1].join(), r);
});
r = [false, true].map(function (movil) { var m = M.marco(D, ['leeI', 'leeD', 'pag', 'mira', 'mirap'].map(function (p) { return M.grilla(D, { movil: movil, patio: null, pose: p }); })); return [m.w, m.h]; });
t('leyendo en el pomodoro a pantalla completa, sin patio', r.join() === '23,31,23,28', r);
// Dónde va, en cada tamaño: siempre cubre el casillero
function cubre(movil, w, h, grande, pose) { var l = M.lugar(D, movil, w, h, grande, pose); return l.x <= 0 && l.y <= 0 && l.x + D.W * l.u >= w && l.y + D.H * l.u >= h; }
t('el dibujo cubre el casillero, con las barras o sin ellas', ['calma', 'ceba1'].every(function (p) { return [[143, 167], [151, 190]].every(function (x) { return cubre(false, x[0], x[1], false, p); }) && [[294, 342], [310, 388]].every(function (x) { return cubre(false, x[0], x[1], true, p); }) &&
  [[83, 87], [92, 114]].every(function (x) { return cubre(true, x[0], x[1], false, p); }) && [[174, 181], [192, 236]].every(function (x) { return cubre(true, x[0], x[1], true, p); }); }));
r = [M.lugar(D, false, 294, 342, true, 'calma'), M.lugar(D, true, 174, 181, true, 'calma')];
t('el de 2 × 2: cuadraditos de 8 y de 5, con los dibujos de la tablet', r[0].u === 8 && r[0].y === -64 && r[1].u === 5 && r[1].y === -45 && !r[0].movil && !r[1].movil);
r = [M.lugar(D, true, 83, 87, false, 'calma'), M.lugar(D, true, 83, 87, false, 'ceba1')];
t('en el 1 × 1 del celular, al cebar sube la vista', r[1].y - r[0].y === 18 && r[1].x > r[0].x && r[0].movil && M.lugar(D, false, 143, 167, false, 'ceba1').y === M.lugar(D, false, 143, 167, false, 'calma').y);
t('y con los colores apagados', M.apagados([0x34d399, 0xffffff]).join() === [0x29a577, 0xc7c7c7].join());
console.log('\n' + ok + ' OK, ' + fallas + ' fallas');
process.exit(fallas ? 1 : 0);
