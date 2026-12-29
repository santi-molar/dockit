// Organizar la cuadrícula de Inicio desde la PC (/pc, Personalización): poner, mover, cambiar de tamaño y quitar. Lo dibuja pc-organizar.js.
// Funciones puras, sin DOM: cada una devuelve una distribución nueva, o null si no entra. Las prueba test/test-cuadricula.js.
//   d: { movil, grande, p: [lista de cada página] }. La tablet tiene una sola página; las listas son las de nucleo/cuadricula.js.
(function () {
  'use strict';
  var enNode = typeof module !== 'undefined' && module.exports, Q = enNode ? require('./nucleo/cuadricula') : window.SK.cuadricula;

  function hoja(d, p) { return d.movil ? Q.hoja(d.grande, p) : Q.TABLET; }   // la cuadrícula de la página p
  function copiar(d, p) { return { movil: d.movil, grande: d.grande, p: p }; }
  function donde(d, id) {
    var r = null;
    d.p.forEach(function (l, p) { l.forEach(function (x) { if (x.id === id) r = { p: p, x: x }; }); });
    return r;
  }
  function entra(d, p, x) { var h = hoja(d, p), t = Q.tamanos(x.id, h); return !!t && !!t[x.z] && Q.entra(d.p[p], x, h.filas, h); }
  function quitar(d, id) { return copiar(d, d.p.map(function (l) { return l.filter(function (x) { return x.id !== id; }); })); }
  // x: { id, f, c, z }.
  function poner(d, p, x) {
    var r = quitar(d, x.id);
    r.p[p] = r.p[p].concat([{ id: x.id, f: x.f, c: x.c, z: x.z }]);
    return r;
  }
  // Los tamaños que puede tener en esa página, del más grande al más chico.
  function tamanos(d, p, id) {
    var t = Q.tamanos(id, hoja(d, p)) || {};
    return Object.keys(t).sort(function (a, b) { return t[b][0] * t[b][1] - t[a][0] * t[a][1]; });
  }
  // Con ese tamaño, un lugar donde entre y que ocupe el casillero (f, c): lo más abajo y a la derecha que se pueda.
  function sobre(d, id, z, p, f, c) {
    var t = Q.tamanos(id, hoja(d, p))[z], a, b, x;
    for (a = 0; t && a < t[0]; a++) for (b = 0; b < t[1]; b++) {
      x = { id: id, f: f - a, c: c - b, z: z };
      if (entra(d, p, x)) return x;
    }
    return null;
  }
  // Dónde queda al elegir el casillero (f, c): el que ya está conserva su tamaño, y uno nuevo va con el más grande que entre.
  function lugar(d, id, p, f, c) {
    var de = donde(d, id), l = tamanos(d, p, id), i, x;
    if (de && l.indexOf(de.x.z) >= 0) l = [de.x.z];
    for (i = 0; i < l.length; i++) if ((x = sobre(d, id, l[i], p, f, c))) return x;
    return null;
  }
  // Cambia el tamaño sin moverlo o, si no hay lugar, corriéndolo lo justo para que siga ocupando algo de lo que ocupaba.
  function agrandar(d, id, z) {
    var de = donde(d, id), t = Q.tamanos(id, hoja(d, de.p))[de.x.z], a, b, x;
    for (a = 0; a < t[0]; a++) for (b = 0; b < t[1]; b++) if ((x = sobre(d, id, z, de.p, de.x.f + a, de.x.c + b))) return poner(d, de.p, x);
    return null;
  }
  // Soltarlo con la esquina en (f, c), sin salirse. Si ahí hay otros que entran donde estaba, se intercambian.
  function soltar(d, id, p, f, c) {
    var de = donde(d, id), h = hoja(d, p), t = Q.tamanos(id, h), z = de.x.z, x, r, otros;
    if (!t || !t[z]) return null;
    x = { id: id, f: Math.max(0, Math.min(h.filas - t[z][0], f)), c: Math.max(0, Math.min(h.cols - t[z][1], c)), z: z };
    if (entra(d, p, x)) return poner(d, p, x);
    otros = d.p[p].filter(function (y) { return y.id !== id && !Q.entra([y], x, h.filas, h); });
    r = poner(copiar(d, d.p.map(function (l) { return l.filter(function (y) { return otros.indexOf(y) < 0; }); })), p, x);
    otros.forEach(function (y) { r.p[de.p].push({ id: y.id, f: y.f - x.f + de.x.f, c: y.c - x.c + de.x.c, z: y.z }); });
    return r.p.every(function (l, n) { return Q.valida(l, hoja(d, n)); }) ? r : null;
  }

  var M = { hoja: hoja, donde: donde, quitar: quitar, poner: poner, tamanos: tamanos, lugar: lugar, agrandar: agrandar, soltar: soltar };
  if (enNode) module.exports = M; else window.SK.organizar = M;
})();
