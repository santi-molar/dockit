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
  var guardado = o.guardado || {}, avisos = 0, sin = o.sinGuardar;
  win = { SK: { t: String, emit: function (q) { if (q === 'otro-formato') avisos++; } }, visualViewport: vv, addEventListener: oir, scrollTo: function () {} };
  win.parent = o.marco ? {} : win;
  p = { doc: doc, sk: win.SK, meta: function () { return meta; }, avisos: function () { return avisos; }, guardado: guardado, clase: function (c) { return !!clases[c]; }, centrada: function () { return !!clases.alargada; }, movil: function () { return !!clases.movil; },
    ver: function (a, b) { vv.width = a; vv.height = b; (oye.resize || []).slice(0, 1).forEach(function (f) { f(); }); },
    pasar: function (ms) { var fin = ahora + ms, x; while ((x = tareas.filter(function (y) { return y.a <= fin; }).sort(function (a, b) { return a.a - b.a; })[0])) { tareas.splice(tareas.indexOf(x), 1); ahora = x.a; x.fn(); } ahora = fin; },
    foco: function (si) { doc.activeElement = si ? { tagName: 'INPUT' } : null; if (!si) (oye.focusout || []).forEach(function (f) { f(); }); } };
  vv.width = (o.visible || [w, h])[0]; vv.height = (o.visible || [w, h])[1];
  vm.runInNewContext(codigo, { window: win, document: doc, screen: { width: w, height: h }, location: { search: o.buscar || '' }, localStorage: { getItem: function (k) { return k in guardado ? guardado[k] : null; }, setItem: function (k, v) { if (sin) throw new Error('lleno'); guardado[k] = v; }, removeItem: function (k) { delete guardado[k]; } }, Date: F, setTimeout: function (fn, ms) { tareas.push({ id: ++n, a: ahora + ms, fn: fn }); return n; }, clearTimeout: function (id) { tareas = tareas.filter(function (x) { return x.id !== id; }); } });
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

// Lo elegido en /pc › Dispositivos.
var G = 'sk.formato';
p = abrir(960, 540); t('sin nada elegido, una pantalla de 540 es celular', p.movil() && !p.sk.otroFormato());
p.sk.formatoPC('auto'); p.sk.formatoPC(null); p.sk.formatoPC('basura'); t('«auto» sin nada guardado, sin cabecera o con otra cosa: nada', !(G in p.guardado) && !p.avisos());
p.sk.formatoPC('tablet'); t('elegir tablet: lo guarda y avisa que hay que armar todo de nuevo', p.guardado[G] === 'tablet' && p.avisos() === 1 && p.sk.otroFormato());
p.sk.formatoPC('tablet'); t('el mismo de nuevo no avisa', p.avisos() === 1);
p = abrir(960, 540, { guardado: p.guardado }); t('al recargar, también sin la PC, es una tablet desde antes de dibujar', !p.sk.movil && !p.movil() && !p.sk.otroFormato() && p.centrada(), p.meta());
p.ver(540, 960); p.pasar(5000); t('chica, vista como tablet y de costado: se puede pedir que la giren', p.clase('de-costado'));
p.ver(960, 540); p.pasar(5000); t('y al volver, no', !p.clase('de-costado'));
p.sk.formatoPC('auto'); t('volver a automático lo olvida', !(G in p.guardado) && p.sk.otroFormato());
p = abrir(1280, 800, { guardado: { 'sk.formato': 'celular' } }); t('una tablet, vista como celular', p.sk.movil && p.movil());
p = abrir(1280, 800); p.ver(800, 1280); p.pasar(5000); t('una tablet de verdad en vertical sigue como siempre', !p.clase('de-costado'));
p.sk.formatoPC('tablet'); t('elegir lo que ya era se guarda, sin recargar', p.guardado[G] === 'tablet' && !p.sk.otroFormato());
p = abrir(960, 540, { sinGuardar: true }); p.sk.formatoPC('tablet'); t('si no se puede guardar, no recarga sin fin', !p.sk.otroFormato());
p = abrir(960, 540, { guardado: { 'sk.formato': 'constructor' } }); t('algo raro guardado no cuenta', p.sk.movil);
p = abrir(1280, 800, { buscar: '?formato=tablet', guardado: { 'sk.formato': 'celular' } }); p.sk.formatoPC('auto'); t('?formato manda, y no toca lo guardado', !p.sk.movil && p.guardado[G] === 'celular' && !p.sk.otroFormato());

console.log('\nFormato: ' + ok + ' bien, ' + mal + ' mal');
process.exitCode = mal ? 1 : 0;
