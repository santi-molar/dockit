// Cambios en la distribución de Inicio (GUIA-ESTILO.md §13), para organizarlo desde la PC (pc-inicio.js). Suma a
// nucleo/lugares.js funciones puras, sin DOM, que devuelven una distribución nueva (las prueba test/test-lugares.js).
(function () {
  'use strict';
  var enNode = typeof module !== 'undefined' && module.exports, M = enNode ? require('./nucleo/lugares') : window.SK.lugares;
  var W = M.W, original = M.original, donde = M.donde, choca = M.choca, puede = M.puede;
  function copia(e) { return JSON.parse(JSON.stringify({ q: e.q, inv: e.inv })); }
  function vaciar(e, id) {
    var p = donde(e, id);
    if (!p) return;
    if (p.ancho) e.q[p.q] = { a: 0, m: [null, null] }; else e.q[p.q].m[p.h] = null;
  }

  // ---------- Cambios: todos devuelven { e, sel, afuera: [ids que perdieron su lugar] } ----------
  // La fila (t) vale solo con accesos directos, en ancho y abajo a la izquierda: en otro lado vuelve a 6.
  function res(e, sel, afuera) {
    e.q.forEach(function (c, q) { if (c.t && !(q === 1 && c.a && M.esDirecto(c.m[0]))) delete c.t; });
    return { e: e, sel: sel || null, afuera: (afuera || []).filter(Boolean) };
  }
  // Se intercambian. Si alguno de los dos lugares es ancho, se intercambian los lugares enteros.
  function mover(e, de, a) {
    var t;
    e = copia(e);
    if (de.q === a.q && (e.q[a.q].a || de.h === a.h)) return res(e, de);
    if (de.q !== a.q && (e.q[de.q].a || e.q[a.q].a)) {
      t = e.q[de.q]; e.q[de.q] = e.q[a.q]; e.q[a.q] = t;
      return res(e, { q: a.q, h: de.h });
    }
    t = e.q[de.q].m[de.h]; e.q[de.q].m[de.h] = e.q[a.q].m[a.h]; e.q[a.q].m[a.h] = t;
    return res(e, a);
  }
  function agrandar(e, p) {
    var id, otro;
    e = copia(e); id = e.q[p.q].m[p.h]; otro = e.q[p.q].m[1 - p.h];
    e.q[p.q] = { a: 1, m: [id, null] };
    return res(e, { q: p.q, h: 0 }, [otro]);
  }
  function achicar(e, p) {
    e = copia(e);
    e.q[p.q] = { a: 0, m: [e.q[p.q].m[0], null] };
    return res(e, { q: p.q, h: 0 });
  }
  // De 6 (3 × 2) a 3 en fila, con el reloj grande debajo, y al revés.
  function puedeFila(e, p) { return p.q === 1 && !!e.q[1].a && M.esDirecto(e.q[1].m[0]); }
  function fila(e) {
    e = copia(e);
    if (e.q[1].t) delete e.q[1].t; else e.q[1].t = 1;
    return res(e, { q: 1, h: 0 });
  }
  function quitar(e, p) {
    e = copia(e);
    vaciar(e, e.q[p.q].m[p.h]);
    return res(e);
  }
  // Pone un widget del catálogo en un lugar, en vez de lo que haya. Si se veía solo al usarlo, queda fijo.
  function poner(e, p, id) {
    var c, afuera;
    e = copia(e); c = e.q[p.q];
    delete e.inv[id];
    if (!puede(id, 'm') || (c.a && puede(id, 'a'))) { afuera = c.m; e.q[p.q] = { a: 1, m: [id, null] }; return res(e, { q: p.q, h: 0 }, afuera); }
    if (c.a) { afuera = [c.m[0]]; e.q[p.q] = { a: 0, m: [id, null] }; return res(e, { q: p.q, h: 0 }, afuera); }
    afuera = [c.m[p.h]]; c.m[p.h] = id;
    return res(e, p, afuera);
  }
  // Lo que se puede poner en un lugar. El segundo de accesos directos se ofrece con el primero ya puesto. Uno que solo va ancho no desaloja al vecino del que se está cambiando.
  function catalogo(e, p) {
    var c = e.q[p.q];
    return Object.keys(W).filter(function (id) { return !donde(e, id) && (id !== 'dir2' || donde(e, 'dir1')) && (puede(id, 'm') || c.a || !c.m[1 - p.h]); });
  }

  // ---------- Solo al usarlo ----------
  function moverInvitado(e, id, q, h) {
    var p = puede(id, 'm') ? h : null, k = choca(e, id, q, p);
    if (k) return { choca: k };
    e = copia(e); e.inv[id] = [q, p];
    return res(e, { inv: id });
  }
  function sacarInvitado(e, id) { e = copia(e); delete e.inv[id]; return res(e); }
  // Queda siempre a la vista donde aparecía. Un ancho que admite el otro tamaño le deja la mitad; si no, sale.
  function fijar(e, id) {
    var p, c, viejo;
    e = copia(e); p = e.inv[id]; c = e.q[p[0]];
    delete e.inv[id];
    if (p[1] == null) { e.q[p[0]] = { a: 1, m: [id, null] }; return res(e, { q: p[0], h: 0 }, c.m); }
    if (c.a) {
      viejo = c.m[0];
      c = e.q[p[0]] = { a: 0, m: [null, null] };
      if (puede(viejo, 'm')) { c.m[1 - p[1]] = viejo; viejo = null; }
    } else viejo = c.m[p[1]];
    c.m[p[1]] = id;
    return res(e, { q: p[0], h: p[1] }, [viejo]);
  }
  function soloAlUsar(e, p) {
    var id = e.q[p.q].m[p.h], h = puede(id, 'm') ? p.h : null, k = choca(e, id, p.q, h);
    if (k) return { choca: k };
    e = copia(e); vaciar(e, id); e.inv[id] = [p.q, h];
    return res(e, { inv: id });
  }
  // Volver a mostrarlo: en su lugar de fábrica o, si está tomado, en el primero libre.
  function invitar(e, id) {
    var l = [original().inv[id]], q, i;
    if (donde(e, id) || e.inv[id]) return e;
    for (q = 0; q < 4; q++) if (puede(id, 'm')) l.push([q, 0], [q, 1]); else l.push([q, null]);
    for (i = 0; i < l.length; i++) if (!choca(e, id, l[i][0], l[i][1])) { e = copia(e); e.inv[id] = l[i]; return e; }
    return e;
  }

  // ---------- En el celular ----------
  // c: ver nucleo/lugares.js. Todos devuelven { c, sel, afuera }. sel: el widget que queda elegido.
  function copiaCel(c) { return JSON.parse(JSON.stringify({ p: c.p, dir1: c.dir1, dir2: c.dir2 })); }
  function sacarCel(c, id) { c.p = c.p.map(function (p) { return p.filter(function (x) { return x !== id; }); }); }
  function celCatalogo(c) { return M.CELULAR.filter(function (id) { return M.pagina(c, id) < 0 && (id !== 'dir2' || M.pagina(c, 'dir1') >= 0); }); }
  // En lugar de otro, o al final de una página si hay lugar (en: su id o el número de página).
  function celPoner(c, en, id) {
    var q = typeof en === 'number' ? en : M.pagina(c, en);
    c = copiaCel(c);
    if (typeof en !== 'number') { c.p[q][c.p[q].indexOf(en)] = id; return { c: c, sel: id, afuera: [en] }; }
    if (c.p[q].length < M.POR_PAGINA) c.p[q].push(id);
    return { c: c, sel: id, afuera: [] };
  }
  function celQuitar(c, id) { c = copiaCel(c); sacarCel(c, id); return { c: c, sel: null, afuera: id === 'resumen' ? [id] : [] }; }
  // Sobre otro widget se intercambian; sobre una página, va al final.
  function celMover(c, id, en) {
    var a, b, i, j;
    if (id === en) return { c: c, sel: id, afuera: [] };
    if (typeof en === 'number') {
      if (M.pagina(c, id) !== en && c.p[en].length >= M.POR_PAGINA) return { c: c, sel: id, afuera: [] };
      c = copiaCel(c); sacarCel(c, id); c.p[en].push(id);
      return { c: c, sel: id, afuera: [] };
    }
    c = copiaCel(c); a = M.pagina(c, id); b = M.pagina(c, en); i = c.p[a].indexOf(id); j = c.p[b].indexOf(en);
    c.p[a][i] = en; c.p[b][j] = id;
    return { c: c, sel: id, afuera: [] };
  }

  var N = { celCatalogo: celCatalogo, celPoner: celPoner, celQuitar: celQuitar, celMover: celMover, mover: mover, agrandar: agrandar, achicar: achicar, puedeFila: puedeFila, fila: fila, quitar: quitar, poner: poner, catalogo: catalogo, moverInvitado: moverInvitado,
    sacarInvitado: sacarInvitado, fijar: fijar, soloAlUsar: soloAlUsar, invitar: invitar }, k;
  for (k in N) M[k] = N[k];
  if (enNode) module.exports = M;
})();
