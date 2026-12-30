// Organizar la cuadrícula de Inicio desde la PC (/pc, Personalización): agregar, mover, cambiar de tamaño, reemplazar y quitar. Lo dibuja
// pc-organizar.js. Funciones puras, sin DOM: cada una devuelve una distribución nueva, o null si no entra. Los demás se corren solos para
// hacer lugar, sin cambiar de tamaño y moviéndose lo menos posible. Las prueba test/test-cuadricula.js.
//   d: { movil, grande, p: [lista de cada página] }. La tablet tiene una sola página; las listas son las de nucleo/cuadricula.js.
(function () {
  'use strict';
  var enNode = typeof module !== 'undefined' && module.exports, Q = enNode ? require('./nucleo/cuadricula') : window.SK.cuadricula;
  var TOPE = 1500;   // cuántas combinaciones se prueban antes de darse por vencido

  function hoja(d, p) { return d.movil ? Q.hoja(d.grande, p) : Q.TABLET; }   // la cuadrícula de la página p
  function donde(d, id) {
    var r = null;
    d.p.forEach(function (l, p) { l.forEach(function (x) { if (x.id === id) r = { p: p, x: x }; }); });
    return r;
  }
  function quitar(d, id) { return { movil: d.movil, grande: d.grande, p: d.p.map(function (l) { return l.filter(function (x) { return x.id !== id; }); }) }; }
  // Los tamaños que puede tener un widget en ese dispositivo ({ z: [filas, columnas] }), y sus nombres del más grande al más chico.
  function medidas(d, id) { return Q.tamanos(id, d.movil ? Q.CEL : Q.TABLET); }
  function area(t) { return t[0] * t[1]; }
  function tamanos(d, id) { var t = medidas(d, id); return Object.keys(t).sort(function (a, b) { return area(t[b]) - area(t[a]); }); }
  // En qué orden se prueban al agregarlo: primero 2 × 2 (el reloj, 1 × 4) y después los que no son más grandes.
  function preferidos(d, id) {
    var t = medidas(d, id), l = tamanos(d, id), z = id === 'reloj' ? 'a' : 'm';
    return l.indexOf(z) < 0 ? l : [z].concat(l.filter(function (x) { return x !== z && area(t[x]) <= area(t[z]); }));
  }

  // ---------- Hacer lugar ----------
  // Un tablero es { m: { id: lugar }, o: [ocupados de cada página] }. Un lugar es { p, f, c, z, b }; b son sus casilleros, un bit por cada
  // uno (la página más grande tiene 32).
  function lugar(d, id, p, f, c, z) {
    var h = d.p[p] && hoja(d, p), t = h && Q.tamanos(id, h), b = 0, i;
    if (!t || !t[z] || f < 0 || c < 0 || f + t[z][0] > h.filas || c + t[z][1] > h.cols) return null;
    for (i = 0; i < t[z][0]; i++) b |= (1 << t[z][1]) - 1 << c + (f + i) * h.cols;
    return { p: p, f: f, c: c, z: z, b: b };
  }
  function tablero(d) {
    var T = { m: {}, o: [0, 0] };
    d.p.forEach(function (l, p) { l.forEach(function (x) { pon(T, x.id, lugar(d, x.id, p, x.f, x.c, x.z)); }); });
    return T;
  }
  function pon(T, id, q) { T.m[id] = q; T.o[q.p] |= q.b; }
  function sin(T, ids) {
    var R = { m: {}, o: [0, 0] };
    Object.keys(T.m).forEach(function (k) { if (ids.indexOf(k) < 0) pon(R, k, T.m[k]); });
    return R;
  }
  function libre(T, q) { return !(T.o[q.p] & q.b); }
  function chocan(a, b) { return a.p === b.p && !!(a.b & b.b); }
  function lejos(a, b) { return Math.abs(a.f - b.f) + Math.abs(a.c - b.c) + (a.p === b.p ? 0 : 20); }
  // Todos los lugares de ese tamaño, del más cercano a de al más lejano.
  function sitios(d, id, z, de) {
    var r = [];
    d.p.forEach(function (l, p) {
      var h = hoja(d, p), f, c, q;
      for (f = 0; f < h.filas; f++) for (c = 0; c < h.cols; c++) if ((q = lugar(d, id, p, f, c, z))) { q.n = lejos(q, de); r.push(q); }
    });
    return r.sort(function (a, b) { return a.n - b.n; });
  }
  // Primero los más grandes; los accesos, en su orden.
  function enOrden(d, T, l) {
    return l.slice().sort(function (a, b) {
      var x = T.m[a], y = T.m[b];
      return area(medidas(d, b)[y.z]) - area(medidas(d, a)[x.z]) || (Q.esAcceso(a) && Q.esAcceso(b) ? x.p - y.p || x.f - y.f || x.c - y.c : 0);
    });
  }
  // Cada uno de l, al lugar libre más cercano a donde estaba en T.
  function repartir(d, base, T, l) {
    var R = sin(base, []);
    return enOrden(d, T, l).every(function (k) {
      var q = sitios(d, k, T.m[k].z, T.m[k]).filter(function (s) { return libre(R, s); })[0];
      if (q) pon(R, k, q);
      return !!q;
    }) ? R : null;
  }
  // Lo mismo, pero probando combinaciones.
  function buscar(d, base, T, l) {
    var n = 0, v = enOrden(d, T, l).map(function (k) { return { k: k, s: sitios(d, k, T.m[k].z, T.m[k]) }; });
    function seguir(R, i) {
      var j, N, r;
      if (i === v.length) return R;
      if (++n > TOPE) return null;
      for (j = 0; j < v[i].s.length; j++) if (libre(R, v[i].s[j])) {
        N = sin(R, []);
        pon(N, v[i].k, v[i].s[j]);
        if ((r = seguir(N, i + 1))) return r;
      }
      return null;
    }
    return seguir(base, 0);
  }
  // id va en q y los demás le hacen lugar. Si ya estaba puesto, primero se prueba que los que pisa vayan a donde estaba él.
  function hacerLugar(d, T, id, q) {
    var O = sin(T, [id]), ks = Object.keys(O.m), sale = ks.filter(function (k) { return chocan(q, O.m[k]); }), de = T.m[id], R, u, grandes;
    function queda(l) { var N = sin(O, l); pon(N, id, q); return N; }
    function chicos(R) {   // los de un casillero, al final: donde estaban o, si no, cerca
      var m = [];
      if (!R) return null;
      R = sin(R, []);
      u.forEach(function (k) { if (libre(R, O.m[k])) pon(R, k, O.m[k]); else m.push(k); });
      return repartir(d, R, O, m);
    }
    if (!sale.length) return queda([]);
    if (de) {
      R = queda(sale);
      if (sale.every(function (k) {
        var y = O.m[k], s = lugar(d, k, de.p, y.f - q.f + de.f, y.c - q.c + de.c, y.z);
        if (!s || !libre(R, s)) return false;
        pon(R, k, s);
        return true;
      })) return R;
    }
    u = ks.filter(function (k) { return O.m[k].z === 'u'; });
    grandes = ks.filter(function (k) { return O.m[k].z !== 'u'; });
    return repartir(d, queda(sale), O, sale) ||
      chicos(buscar(d, queda(u.concat(sale)), O, sale.filter(function (k) { return u.indexOf(k) < 0; }))) ||
      chicos(buscar(d, queda(ks), O, grandes));
  }
  // De vuelta a listas, en el orden en que estaban; uno nuevo, al final.
  function listas(d, T) {
    var ids = d.p.reduce(function (a, l) { return a.concat(l.map(function (x) { return x.id; })); }, []), r = { movil: d.movil, grande: d.grande, p: d.p.map(function () { return []; }) };
    ids.concat(Object.keys(T.m).filter(function (k) { return ids.indexOf(k) < 0; })).forEach(function (k) {
      var q = T.m[k];
      if (q) r.p[q.p].push({ id: k, f: q.f, c: q.c, z: q.z });
    });
    return r;
  }

  // ---------- Lo que usa la página ----------
  // id con la esquina en (f, c) de la página p, y los demás donde entren.
  function acomodar(d, id, p, f, c, z) {
    var q = lugar(d, id, p, f, c, z), R = q && hacerLugar(d, tablero(d), id, q);
    return R && listas(d, R);
  }
  function seMovieron(T, R, id) { return Object.keys(T.m).filter(function (k) { var a = T.m[k], b = R.m[k]; return k !== id && b && (a.p !== b.p || a.b !== b.b); }); }
  // A quiénes hubo que correr para llegar de d a r, sin contar a id.
  function movidos(d, r, id) { return seMovieron(tablero(d), tablero(r), id); }
  function costo(d, T, R, id) {
    return seMovieron(T, R, id).reduce(function (n, k) { return n + (Q.esAcceso(k) ? 1 : 2 + area(medidas(d, k)[T.m[k].z])) + lejos(T.m[k], R.m[k]) / 10; }, 0);
  }
  // El lugar que menos cosas mueve. en: { p, f, c }, un casillero que tiene que ocupar. toca: tiene que seguir ocupando algo de donde estaba.
  function mejor(d, id, z, en, toca) {
    var T = tablero(d), yo = T.m[id], b = null, menos = 1e9;
    sitios(d, id, z, en || yo || { p: d.movil ? 1 : 0, f: 0, c: 0 }).forEach(function (q) {
      var R, n;
      if ((en && !(q.p === en.p && q.b & 1 << en.c + en.f * hoja(d, q.p).cols)) || (toca && !chocan(q, yo))) return;
      n = yo ? lejos(q, yo) / 10 : 0;
      if (n >= menos || !(R = hacerLugar(d, T, id, q))) return;
      n += costo(d, T, R, id);
      if (n < menos) { b = R; menos = n; }
    });
    return b && listas(d, b);
  }
  // Uno nuevo justo encima de otro igual de grande lo reemplaza: a quién, o null. Los que ya están cambian de lugar entre sí.
  function encima(d, id, p, f, c, z) {
    var h = hoja(d, p), t = Q.tamanos(id, h);
    if (donde(d, id) || !t || !t[z]) return null;
    return d.p[p].filter(function (y) { var u = Q.tamanos(y.id, h)[y.z]; return y.f === f && y.c === c && u[0] === t[z][0] && u[1] === t[z][1]; }).map(function (y) { return y.id; })[0] || null;
  }
  function reemplazar(d, fuera, id, z) {
    var de = donde(d, fuera), r = quitar(d, fuera);
    r.p[de.p].push({ id: id, f: de.x.f, c: de.x.c, z: z });
    return r;
  }

  var M = { hoja: hoja, donde: donde, quitar: quitar, medidas: medidas, tamanos: tamanos, preferidos: preferidos, acomodar: acomodar, movidos: movidos, mejor: mejor, encima: encima, reemplazar: reemplazar };
  if (enNode) module.exports = M; else window.SK.organizar = M;
})();
