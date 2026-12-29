'use strict';
// Pruebas de web/nucleo/cuadricula.js: Inicio como cuadrícula en la tablet y en el celular, y el paso desde lo de antes (sin DOM).
// También web/pc-cuadricula.js: organizarla desde la PC.
var Q = require('../web/nucleo/cuadricula'), L = require('../web/nucleo/lugares.js'), G = require('../web/pc-cuadricula.js');
var pass = 0, fail = 0;
function t(n, c) { if (c) { pass++; console.log('  OK   ' + n); } else { fail++; console.log('  FALLA ' + n); } }
function es(n, a, b) { a = JSON.stringify(a); b = JSON.stringify(b); t(n + (a === b ? '' : ' (dio ' + a + ', se esperaba ' + b + ')'), a === b); }
function lista(n) { var l = [], i; for (i = 1; i <= n; i++) l.push({ id: 'p' + i, name: 'P' + i, favorito: false }); return l; }
// Un dibujo de la cuadrícula: una letra por widget, el número de cada acceso y '.' para lo libre.
function dibujo(l) {
  var m = [[], [], [], []], f, c;
  for (f = 0; f < 4; f++) for (c = 0; c < 8; c++) m[f][c] = '.';
  l.forEach(function (x) { var s = Q.tamanos(x.id)[x.z], a, b; for (a = 0; a < s[0]; a++) for (b = 0; b < s[1]; b++) m[x.f + a][x.c + b] = Q.esAcceso(x.id) ? parseInt(x.id.slice(3), 10).toString(36) : x.id.charAt(0).toUpperCase(); });
  return m.map(function (r) { return r.join(''); }).join(' ');
}
var A = lista(20), F = L.original();
delete F.inv.lol;
function libre() { return { a: 0, m: [null, null] }; }
function ancho(id, f) { var r = { a: 1, m: [id, null] }; if (f) r.t = 1; return r; }
function de(q, dir, reloj, l) { return Q.de({ lugares: { q: q, inv: {} }, directos: dir || { dir1: [], dir2: [] }, reloj: reloj || 'clasico' }, l || A); }

console.log('De fábrica');
var O = Q.original(A);
es('12 accesos, reloj, clima y PC', dibujo(O), '1234CCCC 5678CCCC 9abcPdNN RRRRefNN');
t('es válida', Q.valida(O));
es('quien nunca tocó Inicio recibe esa', Q.de({ lugares: null, directos: { dir1: [], dir2: [] }, reloj: 'clasico' }, A), O);
es('y sin reloj si lo había sacado', dibujo(Q.de({ lugares: null, directos: { dir1: [], dir2: [] }, reloj: 'ninguno' }, A)), '1234CCCC 5678CCCC 9abcPdNN ....efNN');
es('con pocos accesos quedan lugares libres', dibujo(Q.original(lista(5))), '1234CCCC 5...CCCC ....P.NN RRRR..NN');

console.log('Lo que había antes');
es('6 y 3 elegidos: conservan sus columnas', dibujo(Q.de({ lugares: F, directos: { dir1: ['p9', 'p8', 'p7', 'p6', 'p5', 'p4'], dir2: ['p1', 'p2', 'p3'] }, reloj: 'gordo' }, A)), '987.CCCC 654.CCCC 123.P... RRRR....');
es('sin elegir: llenan la zona', dibujo(de(F.q)), '1234CCCC 5678CCCC 9abcP... RRRR....');
var suya = [{ a: 0, m: [null, 'notas'] }, { a: 0, m: ['pc', 'claude'] }, ancho('clima'), ancho('dir1')];
es('medios, un lugar libre y el reloj en él', dibujo(de(suya)), 'RRNNCCCC RRNNCCCC P.CC1234 ..CC5678');
es('sin reloj, el lugar sigue libre', dibujo(de(suya, null, 'ninguno')), '..NNCCCC ..NNCCCC P.CC1234 ..CC5678');
es('6 elegidos: el reloj, al lado de la PC', dibujo(de([ancho('dir1'), ancho('spotify'), ancho('clima'), ancho('pc')], { dir1: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'], dir2: [] })), '123.CCCC 456.CCCC SSSSP... SSSSRRRR');
es('donde estaba la PC grande entra el reloj', dibujo(de([ancho('dir1'), ancho('dir2'), ancho('clima'), ancho('pc')])), '1234CCCC 5678CCCC 9abcP... defgRRRR');
es('uno repetido o borrado no se repite ni deja hueco', dibujo(de([ancho('dir1'), ancho('dir2', 1), ancho('clima'), ancho('pc')], { dir1: ['p3', 'no-esta', 'p1'], dir2: ['p1', 'p2'] })), '31..CCCC ....CCCC 2...P... RRRR....');
var AB = [ancho('dir1'), ancho('dir2', 1), ancho('clima'), ancho('pc')];
es('los elegidos de uno no los toma el que va por defecto', dibujo(de(AB, { dir1: [], dir2: ['p1', 'p2', 'p9'] })), '3456CCCC 78abCCCC 129.P... RRRR....');
es('si se borraron todos los elegidos, los primeros', dibujo(de(AB, { dir1: ['no-esta'], dir2: [] })), '1234CCCC 5678CCCC 9abcP... RRRR....');
t('siempre da algo válido, también sin la lista de accesos', [F.q, suya, [libre(), libre(), libre(), libre()], [{ a: 0, m: ['dir2', 'dir1'] }, ancho('discord'), { a: 0, m: [null, 'pomodoro'] }, ancho('notas')]].every(function (q) {
  return Q.valida(de(q)) && Q.valida(de(q, null, null, [])) && Q.valida(de(q, { dir1: ['p1', 'p2'], dir2: ['p2', 'p3'] }));
}));
es('los widgets no dependen de la lista', de(suya, null, null, []).map(function (x) { return x.id; }), ['notas', 'pc', 'claude', 'clima', 'reloj']);
es('una distribución de la cuadrícula gana', Q.de({ inicio: { tablet: [{ id: 'pomodoro', f: 1, c: 3, z: 'm' }] }, lugares: F, reloj: 'gordo' }, A).length, 1);

console.log('Validación');
[['dos encimados', [{ id: 'spotify', f: 0, c: 0, z: 'm' }, { id: 'a:x', f: 1, c: 1, z: 'u' }]], ['afuera por la derecha', [{ id: 'spotify', f: 0, c: 5, z: 'a' }]], ['afuera por abajo', [{ id: 'spotify', f: 3, c: 0, z: 'm' }]],
  ['repetido', [{ id: 'a:x', f: 0, c: 0, z: 'u' }, { id: 'a:x', f: 0, c: 1, z: 'u' }]], ['un tamaño que no tiene', [{ id: 'pomodoro', f: 0, c: 0, z: 'a' }]], ['un widget que no existe', [{ id: 'constructor', f: 0, c: 0, z: 'm' }]],
  ['fila negativa', [{ id: 'spotify', f: -1, c: 0, z: 'm' }]], ['fila sin número', [{ id: 'spotify', f: '0', c: null, z: 'm' }]], ['media columna', [{ id: 'spotify', f: 0, c: 0.5, z: 'm' }]], ['texto en la fila', [{ id: 'spotify', f: '1', c: 0, z: 'm' }]], ['un acceso raro', [{ id: 'a:<b>', f: 0, c: 0, z: 'u' }]], ['no es una lista', { length: 0 }], ['un id o un tamaño que es un objeto', [{ id: { toString: 1 }, f: 0, c: 0, z: 'm' }]], ['un tamaño que es un objeto', [{ id: 'spotify', f: 0, c: 0, z: { toString: 1 } }]], ['nada', [null]]
].forEach(function (x) { t('no vale: ' + x[0], !Q.valida(x[1])); });
t('vacía vale', Q.valida([]));

console.log('Medidas');
es('casillero con las dos barras', Q.caja({}, 0, 0, [1, 1]), { x: 0, y: 0, w: 143, h: 167 });
es('2 × 2', Q.caja({}, 2, 6, [2, 2]), { x: 906, y: 350, w: 294, h: 342 });
es('sin la lateral', Q.caja({ lateral: true }, 0, 1, [1, 1]), { x: 159, y: 0, w: 151, h: 167 });
[{}, { lateral: true }, { musica: true }, { lateral: true, musica: true }].forEach(function (o) {
  var m = Q.medidas(o), u = Q.caja(o, m.filas - 1, 7, [1, 1]), f, bien = true, a, b;
  t(JSON.stringify(o) + ': llega justo a los bordes', u.x + u.w === m.w && u.y + u.h === m.h && m.x + m.w === 1272);
  for (f = 0; f < m.filas - 1; f++) { a = Q.caja(o, f, 0, [1, 1]); b = Q.caja(o, f + 1, 0, [1, 1]); if (b.y - a.y - a.h !== 8) bien = false; }
  t(JSON.stringify(o) + ': 8 entre todas las filas', bien);
});
es('sin los controles de música todo se agranda', Q.caja({ musica: true }, 2, 6, [2, 2]), { x: 906, y: 396, w: 294, h: 388 });

console.log('Discord al usarlo');
// ids: el acceso de cada casillero, a partir de la fila 0; favs: los favoritos; mas: los demás widgets.
function dc(ids, favs, mas) {
  var l = [], ac = [];
  ids.forEach(function (fila, f) { fila.split('').forEach(function (k, c) {
    if (k === '.') return;
    l.push({ id: 'a:' + (k === 'd' ? 'discord' : k), f: f, c: c, z: 'u' });
    ac.push({ id: k === 'd' ? 'discord' : k, name: k === 'd' ? 'Discord' : k, favorito: favs.indexOf(k) >= 0 });
  }); });
  return { l: (mas || []).concat(l), ac: ac };
}
function panel(x) { return Q.panel(x.l, x.ac); }
function lugar(x) { var p = panel(x); return [p.f, p.c]; }
var ABAJO = [{ id: 'reloj', f: 3, c: 0, z: 'a' }, { id: 'clima', f: 0, c: 4, z: 'a' }, { id: 'claude', f: 2, c: 4, z: 'm' }, { id: 'spotify', f: 2, c: 6, z: 'm' }];
var x1 = dc(['dabc', 'efgh', 'ijkl'], 'dabc', ABAJO), x2 = dc(['labc', 'efgh', 'ijkd'], 'abcd', ABAJO);
es('es favorito, arriba: se abre debajo, sin tapar los otros tres', lugar(x1), [1, 0]);
es('y su casillero muestra uno de los tapados', panel(x1).presta, { de: 'a:discord', a: 'a:e' });
var v = Q.vista(x1.l, {}, panel(x1));
t('en la vista: el tapado va en su lugar y Discord no se ve', v['a:discord'] === null && v['a:e'].x === 0 && v['a:e'].y === 0 && v['a:f'] === null && v['a:a'] && v.clima && v.reloj);
es('abajo: lo incluye sin cortar nada', [lugar(x2), panel(x2).presta], [[1, 0], undefined]);
var x3 = dc(['....', '....', '......ij', '......kd'], 'ijk', [{ id: 'clima', f: 0, c: 0, z: 'a' }, { id: 'spotify', f: 0, c: 4, z: 'a' }, { id: 'claude', f: 2, c: 4, z: 'm' }]);
es('al lado de otros favoritos: lo más cerca que se puede sin taparlos ni cortar un widget', lugar(x3), [2, 2]);
t('sobre widgets, el acceso de Discord queda como está', !panel(x3).presta && Q.vista(x3.l, {}, panel(x3))['a:discord'] !== null);
var x4 = dc(['ab', 'd.'], 'ab', [{ id: 'spotify', f: 0, c: 4, z: 'm' }]);
es('si puede, se abre en lugares libres', [lugar(x4), panel(x4).presta], [[1, 0], undefined]);
// Cuatro favoritos en el medio: no hay lugar sin tapar ninguno.
var x5 = dc(['.', '...a...b', '...c...e', 'd'], 'abce');
t('sin lugar: tapa los menos posibles', Q.vista(x5.l, {}, panel(x5)) && ['a', 'b', 'c', 'e'].filter(function (k) { return Q.vista(x5.l, {}, panel(x5))['a:' + k] === null; }).length === 1);
t('sin acceso ni nada, da un lugar', JSON.stringify(Q.panel([], [])) === '{"f":0,"c":0,"t":[2,4]}');
t('un acceso borrado no cuenta como tapado', !Q.panel([{ id: 'a:discord', f: 0, c: 0, z: 'u' }, { id: 'a:viejo', f: 1, c: 1, z: 'u' }, { id: 'pomodoro', f: 0, c: 1, z: 'm' }], [{ id: 'discord', name: 'Discord' }]).presta);
v = Q.vista(O, {}, { f: 1, c: 2, t: [2, 4] });
t('lo que toca a medias se esconde entero', v.clima === null && v.pc === null && v['a:p5'] && v['a:p7'] === null);
// Con el tamaño y el lugar elegidos en la PC.
function abre(t, l, movil, grande, n) { var d = { t: t, l: l }; return Q.abre({ discord: { tablet: d, celular: d } }, !!movil, !!grande, n || 0); }
function donde(o) { return [o.l, o.t]; }
es('tablet, completo: uno de los cuatro cuartos', [[0, 0], [1, 1], [2, 0], [3, 1]].map(function (l) { return abre(2, l).l; }), [[0, 0], [0, 4], [2, 0], [2, 4]]);
es('tablet, simple: la mitad de cualquier fila', donde(abre(1, [3, 1])), [[3, 4], 1]);
t('celular, completo: la pantalla entera', abre(2, [0, 0], true) === null);
es('celular, simple', [[0, 0], [1, 1], [2, 1]].map(function (l) { return abre(1, l, true).l; }), [[0, 0], [1, 4], [2, 4]]);
es('con accesos grandes, abajo es abajo en las dos páginas', [abre(1, [1, 1], true, true, 0).l, abre(1, [1, 1], true, true, 1).l, abre(1, [2, 0], true, true, 0).l, abre(1, [0, 1], true, true, 1).l], [[1, 2], [2, 4], [1, 0], [0, 4]]);
es('sin nada guardado, como siempre: completo y automático', donde(Q.abre({}, false, false, 0)), [null, 2]);
var p1 = Q.panel(x1.l, x1.ac, abre(1, [0, 1]));
es('va donde se eligió', [p1.f, p1.c, p1.t], [0, 4, [1, 4]]);
v = Q.vista(x1.l, {}, p1);
t('el clima pasa a la fila que le queda libre', v.clima.z === 'f' && v.clima.y === Q.caja({}, 1, 4, [1, 4]).y && v.clima.h === Q.caja({}, 1, 4, [1, 4]).h);
v = Q.vista(x1.l, {}, Q.panel(x1.l, x1.ac, abre(1, [1, 1])));
t('y si le tapan la de abajo, queda en la de arriba', v.clima.z === 'f' && v.clima.y === 0);
v = Q.vista(x1.l, {}, Q.panel(x1.l, x1.ac, abre(1, [2, 1])));
t('los que no tienen una versión de una fila se esconden', v.claude === null && v.spotify === null && v.clima.z === 'a');
t('un clima de 2 × 2 no entra en una fila: se esconde', Q.vista([{ id: 'clima', f: 0, c: 0, z: 'm' }], {}, { f: 0, c: 0, t: [1, 4] }).clima === null);
v = Q.vista(x1.l, {}, Q.panel(x1.l, x1.ac, abre(2, [0, 1])));
t('completo, el clima se esconde', v.clima === null);
p1 = Q.panel(x1.l, x1.ac, abre(1, null));
es('automático y simple: al lado del acceso, sin tapar favoritos ni esconder widgets', [p1.f, p1.c], [1, 0]);
var cg = [{ id: 'clima', f: 0, c: 0, z: 'g' }, { id: 'spotify', f: 0, c: 4, z: 'm' }], vc = Q.vistaCelular({ grande: false, p: [cg, [{ id: 'notas', f: 0, c: 0, z: 'g' }]] }, {}, 800, Q.panel(cg, [], abre(1, [0, 0], true)), 0);
t('celular: el clima de 3 × 4 usa la primera fila libre', vc.clima.z === 'f' && vc.clima.y === Q.en(Q.medidasCelular({}, 800, Q.CEL), 1, 0, [1, 4]).y && vc.clima.p === 0 && vc.spotify.z === 'm');
t('y la otra página queda como está', vc.notas.z === 'g' && vc.notas.p === 1);
(function () {
  var mal = 0, n = 0, s = 7;
  function azar(k) { s = (s * 16807) % 2147483647; return s % k; }
  for (; n < 400; n++) {
    var l = [], ac = [], i, p, libre, fav = 0;
    ['clima', 'pc', 'spotify', 'reloj'].forEach(function (id) { var z = Object.keys(Q.W[id]), y = { id: id, f: azar(4), c: azar(8), z: z[azar(z.length)] }; if (Q.entra(l, y, 4)) l.push(y); });
    for (i = 0; i < 14; i++) { var y = { id: 'a:' + (i ? 'q' + i : 'discord'), f: azar(4), c: azar(8), z: 'u' }; if (Q.entra(l, y, 4)) { l.push(y); ac.push({ id: y.id.slice(2), name: i ? 'Q' : 'Discord', favorito: i > 0 && fav < 4 && !!++fav }); } }
    p = Q.panel(l, ac);
    function tapa(f, c) { var w = Q.vista(l, {}, { f: f, c: c, t: [2, 4] }); return ac.filter(function (a) { return a.favorito && w['a:' + a.id] === null; }).length; }
    libre = false;
    for (var f = 0; f < 3; f++) for (var c = 0; c < 5; c++) if (!tapa(f, c)) libre = true;
    if (libre && tapa(p.f, p.c)) mal++;
    if (p.presta && Q.vista(l, {}, p)[p.presta.a] === null) mal++;
  }
  t('400 distribuciones al azar: nunca tapa un favorito si hay otro lugar', !mal);
})();

console.log('El panel de la PC');
function pdp(l, ac, q) { var p = Q.panelPc(l, ac || [], q); return [p.f, p.c, p.t]; }
es('en lugares libres, al lado', pdp([{ id: 'clima', f: 0, c: 0, z: 'a' }, { id: 'pc', f: 2, c: 0, z: 'u' }]), [2, 1, [2, 2]]);
es('sin lugares libres, tapa un widget entero y no accesos', pdp([{ id: 'pc', f: 0, c: 0, z: 'u' }, { id: 'notas', f: 2, c: 6, z: 'm' }].concat(A.slice(0, 20).map(function (a, i) { return { id: 'a:' + a.id, f: Math.floor((i + 1) / 8), c: (i + 1) % 8, z: 'u' }; }).filter(function (x) { return !(x.f > 1 && x.c > 5); }), [{ id: 'spotify', f: 2, c: 4, z: 'm' }].slice(1)), A), [2, 4, [2, 2]]);
es('en el celular, 3 × 3', pdp([{ id: 'pc', f: 0, c: 0, z: 'u' }], [], Q.CEL), [0, 1, [3, 3]]);
t('nunca tapa su casillero', [0, 1, 2, 3].every(function (f) { return [0, 1, 2, 3, 4, 5, 6, 7].every(function (c) { var y = { id: 'pc', f: f, c: c, z: 'u' }; return !Q.toca(y, Q.panelPc([y], []), Q.TABLET) && (f > 2 || !Q.toca(y, Q.panelPc([y], [], Q.CEL), Q.CEL)); }); }));
es('uno guardado con los tamaños de antes queda en su primer casillero', Q.alDia([{ id: 'pc', f: 2, c: 4, z: 'a' }, { id: 'mate', f: 0, c: 0, z: 'u' }]), [{ id: 'pc', f: 2, c: 4, z: 'u' }, { id: 'mate', f: 0, c: 0, z: 'u' }]);
t('y lo mismo con la copia que guarda el dispositivo', Q.de({ inicio: { tablet: [{ id: 'pc', f: 2, c: 4, z: 'a' }] } }, A)[0].z === 'u' && Q.deCelular({ inicio: { celular: { grande: false, normal: [[{ id: 'pc', f: 0, c: 4, z: 'm' }], []], grandes: null } } }, A).p[0][0].z === 'u');

console.log('En el celular');
function dib(p, grande) {
  return p.map(function (l, n) {
    var g = grande && !n ? Q.GRANDES : Q.CEL, m = [], f, c;
    for (f = 0; f < g.filas; f++) for (m[f] = [], c = 0; c < g.cols; c++) m[f][c] = '.';
    l.forEach(function (x) { var s = Q.tamanos(x.id, g)[x.z], a, b; for (a = 0; a < s[0]; a++) for (b = 0; b < s[1]; b++) m[x.f + a][x.c + b] = Q.esAcceso(x.id) ? parseInt(x.id.slice(3), 10).toString(36) : x.id === 'pomodoro' ? 'O' : x.id === 'claude' ? 'L' : x.id.charAt(0).toUpperCase(); });
    return m.map(function (r) { return r.join(''); }).join(' ');
  }).join(' | ');
}
function cel(p, d1, d2, reloj, l) { return Q.deCelular({ celular: { p: p, dir1: d1 || [], dir2: d2 || [] }, reloj: reloj || 'gordo' }, l || A); }
es('de fábrica: sin Claude, y con Notas', dib(cel([['dir1', 'resumen'], []]).p), '1234CCCC 5678CCCC RRRRCCCC | NNNOOOP9 NNNOOOab NNNOOOcd');
es('sin reloj, su lugar queda libre', dib(cel([['dir1', 'resumen'], []], null, null, 'ninguno').p), '1234CCCC 5678CCCC ....CCCC | NNNOOOP9 NNNOOOab NNNOOOcd');
es('accesos y resumen: entran los 12, el clima, la PC y el reloj', dib(cel([['dir1', 'resumen'], ['claude', 'spotify', 'pomodoro']]).p), '1234CCCC 5678P... 9abcRRRR | LLLSSSOO LLLSSSOO LLLSSS..');
es('tres con el resumen: los otros dos, de 2 columnas', dib(cel([['resumen', 'claude', 'notas'], ['dir1']]).p), 'CCCCLLNN P...LLNN RRRR.... | 12345... 6789a... bcdef...');
es('dos de accesos y uno más', dib(cel([['dir1', 'dir2', 'spotify'], []]).p), '1278SSS. 349aSSS. 56bcSSS. | ........ ........ RRRR....');
es('los elegidos, en su orden y sin repetir', dib(cel([['dir1', 'dir2'], ['resumen']], ['p3', 'p1'], ['p1', 'p2']).p), '31.2.... ......RR ......RR | CCCC.... P....... ........');
es('si la primera estaba vacía, sube la segunda', dib(cel([[], ['pomodoro']]).p), 'OOO..... OOO..... OOORRRR. | ........ ........ ........');
var ids = ['dir1', 'dir2', 'resumen', 'spotify', 'pomodoro', 'claude', 'notas'], todas = true;
ids.forEach(function (a) { ids.forEach(function (b) { ids.forEach(function (c) { ids.forEach(function (d) {
  var p = [[a, b, c].filter(function (x, i, l) { return l.indexOf(x) === i; })], r, faltan;
  p.push(p[0].indexOf(d) < 0 ? [d] : []);
  r = cel(p); faltan = p[0].concat(p[1]).filter(function (id) { return !L.esDirecto(id) && !Q.donde(r.p[0].concat(r.p[1]), id === 'resumen' ? 'clima' : id); });
  if (faltan.length || !Q.donde(r.p[0].concat(r.p[1]), 'reloj') || !Q.celularValido({ grande: false, normal: r.p, grandes: null })) { todas = false; console.log(p, dib(r.p)); }
}); }); }); });
t('cualquier combinación de antes da algo válido, con el reloj y sin perder widgets', todas);
es('con las dos páginas llenas, la primera se achica para el reloj', dib(cel([['dir1', 'dir2', 'spotify'], ['pomodoro', 'claude', 'notas']]).p), '1278SS.. 349aSS.. 56bcRRRR | OOOLLLNN OOOLLLNN OOOLLL..');
var GR = Q.deCelular({ inicio: { celular: { grande: true, normal: null, grandes: null } }, celular: { p: [['claude'], []], dir1: [], dir2: [] }, reloj: 'gordo' }, A);
es('accesos grandes: 8, y los widgets en la segunda', dib(GR.p, true), '1234 5678 | CCCCP9NN CCCCabNN CCCCRRRR');
var N = [[{ id: 'a:p1', f: 0, c: 0, z: 'u' }], [{ id: 'spotify', f: 0, c: 0, z: 'g' }]];
es('cada modo recuerda su orden', [false, true].map(function (g) { return Q.deCelular({ inicio: { celular: { grande: g, normal: N, grandes: [[], N[1]] } } }, A).p[0].length; }), [1, 0]);
t('dónde está un widget, sin la lista de accesos', Q.dondeCelular({ celular: { p: [['dir1'], ['claude']], dir1: [], dir2: [] } }, 'claude') && !Q.dondeCelular({}, 'claude') && Q.dondeCelular({}, 'notas').z === 'g');
[['un widget en los accesos grandes', { grande: true, normal: null, grandes: [[{ id: 'spotify', f: 0, c: 0, z: 'm' }], []] }], ['el mismo en las dos páginas', { grande: false, normal: [N[1], N[1]], grandes: null }], ['un tamaño de la tablet', { grande: false, normal: [[{ id: 'spotify', f: 0, c: 0, z: 'a' }], []], grandes: null }],
  ['una sola página', { grande: false, normal: [[]], grandes: null }], ['sin decir el modo', { normal: null, grandes: null }], ['cuarta fila', { grande: false, normal: [[{ id: 'a:p1', f: 3, c: 0, z: 'u' }], []], grandes: null }], ['Discord', { grande: false, normal: [[{ id: 'discord', f: 0, c: 0, z: 'a' }], []], grandes: null }], ['nada', null]
].forEach(function (x) { t('no vale: ' + x[0], !Q.celularValido(x[1])); });
[640, 747, 800, 873].forEach(function (ancho) {
  [{}, { lateral: true }, { musica: true }, { lateral: true, musica: true }].forEach(function (o) {
    [false, true].forEach(function (g) {
      var q = g ? Q.GRANDES : Q.CEL, v = Q.vistaCelular({ grande: g, p: [[{ id: 'a:p1', f: q.filas - 1, c: q.cols - 1, z: 'u' }], []] }, o, ancho)['a:p1'];
      if (v.x + v.w !== ancho - 8 - (o.lateral ? 8 : 72) || v.y + v.h !== (o.musica ? 344 : 276)) t(ancho + ' ' + JSON.stringify(o) + ' ' + g + ': llega a los bordes', false);
    });
  });
});
es('casillero de 83 × 87, como el boceto', (function (v) { return [v.w, v.h]; })(Q.vistaCelular({ grande: false, p: [[{ id: 'a:p1', f: 0, c: 0, z: 'u' }], []] }, {}, 800)['a:p1']), [83, 87]);

console.log('Organizar, en /pc');
var T = { movil: false, grande: false, p: [Q.original(A.slice(0, 12)).filter(function (x) { return x.id !== 'pc' && x.id !== 'notas'; }).concat({ id: 'spotify', f: 2, c: 4, z: 'a' })] }, M = { movil: true, grande: false, p: Q.originalCelular(false, A) }, X = { movil: false, grande: false, p: [[]] }, r;
function sola(d) { return d && dibujo(d.p[0]); }
r = G.quitar(T, 'clima');
es('quitar deja el lugar libre y no toca la anterior', [sola(r), sola(T)], ['1234.... 5678.... 9abcSSSS RRRRSSSS', '1234CCCC 5678CCCC 9abcSSSS RRRRSSSS']);
es('uno nuevo va con el tamaño más grande que entre', G.lugar(r, 'notas', 0, 1, 6), { id: 'notas', f: 0, c: 4, z: 'a' });
es('y si no, con uno menor', G.lugar(G.poner(r, 0, { id: 'claude', f: 0, c: 4, z: 'm' }), 'notas', 0, 0, 7), { id: 'notas', f: 0, c: 6, z: 'm' });
es('sin lugar, nada', G.lugar(G.quitar(T, 'a:p1'), 'notas', 0, 0, 0), null);
es('el que ya está conserva su tamaño', G.lugar(G.poner(X, 0, { id: 'spotify', f: 0, c: 0, z: 'm' }), 'spotify', 0, 3, 7).z, 'm');
es('achicar no lo mueve', sola(G.agrandar(T, 'spotify', 'm')), '1234CCCC 5678CCCC 9abcSS.. RRRRSS..');
es('agrandar corre lo justo', sola(G.agrandar(G.poner(X, 0, { id: 'spotify', f: 0, c: 6, z: 'm' }), 'spotify', 'a')), '....SSSS ....SSSS ........ ........');
es('agrandar sin lugar al lado, no', G.agrandar(G.poner(G.agrandar(T, 'spotify', 'm'), 0, { id: 'claude', f: 2, c: 6, z: 'm' }), 'spotify', 'a'), null);
es('soltar en un lugar libre', sola(G.soltar(r, 'spotify', 0, 0, 4)), '1234SSSS 5678SSSS 9abc.... RRRR....');
es('sobre otro del mismo tamaño, se intercambian', sola(G.soltar(T, 'spotify', 0, 0, 4)), '1234SSSS 5678SSSS 9abcCCCC RRRRCCCC');
es('uno grande sobre varios chicos también', sola(G.soltar(T, 'clima', 0, 0, 0)), 'CCCC1234 CCCC5678 9abcSSSS RRRRSSSS');
es('un acceso sobre un widget, no', G.soltar(T, 'a:p1', 0, 0, 4), null);
es('afuera, se acomoda al borde', sola(G.soltar(G.poner(X, 0, { id: 'spotify', f: 0, c: 0, z: 'm' }), 'spotify', 0, 9, 9)), '........ ........ ......SS ......SS');
r = G.soltar(G.quitar(G.quitar(M, 'pomodoro'), 'a:p10'), 'a:p1', 1, 1, 6);
es('en el celular, a la otra página', dib(r.p), '.234CCCC 5678CCCC RRRRCCCC | NNN...P9 NNN...1b NNN...cd');
es('en los accesos grandes no entran widgets', G.lugar({ movil: true, grande: true, p: [[], []] }, 'spotify', 0, 0, 0), null);
es('tamaños de más grande a más chico', [G.tamanos(T, 0, 'clima'), G.tamanos(M, 0, 'clima'), G.tamanos(T, 0, 'a:p1')], [['a', 'm', 'f'], ['g', 'm', 'f'], ['u']]);
var azar = 7, malas = 0, d, l, k, y;
function al(n) { azar = (azar * 16807) % 2147483647; return azar % n; }
[T, M, { movil: true, grande: true, p: Q.originalCelular(true, A) }].forEach(function (inicio) {
  d = inicio;
  for (k = 0; k < 4000; k++) {
    l = d.p.reduce(function (a, b) { return a.concat(b); }, []); y = l.length && l[al(l.length)].id; r = null;
    var pag = al(d.p.length), nuevo = ['reloj', 'clima', 'pc', 'spotify', 'claude', 'notas', 'pomodoro', 'a:p' + (1 + al(20))][al(8)], n = l.length;
    switch (al(4)) {
      case 0: if (y) r = G.soltar(d, y, pag, al(5) - 1, al(9) - 1); break;
      case 1: if (y) r = G.agrandar(d, y, 'amfgvu'.charAt(al(6))); break;
      case 2: r = G.lugar(d, nuevo, pag, al(G.hoja(d, pag).filas), al(G.hoja(d, pag).cols)); if (r) { n = G.donde(d, nuevo) ? n : n + 1; r = G.poner(d, pag, r); } break;
      default: if (y && !al(3)) { r = G.quitar(d, y); n--; }
    }
    if (!r) continue;
    d = r;
    if (d.p.reduce(function (a, b) { return a + b.length; }, 0) !== n || (d.movil ? !Q.celularValido({ grande: d.grande, normal: d.grande ? null : d.p, grandes: d.grande ? d.p : null }) : !Q.valida(d.p[0]))) malas++;
  }
});
es('12.000 cambios al azar: siempre válida y sin perder nada', malas, 0);

console.log('\n' + pass + ' OK, ' + fail + ' fallas');
process.exit(fail ? 1 : 0);
