'use strict';
// Docki (web/nucleo/docki.js): qué estado le toca y sus dibujos.
var D = require('../web/nucleo/docki'), ok = 0, mal = 0;
function t(n, x) { if (x) { ok++; console.log('  OK   ' + n); } else { mal++; console.log('  FALLA ' + n); } }
function s(o) { var b = { sinPc: false, juego: false, exigida: false, enfoque: false, suena: false }, k; for (k in o) b[k] = o[k]; return D.elegir(b); }
function leer(l) { return l.reduce(function (c, x) { return D.carga(c, x[0], x[1]); }, { n: 0, si: false }).si; }
console.log('Estados');
t('sin nada especial, normal', s({}) === 'normal');
t('de madrugada no se duerme: eso es de la suspensión', s({ hora: 3 }) === 'normal');
t('sin la PC, no importa lo demás', s({ sinPc: true, juego: true, exigida: true, enfoque: true, suena: true }) === 'perdido');
t('jugando antes que exigida, y exigida antes que el enfoque y la música', s({ juego: true, exigida: true }) === 'jugando' && s({ exigida: true, enfoque: true, suena: true }) === 'exigido' && s({ enfoque: true, suena: true }) === 'enfocado');
console.log('PC exigida');
t('un pico no alcanza', !leer([[100, 0], [100, 0]]) && !leer([[100, 0], [100, 0], [20, 0], [100, 0]]));
t('tres seguidas, de la CPU o de la GPU', leer([[95, 0], [10, 99], [90, null]]));
t('sigue exigida hasta bajar de 75 %', leer([[95, 0], [95, 0], [95, 0], [80, 0]]) && !leer([[95, 0], [95, 0], [95, 0], [74, 0]]));
t('sin datos no se exige', !leer([[null, undefined], [null, null], [null, null]]));
console.log('Dibujos');
t('cada estado tiene el suyo, en dos piezas y sin valores rotos', D.ESTADOS.length === 9 && D.ESTADOS.every(function (k, i) {
  var x = D.dibujo(k);
  return x.split('<svg').length === 3 && !/undefined|NaN/.test(x) && D.ESTADOS.every(function (o, j) { return i === j || D.dibujo(o) !== x; });
}));
t('un aviso va antes que todo y pinta el cuerpo del color de la app', s({ aviso: true, sinPc: true }) === 'aviso' && /fill="rgb\(1,2,3\)"/.test(D.dibujo('aviso', 'rgb(1,2,3)')));
t('el color de la app: tal cual, más oscuro si se confunde con el tema, o ninguno', D.distinto('#5865f2', ' #34d399') === 'rgb(88,101,242)' && D.distinto('#25d366', '#34d399') === 'rgb(21,122,59)' && D.distinto('', '#34d399') === '' && D.distinto('#ffffff', '') === 'rgb(255,255,255)');
t('los colores salen del tema', D.ESTADOS.every(function (k) { return !/#[0-9a-f]{3}/i.test(D.dibujo(k)); }));
console.log('\n' + ok + ' OK, ' + mal + ' fallas');
process.exit(mal ? 1 : 0);
