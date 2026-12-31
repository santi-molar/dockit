'use strict';
// Pruebas del lienzo de la tablet (web/nucleo/formato.js): cuándo se escala al alto y se centra, y qué pasa cuando cambia lo visible.
var fs = require('fs'), path = require('path'), vm = require('vm'), codigo = fs.readFileSync(path.join(__dirname, '..', 'web', 'nucleo', 'formato.js'), 'utf8'), ok = 0, mal = 0;
function t(n, c, d) { if (c) { ok++; console.log('  OK   ' + n); } else { mal++; console.log('  FALLA ' + n + (d === undefined ? '' : ': ' + JSON.stringify(d))); } }
var FIJO = 'width=1280, user-scalable=no';

// Una página de w × h con lo justo que usa formato.js y un reloj propio. o: { visible: lo que se ve al abrir, marco, buscar }.
function abrir(w, h, o) {
  var ahora = 1e6, tareas = [], oye = {}, meta = FIJO, clases = {}, vv = { scale: 1, addEventListener: oir }, doc, win, n = 0, p;
  function oir(q, fn) { (oye[q] = oye[q] || []).push(fn); }
  function F() { return new Date(ahora); }
  F.now = function () { return ahora; };
  o = o || {};
  doc = { hidden: false, activeElement: null, addEventListener: oir, getElementById: function () { return null; }, querySelector: function () { return { setAttribute: function (a, v) { meta = v; } }; },
    documentElement: { style: { setProperty: function () {}, getPropertyValue: function () { return ''; } }, classList: { add: function (c) { clases[c] = true; }, toggle: function (c, si) { clases[c] = si; } } } };
  win = { SK: { t: String }, visualViewport: vv, addEventListener: oir, scrollTo: function () {} };
  win.parent = o.marco ? {} : win;
  p = { doc: doc, sk: win.SK, meta: function () { return meta; }, centrada: function () { return !!clases.alargada; }, movil: function () { return !!clases.movil; },
    ver: function (a, b) { vv.width = a; vv.height = b; (oye.resize || []).slice(0, 1).forEach(function (f) { f(); }); },
    pasar: function (ms) { var fin = ahora + ms, x; while ((x = tareas.filter(function (y) { return y.a <= fin; }).sort(function (a, b) { return a.a - b.a; })[0])) { tareas.splice(tareas.indexOf(x), 1); ahora = x.a; x.fn(); } ahora = fin; },
    foco: function (si) { doc.activeElement = si ? { tagName: 'INPUT' } : null; if (!si) (oye.focusout || []).forEach(function (f) { f(); }); } };
  vv.width = (o.visible || [w, h])[0]; vv.height = (o.visible || [w, h])[1];
  vm.runInNewContext(codigo, { window: win, document: doc, screen: { width: w, height: h }, location: { search: o.buscar || '' }, Date: F, setTimeout: function (fn, ms) { tareas.push({ id: ++n, a: ahora + ms, fn: fn }); return n; }, clearTimeout: function (id) { tareas = tareas.filter(function (x) { return x.id !== id; }); } });
  (oye.load || []).forEach(function (f) { f(); });
  return p;
}
function escala(p) { var x = /width=(\d+), initial-scale=([\d.]+)/.exec(p.meta()); return x ? [+x[1], +x[2]] : null; }

var l = abrir(1280, 800).sk.lienzoTablet, p, x;
t('1024 × 600: escala 0,75 y 32 px reales por lado', JSON.stringify(l(1024, 600)) === '{"s":0.75,"ancho":1365}' && Math.round((l(1024, 600).ancho - 1280) / 2 * 0.75) === 32, l(1024, 600));
t('1280 × 720 y 1920 × 1080', JSON.stringify([l(1280, 720), l(1920, 1080)]) === '[{"s":0.9,"ancho":1422},{"s":1.35,"ancho":1422}]', [l(1280, 720), l(1920, 1080)]);
x = [];
for (var w = 900; w <= 2600; w += 7) for (var h = 600; h <= w; h += 11) {
  p = l(w, h);
  if (p ? h / p.s < 799.9 || w / p.s < 1279.9 : h * 1280 / w < 796) x.push([w, h, p]);
}
t('en cualquier medida entran los 1280 × 800', !x.length, x.slice(0, 3));
t('16:10 y más cuadradas: nada, también con redondeos', [[1280, 800], [1920, 1200], [962, 601], [1024, 768], [2048, 1536], [800, 1280]].every(function (m) { return l(m[0], m[1]) === null; }));

p = abrir(1280, 800); p.pasar(5000); t('una 16:10 conserva el viewport de la página', p.meta() === FIJO && !p.centrada());
p = abrir(1024, 768); p.pasar(5000); t('una 4:3, también', p.meta() === FIJO && !p.centrada());
p = abrir(1024, 600); t('1024 × 600: desde antes de dibujar', escala(p) + '' === '1365,0.75' && p.centrada(), p.meta());
p = abrir(1280, 800, { visible: [1280, 744] }); t('una barra que dura un momento al abrir no mueve nada', p.meta() === FIJO);
p.ver(1280, 800); p.pasar(5000); t('y si se va, tampoco después', p.meta() === FIJO);
p = abrir(1280, 800, { visible: [1280, 744] }); p.pasar(1500); t('la del navegador, que se queda, se descuenta', escala(p) + '' === '1376,0.93' && p.centrada(), p.meta());
p.ver(1280, 800); t('a pantalla completa vuelve a ocupar todo, enseguida', escala(p) + '' === '1280,1' && !p.centrada(), p.meta());
p.pasar(9000); p.ver(1280, 752); p.pasar(3000); x = p.meta(); p.ver(1280, 800); p.pasar(9000); t('las barras de Android que aparecen un momento no cambian la escala', /width=1280,/.test(x) && x === p.meta());
p = abrir(1024, 600); p.pasar(9000); x = p.meta(); p.foco(true); p.ver(1024, 280); p.pasar(9000); t('con el teclado abierto, tampoco', p.meta() === x);
p.ver(1024, 600); p.foco(false); p.pasar(2000); t('ni al cerrarlo', p.meta() === x);
p = abrir(1280, 720, { marco: true }); p.pasar(5000); t('la muestra de /pc no se escala', p.meta() === FIJO && !p.centrada());
p = abrir(800, 360); p.pasar(5000); t('el celular sigue con su lienzo de 360 de alto', p.movil() && !p.centrada() && escala(p) + '' === '800,1', p.meta());

console.log('\nFormato: ' + ok + ' bien, ' + mal + ' mal');
process.exitCode = mal ? 1 : 0;
