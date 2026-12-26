'use strict';
// Pruebas de web/nucleo/lugares.js y web/pc-lugares.js: la distribución de los widgets de Inicio (sin DOM).
var L = require('../web/pc-lugares.js');
var pass = 0, fail = 0;
function t(n, c) { if (c) { pass++; console.log('  OK   ' + n); } else { fail++; console.log('  FALLA ' + n); } }
function es(n, a, b) { a = JSON.stringify(a); b = JSON.stringify(b); t(n + (a === b ? '' : ' (dio ' + a + ', se esperaba ' + b + ')'), a === b); }
var O = L.original();
function q(r) { return r.e.q.map(function (c) { return (c.a ? 'A ' : 'M ') + c.m.map(function (x) { return x || '-'; }).join('/'); }).join(' | '); }

console.log('Distribución de fábrica');
t('es válida', L.valida(O));
es('Discord abajo a la izquierda (frame 02)', L.caja(1, null), { x: 0, y: 312, w: 528, h: 342 });
es('LoL a la derecha de arriba a la izquierda', L.caja(0, 1), { x: 270, y: 0, w: 258, h: 300 });
es('columna derecha: medio de 297', L.caja(3, 1), { x: 849, y: 312, w: 297, h: 342 });
t('6 accesos arriba, 3 en fila y el reloj grande', L.relojGrande(O) && L.vista(O, []).dir2.h === 167 && L.cuantos(true, false) === 6 && L.cuantos(true, true) === 3 && L.cuantos(false, false) === 4);

var SR = L.vista(O, [], { sinReloj: true });
t('sin reloj: tres filas iguales hasta abajo', SR.dir1.h === 434 && SR.dir2.y === 438 && SR.dir2.y + SR.dir2.h === 654 && L.vista(O, []).dir1.h === 338);

console.log('Con las barras ocultas');
[[{ lateral: true }, 1236, 654], [{ musica: true }, 1146, 758], [{ lateral: true, musica: true }, 1236, 758]].forEach(function (x) {
  var o = x[0], v = L.vista(O, [], o), n = JSON.stringify(o), g;
  t(n + ': los widgets llegan a los bordes', v.pc.x + v.pc.w === x[1] && v.pc.y + v.pc.h === x[2] && v.clima.x === v.dir1.x + v.dir1.w + 12);
  g = v.dir2.y + v.dir2.h;
  t(n + ': tres filas iguales y el reloj debajo', v.dir2.h * 2 + 4 === v.dir1.h && g + 12 <= x[2] - L.RELOJ && g + 15 > x[2] - L.RELOJ);
  o.sinReloj = true; v = L.vista(O, [], o);
  t(n + ': sin reloj, hasta abajo', v.dir2.y + v.dir2.h === x[2]);
});
es('las opciones salen de la configuración', L.opciones({ reloj: 'ninguno', ocultar: { lateral: true, musica: false } }), { sinReloj: true, lateral: true, musica: false });
es('una configuración de antes, sin nada oculto', L.opciones({}), { sinReloj: false, lateral: false, musica: false });

console.log('Cambios');
var r = L.achicar(O, { q: 2, h: 0 }), m = r.e;
es('achicar deja un medio libre', q(r), 'A dir1/- | A dir2/- | M clima/- | A pc/-');
es('no toca la distribución anterior', O, L.original());
es('mover con un ancho cambia los lugares enteros', q(L.mover(m, { q: 2, h: 0 }, { q: 0, h: 0 })), 'M clima/- | A dir2/- | A dir1/- | A pc/-');
es('mover al medio vacío de al lado', q(L.mover(m, { q: 2, h: 0 }, { q: 2, h: 1 })), 'A dir1/- | A dir2/- | M -/clima | A pc/-');
es('mover sobre sí mismo no hace nada', q(L.mover(O, { q: 1, h: 0 }, { q: 1, h: 0 })), q({ e: O }));
r = L.poner(m, { q: 2, h: 1 }, 'lol');
es('poner LoL en el medio libre lo deja fijo', [q(r), r.e.inv], ['A dir1/- | A dir2/- | M clima/lol | A pc/-', { discord: [1, null] }]);
r = L.agrandar(r.e, { q: 2, h: 0 });
es('agrandar saca al de al lado', [q(r), r.afuera], ['A dir1/- | A dir2/- | A clima/- | A pc/-', ['lol']]);
es('quitar un ancho deja dos medios libres', q(L.quitar(O, { q: 3, h: 0 })), 'A dir1/- | A dir2/- | A clima/- | M -/-');
es('el catálogo no ofrece un ancho si hay vecino', L.catalogo(m, { q: 2, h: 0 }), ['pomodoro', 'spotify', 'claude', 'notas', 'discord', 'lol']);
es('ni en el lugar libre de al lado', L.catalogo(m, { q: 2, h: 1 }), ['pomodoro', 'spotify', 'claude', 'notas', 'lol']);

console.log('Discord y LoL');
es('dos que aparecen no comparten lugar', L.moverInvitado(O, 'lol', 1, 0), { choca: 'discord' });
es('LoL a la otra mitad', L.moverInvitado(O, 'lol', 2, 0).e.inv.lol, [2, 0]);
es('Discord siempre va ancho', L.moverInvitado(O, 'discord', 3, 1).e.inv.discord, [3, null]);
r = L.fijar(O, 'lol');
es('fijar LoL: los accesos pasan a la otra mitad', [q(r), r.afuera], ['M dir1/lol | A dir2/- | A clima/- | A pc/-', []]);
es('y vuelve a verse solo al usarlo', L.soloAlUsar(r.e, { q: 0, h: 1 }).e.inv.lol, [0, 1]);
r = L.fijar(L.moverInvitado(O, 'lol', 3, 1).e, 'lol');
es('fijar LoL sobre la PC: queda el simplificado', [q(r), r.afuera], ['A dir1/- | A dir2/- | A clima/- | M pc/lol', []]);
r = L.poner(L.achicar(O, { q: 3, h: 0 }).e, { q: 3, h: 1 }, 'pomodoro');
es('el pomodoro, al lado de la PC simplificada', [q(r), r.afuera], ['A dir1/- | A dir2/- | A clima/- | M pc/pomodoro', []]);
t('esa distribución vale', L.valida(r.e));
r = L.fijar(O, 'discord');
es('fijar Discord reemplaza a los segundos accesos', [q(r), r.afuera], ['A dir1/- | A discord/- | A clima/- | A pc/-', ['dir2']]);
t('sin ellos no hay reloj grande', !L.relojGrande(r.e));
es('mostrarlo de nuevo: el lugar de fábrica', L.invitar(L.sacarInvitado(O, 'lol').e, 'lol').inv.lol, [0, 1]);
es('o el primero libre', L.invitar(L.moverInvitado(L.sacarInvitado(O, 'lol').e, 'discord', 0, null).e, 'lol').inv.lol, [1, 0]);

console.log('Lo que se ve');
var v = L.vista(O, ['discord', 'lol']);
t('Discord tapa los segundos accesos', v.dir2 === null);
t('LoL sobre los accesos: quedan 4 en la otra mitad', v.dir1.medio && v.dir1.x === 0 && v.dir1.w === 258);
v = L.vista(L.moverInvitado(O, 'lol', 2, 0).e, ['lol']);
t('LoL sobre el clima: el clima pasa a la otra mitad', v.clima.medio && v.clima.x === 849 && v.clima.w === 297);
t('cerrados, no cambia nada', L.vista(O, []).clima.w === 606 && !L.vista(O, []).dir1.medio);

console.log('Accesos directos');
function con(q, inv) { return { q: q, inv: inv || {} }; }
function libre() { return { a: 0, m: [null, null] }; }
function cj(b) { return [b.x, b.y, b.w, b.h, b.p.join(' ')]; }
var D = con([libre(), { a: 1, m: ['dir1', null] }, { a: 1, m: ['clima', null] }, { a: 1, m: ['pc', null] }], { discord: [1, null] }), DF = L.fila(D).e;
t('de 6 a 3 en fila, con el reloj grande debajo', !L.relojGrande(D) && L.relojGrande(DF) && L.valida(DF) && L.vista(DF, []).dir1.h === 169);
es('y vuelve a 6', L.fila(DF).e, D);
function celdas(e) { var v = L.vista(e, []), a = v.dir1, b = v.dir2; return [(a.h - 4) / 2, b.h, b.y - a.y - a.h]; }
es('las celdas de 3 en fila miden como las de 6', celdas(O), [167, 167, 4]);
es('y como las de 4', celdas(con([{ a: 0, m: ['dir1', null] }, { a: 1, m: ['dir2', null], t: 1 }, libre(), libre()])), [152, 152, 4]);
es('sola, como las de 6 en ese lugar', [L.vista(DF, []).dir1.h], [(L.vista(D, []).dir1.h - 4) / 2]);
t('la fila solo se ofrece abajo a la izquierda', L.puedeFila(D, { q: 1, h: 0 }) && !L.puedeFila(L.mover(D, { q: 1, h: 0 }, { q: 3, h: 0 }).e, { q: 3, h: 0 }) && !L.puedeFila(O, { q: 0, h: 0 }));
t('al moverla, achicarla o cambiarla deja de ser fila', [L.mover(DF, { q: 1, h: 0 }, { q: 0, h: 0 }), L.achicar(DF, { q: 1, h: 0 }), L.poner(DF, { q: 1, h: 0 }, 'spotify')].every(function (r) { return L.valida(r.e) && r.e.q.every(function (c) { return !c.t; }); }));
t('una fila en otro lugar no vale', !L.valida(con([{ a: 1, m: ['dir1', null], t: 1 }, libre(), libre(), libre()])) && !L.valida(con([libre(), { a: 1, m: ['spotify', null], t: 1 }, libre(), libre()])));
t('el segundo se ofrece con el primero puesto', L.catalogo(con([libre(), libre(), libre(), libre()]), { q: 2, h: 0 }).indexOf('dir2') < 0 && L.catalogo(D, { q: 2, h: 0 }).indexOf('dir2') >= 0);
v = L.vista(con([{ a: 0, m: ['dir1', null] }, { a: 1, m: ['dir2', null] }, libre(), libre()]), []);
es('chico sobre estirado: en L (lienzo, Inicio)', [cj(v.dir1), cj(v.dir2)], [[0, 0, 258, 308, '32 32 8 8'], [0, 312, 528, 342, '8 32 32 32']]);
v = L.vista(con([{ a: 0, m: ['dir2', 'dir1'] }, libre(), libre(), libre()]), []);
es('dos chicos al lado', [cj(v.dir2), cj(v.dir1)], [[0, 0, 262, 300, '32 8 8 32'], [266, 0, 262, 300, '8 32 32 8']]);
v = L.vista(con([{ a: 1, m: ['dir1', null] }, { a: 1, m: ['dir2', null] }, libre(), libre()], { discord: [1, null] }), []);
es('dos estirados, uno sobre el otro', [cj(v.dir1), cj(v.dir2)], [[0, 0, 528, 304, '32 32 8 8'], [0, 308, 528, 346, '8 8 32 32']]);
v = L.vista(con([{ a: 1, m: ['dir1', null] }, { a: 1, m: ['dir2', null] }, libre(), libre()], { discord: [1, null] }), ['discord']);
t('con Discord encima de uno, el otro recupera sus puntas', v.dir2 === null && v.dir1.h === 300 && v.dir1.p.join() === '32,32,32,32');
v = L.vista(con([libre(), { a: 1, m: ['dir1', null], t: 1 }, libre(), { a: 1, m: ['dir2', null] }]), []);
es('una fila al lado de uno más alto', [v.dir1.p, v.dir2.p], [[32, 8, 8, 32], [8, 32, 32, 32]]);
v = L.vista(con([{ a: 0, m: ['dir1', null] }, libre(), libre(), { a: 1, m: ['dir2', null] }]), []);
es('separados, cada uno con sus cuatro puntas', [v.dir1.p, v.dir2.p], [[32, 32, 32, 32], [32, 32, 32, 32]]);
var AP = 'abcdefghijklmn'.split('').map(function (k) { return { id: k, name: k, favorito: k === 'c' }; });
function ids(l) { return l.map(function (a) { return a.id; }).join(''); }
es('sin elegir, los primeros 6 y los 6 que siguen', [ids(L.directos(AP, [], 'dir1')), ids(L.directos(AP, null, 'dir2'))], ['cabdef', 'ghijkl']);
es('elegidos, en su orden y sin los que se borraron', ids(L.directos(AP, ['m', 'zz', 'a'], 'dir1')), 'ma');

console.log('En el celular');
var CO = L.celularOriginal(), cr;
function pg(c) { return c.p.map(function (p) { return p.join('+') || '-'; }).join(' | '); }
t('la de fábrica vale: accesos y resumen', L.celularValido(CO) && pg(CO) === 'dir1+resumen | -');
es('columnas de accesos: solo, con otro, entre tres y dos juntos', [['dir1'], ['dir1', 'pomodoro'], ['spotify', 'dir1', 'claude'], ['dir1', 'dir2'], ['dir1', 'dir2', 'claude']].map(L.columnas), [5, 4, 2, 3, 2]);
es('el resumen mide fijo solo con uno al lado', [L.peso(['resumen'], 'resumen'), L.peso(['dir1', 'resumen'], 'resumen'), L.peso(['dir1', 'resumen', 'claude'], 'resumen'), L.peso(['dir1', 'claude'], 'dir1'), L.peso(['dir1', 'dir2'], 'dir1')], [1, 0, 1, 2, 1]);
cr = L.celQuitar(CO, 'resumen');
es('quitar el resumen deja la pantalla entera para los accesos, y avisa', [pg(cr.c), cr.afuera], ['dir1 | -', ['resumen']]);
es('no toca la anterior', CO, L.celularOriginal());
es('mover sobre otro los intercambia', pg(L.celMover(CO, 'resumen', 'dir1').c), 'resumen+dir1 | -');
es('y a la otra página', pg(L.celMover(CO, 'resumen', 1).c), 'dir1 | resumen');
es('mover al final de la misma', pg(L.celMover(CO, 'dir1', 0).c), 'resumen+dir1 | -');
cr = L.celPoner(L.celPoner(CO, 0, 'claude').c, 0, 'spotify').c;
es('no entran más de 3', pg(cr), 'dir1+resumen+claude | -');
cr = L.celPoner(cr, 'claude', 'pomodoro');
es('cambiar uno por otro', [pg(cr.c), cr.afuera], ['dir1+resumen+pomodoro | -', ['claude']]);
es('el segundo de accesos se ofrece con el primero', [L.celCatalogo(CO).indexOf('dir2') >= 0, L.celCatalogo({ p: [[], []], dir1: [], dir2: [] }).indexOf('dir2') >= 0], [true, false]);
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

console.log('Al azar: 20.000 cambios seguidos');
var e = O, i, p, op, x, malas = 0, azar = 7;
function al(n) { azar = (azar * 16807) % 2147483647; return azar % n; }
for (i = 0; i < 20000; i++) {
  p = { q: al(4), h: 0 }; if (!e.q[p.q].a) p.h = al(2);
  var id = e.q[p.q].m[p.h], inv = Object.keys(e.inv), g = inv[al(inv.length || 1)];
  op = al(10); x = null;
  if (op === 0 && id) { x = { q: al(4), h: 0 }; if (!e.q[x.q].a) x.h = al(2); x = L.mover(e, p, x); }
  else if (op === 1 && id && !e.q[p.q].a && L.puede(id, 'a')) x = L.agrandar(e, p);
  else if (op === 2 && id && e.q[p.q].a && L.puede(id, 'm')) x = L.achicar(e, p);
  else if (op === 3 && id && !al(3)) x = L.quitar(e, p);
  else if (op === 4 || op === 5) { x = L.catalogo(e, p); x = x.length ? L.poner(e, p, x[al(x.length)]) : null; }
  else if (op === 6 && g) x = L.moverInvitado(e, g, al(4), al(2));
  else if (op === 7 && g) x = L.fijar(e, g);
  else if (op === 8 && id && L.W[id].uso) x = L.soloAlUsar(e, p);
  else if (op === 9 && L.puedeFila(e, p)) x = L.fila(e);
  if (!x || x.choca) continue;
  // Lo que ya no está tiene que figurar en "afuera" (salvo al quitar).
  var perdidos = Object.keys(L.W).filter(function (k) { return (L.donde(e, k) || e.inv[k]) && !(L.donde(x.e, k) || x.e.inv[k]); });
  if (!L.valida(x.e) || (op !== 3 && perdidos.sort().join() !== x.afuera.slice().sort().join())) malas++;
  e = x.e;
  L.vista(e, Object.keys(e.inv));
}
es('siempre válida y sin perder widgets sin avisar', malas, 0);

console.log('\n' + pass + ' pasaron, ' + fail + ' fallaron');
process.exit(fail ? 1 : 0);
