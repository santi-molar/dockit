// Inicio como cuadrícula (docs/PLAN-0.6.0.md). En la tablet, 8 columnas y 4 filas, más altas sin los controles de música; el
// celular está más abajo, en "En el celular". Una distribución es una lista de { id, f, c, z }: fila, columna y tamaño de cada widget. Los accesos directos ocupan un
// casillero cada uno y su id es 'a:' + el del acceso. Lo que nadie ocupa queda libre.
// Funciones puras, sin DOM: las usa también el servidor, para validar (server/config.js). Las prueba test/test-cuadricula.js.
(function () {
  'use strict';
  var enNode = typeof module !== 'undefined' && module.exports, L = enNode ? require('./lugares') : window.SK.lugares;
  var G = 8, COLS = 8, FILAS = 4, ACCESO = /^a:[a-z0-9-]{1,32}$/;   // G: la única separación
  // Tamaños: [filas, columnas]. a ancho, m medio, v angosto y alto, f una sola fila, h media fila, u un casillero (en las fotos, v ocupa tres filas); d, el 2 × 2 de la PC: sus m, a y g son
  // de antes de la 0.6.0 (alDia).
  var W = {
    reloj: { a: [1, 4], m: [2, 2], v: [2, 1], h: [1, 2] }, clima: { a: [2, 4], m: [2, 2], f: [1, 4] }, pc: { d: [2, 2], u: [1, 1] }, spotify: { a: [2, 4], m: [2, 2] },
    claude: { a: [2, 4], m: [2, 2] }, uso: { a: [2, 4], m: [2, 2], f: [1, 4] }, notas: { a: [2, 4], m: [2, 2] }, pomodoro: { m: [2, 2] }, mate: { m: [2, 2], u: [1, 1] },
    bateria: { m: [2, 2], h: [1, 2], u: [1, 1] }, fotos: { m: [2, 2], a: [2, 4], v: [3, 2] }
  }, UNO = { u: [1, 1] };
  // Las cuadrículas: qué widgets y tamaños admite cada una (W), y cuántas columnas y filas tiene como mucho.
  var TABLET = { W: W, cols: COLS, filas: FILAS };

  function esAcceso(id) { return typeof id === 'string' && ACCESO.test(id); }
  // q: la cuadrícula; sin ella, la de la tablet.
  function tamanos(id, q) { var w = (q || TABLET).W; return esAcceso(id) ? UNO : typeof id === 'string' && Object.prototype.hasOwnProperty.call(w, id) ? w[id] : null; }
  function medida(x, q) { return tamanos(x.id, q)[x.z]; }
  function chocan(a, b, g) {
    var p = medida(a, g), q = medida(b, g);
    return a.f < b.f + q[0] && b.f < a.f + p[0] && a.c < b.c + q[1] && b.c < a.c + p[1];
  }
  // Si x entra en l, sin contar al mismo.
  function entra(l, x, filas, q) {
    var m = medida(x, q);
    return x.f >= 0 && x.c >= 0 && x.f + m[0] <= filas && x.c + m[1] <= (q || TABLET).cols && l.every(function (y) { return y.id === x.id || !chocan(x, y, q); });
  }
  function valida(l, q) {
    var vistos = {};
    q = q || TABLET;
    return Array.isArray(l) && l.length <= q.cols * q.filas && l.every(function (x) {
      var t = x && typeof x === 'object' && tamanos(x.id, q);
      if (!t || vistos[x.id] || typeof x.z !== 'string' || !Object.prototype.hasOwnProperty.call(t, x.z) || typeof x.f !== 'number' || typeof x.c !== 'number' || x.f % 1 !== 0 || x.c % 1 !== 0) return false;
      vistos[x.id] = 1;
      return true;
    }) && l.every(function (x) { return entra(l, x, q.filas, q); });
  }

  // Hasta la 0.6.0 el de la PC tenía otros tamaños: queda en su primer casillero.
  function alDia(l) { return Array.isArray(l) ? l.map(function (x) { return x && x.id === 'pc' && typeof x.z === 'string' && x.z !== 'u' && x.z !== 'd' ? { id: 'pc', f: x.f, c: x.c, z: 'u' } : x; }) : l; }

  // ---------- En píxeles ----------
  // o: { lateral, musica }, las barras ocultas (nucleo/lugares.js, opciones). x: dónde empieza en la pantalla.
  function medidas(o) {
    var m = { x: o && o.lateral ? 8 : 72, y: 8, h: o && o.musica ? 784 : 692, filas: FILAS };
    m.w = 1272 - m.x;
    return casilleros(m, COLS);
  }
  function casilleros(m, cols) { m.cw = (m.w - G * (cols - 1)) / cols; m.ch = (m.h - G * (m.filas - 1)) / m.filas; return m; }
  // Dentro del área de contenido, en píxeles enteros.
  function caja(o, f, c, t) { return en(medidas(o), f, c, t); }
  function en(m, f, c, t) {
    var x = Math.round(c * (m.cw + G)), y = Math.round(f * (m.ch + G));
    return { x: x, y: y, w: Math.round((c + t[1]) * (m.cw + G)) - G - x, h: Math.round((f + t[0]) * (m.ch + G)) - G - y };
  }
  // { id: { x, y, w, h, z } } de lo que se ve. pan: el panel de Discord, si está abierto (de panel).
  function vista(l, o, pan) { return conPanel(l, medidas(o), TABLET, pan, {}); }
  // Con el panel abierto, lo que toca se esconde (null) o, si puede, pasa a la fila que le queda libre (achicado).
  // El casillero que presta muestra uno de los accesos tapados en lugar del de Discord.
  function conPanel(l, m, q, pan, r) {
    var p = pan && pan.presta;
    l.forEach(function (x) {
      var f = pan && toca(x, pan, q) ? achicado(x, pan, q) : null;
      if (f === -1) { r[x.id] = null; return; }
      r[x.id] = f === null ? en(m, x.f, x.c, medida(x, q)) : en(m, f, x.c, q.W[x.id].f);
      r[x.id].z = f === null ? x.z : 'f';
    });
    if (p) { r[p.a] = r[p.de]; r[p.de] = null; }
    return r;
  }

  // ---------- De fábrica, y lo que se armó antes de la cuadrícula ----------
  // lista: los accesos de la PC, para ponerlos en orden. Sin ella, la distribución sale igual pero sin accesos.
  function original(lista, conReloj) {
    var l = L.orden(lista || []), r = l.slice(0, 12).map(function (a, i) { return { id: 'a:' + a.id, f: Math.floor(i / 4), c: i % 4, z: 'u' }; });
    if (conReloj !== false) r.push({ id: 'reloj', f: 3, c: 0, z: 'a' });
    return r.concat([{ id: 'clima', f: 0, c: 4, z: 'a' }, { id: 'pc', f: 2, c: 4, z: 'u' }, { id: 'notas', f: 2, c: 6, z: 'm' }], l.slice(12, 15).map(function (a, i) { return { id: 'a:' + a.id, f: i ? 3 : 2, c: i === 1 ? 4 : 5, z: 'u' }; }));
  }
  // Los 4 lugares de antes (nucleo/lugares.js) pasan a su zona de 2 × 4: un ancho la ocupa entera, y un medio, 2 × 2. Los
  // accesos elegidos conservan su orden y sus columnas; los que iban por defecto llenan la zona.
  function convertir(e, dir, lista, conReloj) {
    var r = [], ocupado = [], usados = {}, hay = {}, elegidos = {}, resto;
    (lista || []).forEach(function (a) { hay[a.id] = a; });
    // Los que ya no están no cuentan: si se borraron todos, es como no haber elegido. Sin la lista no se sabe, y quedan los lugares.
    ['dir1', 'dir2'].forEach(function (id) {
      var ids = (dir && dir[id]) || [], p = L.donde(e, id);
      if (!p) return;
      ids = ids.slice(0, L.cuantos(!!e.q[p.q].a, !!e.q[p.q].t));
      elegidos[id] = lista && lista.length ? ids.filter(function (k) { return hay[k]; }) : ids;
    });
    resto = L.orden(lista || []).filter(function (a) { return (elegidos.dir1 || []).concat(elegidos.dir2 || []).indexOf(a.id) < 0; });
    function toma(f, c, a) {
      ocupado.push({ id: 'a:x' + ocupado.length, f: f, c: c, z: 'u' });
      if (!a) return;
      usados[a.id] = 1;
      r.push({ id: 'a:' + a.id, f: f, c: c, z: 'u' });
    }
    function accesos(id, q, h) {
      var c = e.q[q], ids = elegidos[id], f0 = q % 2 * 2, c0 = (q < 2 ? 0 : 4) + (c.a ? 0 : h * 2), cols = c.a ? 4 : 2, n = c.t || !c.a ? 4 : 8, l, i;
      if (ids.length) {
        cols = c.a ? 3 : 2;
        l = ids.filter(function (k) { return !usados[k]; }).map(function (k) { return hay[k]; });   // uno que está en los dos no deja un hueco
        n = l.length;
      }
      for (i = 0; i < n; i++) toma(f0 + Math.floor(i / cols), c0 + i % cols, ids.length ? l[i] : resto.shift());
    }
    e.q.forEach(function (c, q) {
      c.m.forEach(function (id, h) { if (id && W[id]) r.push({ id: id, f: q % 2 * 2, c: (q < 2 ? 0 : 4) + (c.a ? 0 : h * 2), z: W[id].u ? 'u' : c.a ? 'a' : 'm' }); });
    });
    ocupado = r.slice();
    ['dir1', 'dir2'].forEach(function (id) { var p = L.donde(e, id); if (p) accesos(id, p.q, p.h); });
    if (conReloj !== false) reloj(r, ocupado, L.relojGrande(e));
    return r;
  }
  // El grande iba abajo a la izquierda. El de la barra lateral va al primer lugar libre donde entre, desde abajo.
  function reloj(r, ocupado, grande) {
    var hay = false;
    ['a', 'm', 'v'].forEach(function (z) {
      var f, c, x;
      for (f = grande ? 3 : 4 - W.reloj[z][0]; f >= 0 && !hay; f--) for (c = 0; c < COLS && !hay; c++) {
        x = { id: 'reloj', f: f, c: c, z: z };
        if (entra(ocupado, x, 4)) { hay = true; r.push(x); }
      }
    });
  }
  // La distribución que corresponde a una configuración (config.interfaz).
  function de(i, lista) {
    var g = alDia(i.inicio && i.inicio.tablet), e = i.lugares, d = i.directos || {}, conReloj = i.reloj !== 'ninguno';
    if (g && valida(g)) return g;
    if (e && L.valida(e)) return convertir(e, d, lista, conReloj);
    return (d.dir1 && d.dir1.length) || (d.dir2 && d.dir2.length) ? convertir(L.original(), d, lista, conReloj) : original(lista, conReloj);
  }
  function donde(l, id) { return l.filter(function (x) { return x.id === id; })[0] || null; }
  // ---------- Discord al usarlo ----------
  // No es un widget: se abre al tocar su acceso, sobre lo que haya. config.interfaz.discord = { tablet: { t, l }, celular: { t, l } }.
  // t: las filas, 2 (completo; en el celular, la pantalla entera) o 1 (solo los botones). l: dónde, [fila, lado], o null: automático.
  // Lo que necesita panel(), o null si ocupa la pantalla entera. n: la página del celular a la vista.
  function abre(i, movil, grande, n) {
    var d = (i.discord && i.discord[movil ? 'celular' : 'tablet']) || { t: 2, l: null }, q = movil ? hoja(grande, n) : TABLET, f = d.l && d.l[0];
    if (movil && d.t === 2) return null;
    // Con accesos grandes, la primera página tiene 2 filas y la otra 3: arriba es arriba y abajo es abajo en las dos.
    if (movil && grande) f = f ? q.filas - 1 : 0;
    if (!movil && d.t === 2) f = f > 1 ? 2 : 0;
    return { q: q, t: d.t, l: d.l && [Math.min(f, q.filas - d.t), d.l[1] ? q.cols / 2 : 0] };
  }
  // Dónde se abre, sobre lo que haya en la distribución l: la mitad del ancho. En automático, por orden: no tapar favoritos (el de
  // Discord sí se puede), con una sola fila no esconder widgets, incluir su acceso, no cortar un widget por la mitad, quedar cerca del
  // acceso y tapar pocos widgets. lista: los accesos de la PC. o: de abre().
  // { f, c, t: [filas, columnas], presta }. presta: { de, a }, si tapa accesos y el de Discord queda a la vista: su casillero muestra uno de los tapados
  function panel(l, lista, o) {
    var hay = {}, mejor = null, q = (o && o.q) || TABLET, t = [(o && o.t) || 2, q.cols / 2], f, c, d, tapados;
    (lista || []).forEach(function (a) { hay['a:' + a.id] = a; });
    l = l.filter(function (x) { return !esAcceso(x.id) || hay[x.id]; });   // uno borrado en la PC no se ve: no cuenta
    d = l.filter(function (x) { return hay[x.id] && L.esDiscord(hay[x.id]); })[0];
    function probar(p) {
      p.puntos = 0;
      l.forEach(function (x) { p.puntos += estorbo(x, p, x !== d && hay[x.id], q); });
      if (d) p.puntos += lejos(p, d);
      if (!mejor || p.puntos < mejor.puntos) mejor = p;
    }
    if (o && o.l) probar({ f: o.l[0], c: o.l[1], t: t });
    else for (f = 0; f + t[0] <= q.filas; f++) for (c = 0; c + t[1] <= q.cols; c++) probar({ f: f, c: c, t: t });
    delete mejor.puntos;
    if (d && !toca(d, mejor, q)) {
      tapados = l.filter(function (x) { return hay[x.id] && toca(x, mejor, q); });
      if (tapados.length) mejor.presta = { de: d.id, a: tapados[0].id };
    }
    return mejor;
  }
  function toca(x, p, q) { var m = medida(x, q); return x.f < p.f + p.t[0] && p.f < x.f + m[0] && x.c < p.c + p.t[1] && p.c < x.c + m[1]; }
  // La fila en la que sigue a la vista un widget que toca el panel de una fila, si tiene un tamaño de una sola y le entra en su propio
  // lugar; si no, -1.
  function achicado(x, p, q) {
    var m = medida(x, q), una = tamanos(x.id, q).f, f;
    if (p.t[0] === 1 && una && una[1] === m[1]) for (f = x.f; f < x.f + m[0]; f++) if (f !== p.f) return f;
    return -1;
  }
  // Lo que cuesta tapar x. acceso: el de la PC, si es uno y no es el de Discord.
  function estorbo(x, p, acceso, q) {
    var m = medida(x, q), una = p.t[0] === 1, n;
    if (!toca(x, p, q)) return 0;
    if (esAcceso(x.id)) return acceso && acceso.favorito ? 1e8 : una && acceso ? 1 : 0;
    if (una) return achicado(x, p, q) >= 0 ? 4 : 1e7;
    n = (Math.min(x.f + m[0], p.f + p.t[0]) - Math.max(x.f, p.f)) * (Math.min(x.c + m[1], p.c + p.t[1]) - Math.max(x.c, p.c));
    return (m[0] * m[1] - n) * 1e4 + 10;
  }
  function lejos(p, d) {
    var n = Math.max(p.f - d.f, d.f - p.f - p.t[0] + 1, 0) + Math.max(p.c - d.c, d.c - p.c - p.t[1] + 1, 0);
    return (n ? 1e6 : 0) + n * 100 + Math.abs(d.f - p.f) + Math.abs(p.c + (p.t[1] - 1) / 2 - d.c) / 10;   // a igualdad, con el acceso arriba y al medio
  }

  // El panel de la PC y el de la batería (id): 2 × 2, o 3 × 3 en el celular. Nunca tapa su widget, que también lo cierra. Primero, sobre lugares libres; si no
  // hay, tapando lo menos posible, sin cortar widgets ni tapar favoritos, y cerca.
  function panelDe(id, l, lista, q) {
    var t = q ? [3, 3] : [2, 2], hay = {}, yo = donde(l, id), mejor = null, f, c, p;
    q = q || TABLET;
    (lista || []).forEach(function (a) { hay['a:' + a.id] = a; });
    function puntos(p) {
      return l.reduce(function (n, x) {
        if (x === yo || (esAcceso(x.id) && !hay[x.id]) || !toca(x, p, q)) return n;
        return n + (esAcceso(x.id) ? (hay[x.id].favorito ? 1e8 : 2e3) : 5e3 + estorbo(x, p, null, q));
      }, lejos(p, yo) % 1e6);
    }
    for (f = 0; f + t[0] <= q.filas; f++) for (c = 0; c + t[1] <= q.cols; c++) {
      p = { f: f, c: c, t: t };
      if (toca(yo, p, q)) continue;
      p.n = puntos(p);
      if (!mejor || p.n < mejor.n) mejor = p;
    }
    delete mejor.n;
    return mejor;
  }

  // ---------- En el celular ----------
  // Dos páginas de 3 filas × 8 columnas. Con «accesos grandes», la primera es de 2 × 4 y solo de accesos; la segunda no cambia. Cada
  // modo recuerda su orden: config.interfaz.inicio.celular = { grande, normal: [página 1, página 2] | null, grandes: igual }; null,
  // el que corresponda (deCelular). g: grande, el alto entero.
  var CEL = { cols: 8, filas: 3, W: {
    reloj: { a: [1, 4], m: [2, 2], h: [1, 2] }, clima: { g: [3, 4], m: [2, 2], f: [1, 4] }, pc: { d: [2, 2], u: [1, 1] }, spotify: { g: [3, 3], m: [2, 2] },
    claude: { g: [3, 3], m: [2, 2] }, uso: { g: [3, 3], m: [2, 2], f: [1, 4] }, notas: { g: [3, 3], m: [2, 2] }, pomodoro: { g: [3, 3], m: [2, 2] }, mate: { m: [2, 2], u: [1, 1] },
    bateria: { m: [2, 2], h: [1, 2], u: [1, 1] }, fotos: { m: [2, 2], a: [2, 4], v: [3, 2] }
  } }, GRANDES = { cols: 4, filas: 2, W: {} };

  function hoja(grande, n) { return grande && !n ? GRANDES : CEL; }   // la cuadrícula de la página n
  function paginasValidas(p, grande) {
    var vistos = {};
    return Array.isArray(p) && p.length === 2 && p.every(function (l, n) {
      return valida(l, hoja(grande, n)) && l.every(function (x) { if (vistos[x.id]) return false; vistos[x.id] = 1; return true; });
    });
  }
  function celularValido(c) {
    return !!c && typeof c === 'object' && typeof c.grande === 'boolean' && (c.normal === null || paginasValidas(c.normal, false)) && (c.grandes === null || paginasValidas(c.grandes, true));
  }
  // ancho: el de la pantalla del celular, que cambia con cada modelo; el alto siempre es 360.
  function medidasCelular(o, ancho, q) {
    var x = o && o.lateral ? 8 : 72;
    return casilleros({ x: x, y: 8, w: ancho - 8 - x, h: o && o.musica ? 344 : 276, filas: q.filas }, q.cols);
  }
  // { id: { x, y, w, h, z, p } } de las dos páginas. d: { grande, p }. pan: el panel de Discord, abierto en la página pag.
  function vistaCelular(d, o, ancho, pan, pag) {
    var r = {};
    d.p.forEach(function (l, n) {
      var q = hoja(d.grande, n);
      conPanel(l, medidasCelular(o, ancho, q), q, n === pag ? pan : null, r);
      l.forEach(function (x) { if (r[x.id]) r[x.id].p = n; });
    });
    return r;
  }
  function originalCelular(grande, lista, conReloj) {
    var l = L.orden(lista || []), cols = 4, p;
    function accesos(desde, n, f, c) { return l.slice(desde, desde + n).map(function (a, i) { return { id: 'a:' + a.id, f: f + Math.floor(i / cols), c: c + i % cols, z: 'u' }; }); }
    p = grande ? [accesos(0, 8, 0, 0), [{ id: 'clima', f: 0, c: 0, z: 'g' }, { id: 'pc', f: 0, c: 4, z: 'u' }, { id: 'notas', f: 0, c: 6, z: 'm' }].concat(l.slice(8, 11).map(function (a, i) { return { id: 'a:' + a.id, f: i ? 1 : 0, c: i === 1 ? 4 : 5, z: 'u' }; }))] :
      [accesos(0, 8, 0, 0).concat({ id: 'clima', f: 0, c: 4, z: 'g' }), [{ id: 'notas', f: 0, c: 0, z: 'g' }, { id: 'pomodoro', f: 0, c: 3, z: 'g' }, { id: 'pc', f: 0, c: 6, z: 'u' }].concat(l.slice(8, 13).map(function (a, i) { return { id: 'a:' + a.id, f: Math.floor((i + 1) / 2), c: 6 + (i + 1) % 2, z: 'u' }; }))];
    if (conReloj !== false) p[grande ? 1 : 0].push({ id: 'reloj', f: 2, c: grande ? 4 : 0, z: 'a' });
    return p;
  }
  // Las páginas de hasta 3 widgets en fila de antes (config.interfaz.celular): cada uno conserva su página y su orden. El resumen son
  // 4 columnas, con el clima arriba y la PC abajo; los accesos, las que tenían; los demás, 3, o 2 si no hay lugar.
  // justo: en la primera página, todos de 2, para que entre el reloj.
  function convertirCelular(e, lista, conReloj, justo) {
    var usados = {}, ocupado = [[], []], p = e.p.filter(function (x) { return x.length; }).map(function (ids, n) {
      var r = [], c = 0, libres = COLS;
      function minimo(id) { return id === 'resumen' ? 4 : L.esDirecto(id) ? L.columnas(ids) : 2; }
      ids.forEach(function (id) { libres -= minimo(id); });
      ids.forEach(function (id) {
        var w = minimo(id), k = 0, i;
        if (id === 'resumen') r.push({ id: 'clima', f: 0, c: c, z: 'f' }, { id: 'pc', f: 1, c: c, z: 'u' });
        else if (L.esDirecto(id)) {
          for (i = 0; i < 3 * w; i++) ocupado[n].push({ id: 'a:x' + ocupado[n].length, f: Math.floor(i / w), c: c + i % w, z: 'u' });   // su lugar, aunque sobre
          L.directosCelular(lista || [], e, id).forEach(function (a) {
            if (usados[a.id]) return;
            usados[a.id] = 1;
            r.push({ id: 'a:' + a.id, f: Math.floor(k / w), c: c + k % w, z: 'u' });
            k++;
          });
        } else {
          if (libres && !(justo && !n)) { w = 3; libres--; }
          r.push({ id: id, f: 0, c: c, z: CEL.W[id].u ? 'u' : w === 3 ? 'g' : 'm' });
        }
        c += w;
      });
      ocupado[n] = ocupado[n].concat(r.filter(function (x) { return !esAcceso(x.id); }));
      return r;
    });
    while (p.length < 2) p.push([]);
    if (conReloj !== false && !relojCelular(p, ocupado) && !justo) return convertirCelular(e, lista, conReloj, true);
    return p;
  }
  // El de la barra lateral va al primer lugar libre donde entre, desde abajo: el largo o, si no, el cuadrado.
  function relojCelular(p, ocupado) {
    var hay = false;
    [0, 1].forEach(function (n) {
      ['a', 'm'].forEach(function (z) {
        var f, c, x;
        for (f = CEL.filas - 1; f >= 0 && !hay; f--) for (c = 0; c < COLS && !hay; c++) {
          x = { id: 'reloj', f: f, c: c, z: z };
          if (entra(ocupado[n], x, CEL.filas, CEL)) { hay = true; p[n].push(x); }
        }
      });
    });
    return hay;
  }
  // Lo que se ve en el celular con una configuración: { grande, p: [página 1, página 2] }.
  function deCelular(i, lista) {
    var g = i.inicio && i.inicio.celular, e = i.celular, conReloj = i.reloj !== 'ninguno', grande, p;
    if (g) g = { grande: g.grande, normal: g.normal && g.normal.map(alDia), grandes: g.grandes && g.grandes.map(alDia) };   // la copia guardada en el dispositivo puede ser de antes
    if (g && !celularValido(g)) g = null;
    grande = !!(g && g.grande);
    p = g && (grande ? g.grandes : g.normal);
    if (!p) p = !grande && L.celularValido(e) && JSON.stringify([e.p, e.dir1, e.dir2]) !== DE_ANTES ? convertirCelular(e, lista, conReloj) : originalCelular(grande, lista, conReloj);
    return { grande: grande, p: p };
  }
  var DE_ANTES = (function (e) { return JSON.stringify([e.p, e.dir1, e.dir2]); })(L.celularOriginal());   // nunca se tocó: va el nuevo
  function dondeCelular(i, id) { var d = deCelular(i); return donde(d.p[0].concat(d.p[1]), id); }

  var M = { TABLET: TABLET, en: en, CEL: CEL, GRANDES: GRANDES, hoja: hoja, celularValido: celularValido, medidasCelular: medidasCelular, vistaCelular: vistaCelular, originalCelular: originalCelular, deCelular: deCelular, dondeCelular: dondeCelular,
    W: W, G: G, esAcceso: esAcceso, tamanos: tamanos, entra: entra, valida: valida, medidas: medidas, caja: caja, vista: vista, original: original, de: de, donde: donde, abre: abre, panel: panel, panelDe: panelDe, alDia: alDia, achicado: achicado, toca: toca };
  if (enNode) { module.exports = M; return; }

  var SK = window.SK, U = { de: null, l: null };
  // Qué widgets hay en Inicio y en qué tamaño ({ z }, o undefined), sin mirar los accesos. Se pregunta seguido: se guarda
  // hasta que cambie la configuración.
  M.puesto = function (id) {
    var i = SK.interfaz(), d, r = {};
    if (U.de === i) return U.l[id];
    if (SK.movil) d = deCelular(i).p;
    (d ? d[0].concat(d[1]) : de(i, [])).forEach(function (x) { r[x.id] = x; });
    U = { de: i, l: r };
    return r[id];
  };
  M.fijo = function (id) { return !!M.puesto(id); };
  SK.cuadricula = M;
})();
