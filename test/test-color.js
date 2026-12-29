'use strict';
// Pruebas de web/nucleo/color-tapa.js: el color de la tapa en la pantalla de Letra (sin DOM).
var C = require('../web/nucleo/color-tapa.js'), FONDO = '#121318';
var pass = 0, fail = 0;
function t(n, c) { if (c) { pass++; console.log('  OK   ' + n); } else { fail++; console.log('  FALLA ' + n); } }
// [[color, cantidad], …] → píxeles RGBA
function tapa(l) {
  var r = [];
  l.forEach(function (x) { for (var i = 0; i < x[1]; i++) r.push(parseInt(x[0].substr(1, 2), 16), parseInt(x[0].substr(3, 2), 16), parseInt(x[0].substr(5, 2), 16), x[2] === undefined ? 255 : x[2]); });
  return r;
}
function tono(h) {
  var c = [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16); }), x = Math.max.apply(null, c), n = Math.min.apply(null, c), d = x - n;
  return !d ? -1 : 60 * (x === c[0] ? ((c[1] - c[2]) / d + 6) % 6 : x === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4);
}
function cerca(a, b) { var d = Math.abs(a - b) % 360; return Math.min(d, 360 - d) < 12; }

console.log('Color de la tapa');
var r = C.elegir(tapa([['#5e1127', 500], ['#101010', 76]]), FONDO);
t('una tapa oscura se aclara y conserva el tono', r && cerca(tono(r.color), tono('#5e1127')) && C.contraste(r.color, FONDO) >= 4.5);
r = C.elegir(tapa([['#8fe0a8', 300], ['#ffffff', 276]]), FONDO);
t('el blanco no cuenta', r && cerca(tono(r.color), tono('#8fe0a8')));
r = C.elegir(tapa([['#1030c0', 400], ['#ff2020', 60]]), FONDO);
t('gana el que más se ve', r && cerca(tono(r.color), tono('#1030c0')));
r = C.elegir(tapa([['#a8c7fa', 200], ['#1a1a90', 330], ['#686eaa', 46]]), FONDO);
t('entre dos parecidos no gana la mezcla de los bordes', r && Math.abs(tono(r.color) - tono('#1a1a90')) < 3);
t('en blanco y negro, ninguno', C.elegir(tapa([['#ffffff', 200], ['#000000', 200], ['#808080', 176]]), FONDO) === null);
t('casi sin color, ninguno', C.elegir(tapa([['#707274', 570], ['#c03030', 6]]), FONDO) === null);
t('vacía o transparente, ninguno', C.elegir([], FONDO) === null && C.elegir(tapa([['#ff0000', 50, 0]]), FONDO) === null);
var mal = [], h, s, x;
for (h = 0; h < 360; h += 5) for (s = 0; s < 3; s++) {
  x = [0, 8, 4].map(function (n) { var k = (n + h / 30) % 12, l = [0.12, 0.45, 0.8][s]; return ('0' + Math.round(255 * (l - 0.95 * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16)).slice(-2); }).join('');
  r = C.elegir(tapa([['#' + x, 576]]), FONDO);
  if (!r || C.contraste(r.color, FONDO) < 4.5 || C.contraste(r.color, r.encima) < 4.5) mal.push(x);
}
t('todos los tonos se leen sobre el fondo, y el ícono sobre el color' + (mal.length ? ': ' + mal.join() : ''), !mal.length);
console.log('\n' + pass + ' OK, ' + fail + ' fallas');
process.exit(fail ? 1 : 0);
