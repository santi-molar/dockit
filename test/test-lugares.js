'use strict';
// Pruebas de web/nucleo/lugares.js: lo que queda de la distribución de antes de la cuadrícula, para leer lo guardado (sin DOM).
var L = require('../web/nucleo/lugares.js');
var pass = 0, fail = 0;
function t(n, c) { if (c) { pass++; console.log('  OK   ' + n); } else { fail++; console.log('  FALLA ' + n); } }
function es(n, a, b) { a = JSON.stringify(a); b = JSON.stringify(b); t(n + (a === b ? '' : ' (dio ' + a + ', se esperaba ' + b + ')'), a === b); }
var O = L.original();

console.log('Distribución de fábrica');
t('es válida', L.valida(O));
t('6 accesos arriba, 3 en fila y el reloj grande', L.relojGrande(O) && L.cuantos(true, false) === 6 && L.cuantos(true, true) === 3 && L.cuantos(false) === 4);
es('las opciones salen de la configuración', L.opciones({ ocultar: { lateral: true, musica: false } }), { lateral: true, musica: false });
es('cada dispositivo, las suyas', [false, true].map(function (m) { return L.opciones({ ocultar: { tablet: { lateral: true, musica: false }, celular: { lateral: false, musica: true } } }, m); }), [{ lateral: true, musica: false }, { lateral: false, musica: true }]);
es('una configuración de antes, sin nada oculto', L.opciones({}), { lateral: false, musica: false });

console.log('Accesos directos');
function con(q, inv) { return { q: q, inv: inv || {} }; }
function libre() { return { a: 0, m: [null, null] }; }
t('una fila en otro lugar no vale', !L.valida(con([{ a: 1, m: ['dir1', null], t: 1 }, libre(), libre(), libre()])) && !L.valida(con([libre(), { a: 1, m: ['spotify', null], t: 1 }, libre(), libre()])));
var AP = 'abcdefghijklmn'.split('').map(function (k) { return { id: k, name: k, favorito: k === 'c' }; });
function ids(l) { return l.map(function (a) { return a.id; }).join(''); }

console.log('En el celular');
var CO = L.celularOriginal(), cr;
function pg(c) { return c.p.map(function (p) { return p.join('+') || '-'; }).join(' | '); }
t('la de fábrica vale: accesos y resumen', L.celularValido(CO) && pg(CO) === 'dir1+resumen | -');
es('columnas de accesos: solo, con otro, entre tres y dos juntos', [['dir1'], ['dir1', 'pomodoro'], ['spotify', 'dir1', 'claude'], ['dir1', 'dir2'], ['dir1', 'dir2', 'claude']].map(L.columnas), [5, 4, 2, 3, 2]);
cr = { p: [['dir1', 'claude'], ['dir2']], dir1: [], dir2: [] };
es('sin elegir, el segundo sigue donde termina el primero', [ids(L.directosCelular(AP, cr, 'dir1')), ids(L.directosCelular(AP, cr, 'dir2'))], ['cabdefghijkl', 'mn']);
es('elegidos, en su orden', ids(L.directosCelular(AP, { p: [['dir1'], []], dir1: ['m', 'zz', 'a'], dir2: [] }, 'dir1')), 'ma');
t('no valen: repetidos, desconocidos, 4 en una página u otra forma', [null, [], ['spotify'], { p: [['dir1'], ['dir1']] }, { p: [['pc'], []] }, { p: [['dir1', 'resumen', 'claude', 'spotify'], []] }, { p: [[]] }].every(function (c) { if (c && c.p) { c.dir1 = []; c.dir2 = []; } return !L.celularValido(c); }));

console.log('Distribuciones guardadas que no sirven');
function rota(f) { var e = L.original(); f(e); return !L.valida(e); }
t('nada, o de otra forma', !L.valida(null) && !L.valida({}) && !L.valida({ q: [], inv: {} }));
t('un widget repetido', rota(function (e) { e.q[2].m[0] = 'pc'; }));
t('un widget que no existe', rota(function (e) { e.q[2].m[0] = 'otro'; }) && rota(function (e) { e.q[2].m[0] = 'constructor'; }));
t('un tamaño que no tiene', rota(function (e) { e.q[3].m[0] = 'pomodoro'; }));
t('dos invitados en el mismo lugar', rota(function (e) { e.inv.lol = [1, 0]; }));
t('un ancho con vecino', rota(function (e) { e.q[2].m[1] = 'pc'; e.q[3] = { a: 0, m: [null, null] }; }));

console.log('\n' + pass + ' pasaron, ' + fail + ' fallaron');
process.exit(fail ? 1 : 0);
