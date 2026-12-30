// Inicio como era antes de la cuadrícula (0.5.0): cuatro lugares en la tablet y dos páginas de hasta 3 widgets en el celular. Solo para
// leer lo que ya estaba guardado, que nucleo/cuadricula.js convierte: ya no se edita ni se dibuja así. También, qué accesos van primero.
// Funciones puras, sin DOM, que también usa el servidor (server/config.js).
//
// Distribución de la tablet: { q: [4 lugares], inv: { discord: [q, h], lol: [q, h] } }.
//   Lugares: 0 arriba a la izquierda, 1 abajo a la izquierda, 2 arriba a la derecha, 3 abajo a la derecha.
//   Cada uno es { a: 1, m: [id, null] } (un ancho) o { a: 0, m: [id | null, id | null] } (dos medios).
//   t: 1, solo abajo a la izquierda y con accesos directos (dir1, dir2): 3 en fila, y el reloj grande debajo.
//   inv: los que se ven "solo al usarlos" y el lugar que toman prestado. h: 0 o 1 (qué mitad); null, el lugar entero.
(function () {
  'use strict';
  // Lo que cambia las medidas, sacado de config.interfaz: { lateral, musica }, si están ocultas. Hasta la 0.6.2 era lo mismo para los
  // dos dispositivos, y la copia que guardan puede ser de antes.
  function opciones(i, movil) { var b = i.ocultar || {}; b = b[movil ? 'celular' : 'tablet'] || b; return { lateral: !!b.lateral, musica: !!b.musica }; }
  // tam: 'a' solo ancho, 'm' solo medio, 'am' los dos. uso: puede verse solo al usarlo.
  var W = {
    dir1: { tam: 'am' }, dir2: { tam: 'am' }, clima: { tam: 'am' }, pc: { tam: 'am' }, pomodoro: { tam: 'm' },
    spotify: { tam: 'am' }, claude: { tam: 'am' }, notas: { tam: 'am' },
    discord: { tam: 'a', uso: 1 }, lol: { tam: 'm', uso: 1 }
  };

  // La de fábrica: los accesos directos a la izquierda (6 y 3 en fila, con el reloj grande), el clima y la PC a la derecha.
  function original() {
    var inv = { discord: [1, null], lol: [0, 1] }, k;
    for (k in inv) if (!W[k]) delete inv[k];
    return { q: [{ a: 1, m: ['dir1', null] }, { a: 1, m: ['dir2', null], t: 1 }, { a: 1, m: ['clima', null] }, { a: 1, m: ['pc', null] }],
      inv: inv };
  }
  function esDirecto(id) { return id === 'dir1' || id === 'dir2'; }
  function puede(id, tam) { return W[id].tam.indexOf(tam) >= 0; }

  // Dónde está puesto: { q, h, ancho } o null.
  function donde(e, id) {
    var q, h;
    for (q = 0; q < 4; q++) for (h = 0; h < 2; h++) if (e.q[q].m[h] === id) return { q: q, h: h, ancho: !!e.q[q].a };
    return null;
  }
  // Dos que aparecen al usarlos no comparten lugar. Devuelve el que ya está ahí, o null.
  function choca(e, id, q, h) {
    var k, p;
    for (k in e.inv) { p = e.inv[k]; if (k !== id && p[0] === q && (p[1] == null || h == null || p[1] === h)) return k; }
    return null;
  }
  // Una distribución guardada que no cierra (versión vieja, a medio escribir) no se usa.
  function valida(e) {
    var vistos = {}, q, h, c, id, p;
    function nuevo(k) { if (!W[k] || vistos[k]) return false; vistos[k] = 1; return true; }
    if (!e || !e.q || e.q.length !== 4 || !e.inv) return false;
    for (q = 0; q < 4; q++) {
      c = e.q[q];
      if (!c || !c.m || c.m.length !== 2 || (c.a && (!c.m[0] || c.m[1]))) return false;
      if (c.t && !(q === 1 && c.a && esDirecto(c.m[0]))) return false;
      for (h = 0; h < 2; h++) { id = c.m[h]; if (id && (!nuevo(id) || !puede(id, c.a ? 'a' : 'm'))) return false; }
    }
    for (id in e.inv) {
      p = e.inv[id];
      if (!nuevo(id) || !W[id].uso || !p || !(p[0] >= 0 && p[0] < 4 && p[0] % 1 === 0)) return false;
      if (W[id].tam === 'a' ? p[1] !== null : p[1] !== 0 && p[1] !== 1) return false;
      if (choca(e, id, p[0], p[1])) return false;
    }
    return true;
  }

  // El reloj grande va abajo a la izquierda, debajo de los accesos directos en fila.
  function relojGrande(e) { return !!e.q[1].t; }

  // ---------- Qué accesos se ven ----------
  // Los favoritos (se marcan en la PC) van primero, en el orden de la lista; si hay menos de 4, los demás siguen
  // desde el primer lugar libre. Una lista guardada antes de los favoritos (sin el campo) usa los 4 primeros.
  function orden(l) {
    var viejo = l.length && l[0].favorito === undefined;
    function fav(a, i) { return viejo ? i < 4 : !!a.favorito; }
    return l.filter(fav).concat(l.filter(function (a, i) { return !fav(a, i); }));
  }
  function elegidos(l, ids) { return (ids || []).map(function (k) { return l.filter(function (a) { return a.id === k; })[0]; }).filter(Boolean); }
  // Cuántos accesos entran: 6 en un ancho, 3 en una fila y 4 en un medio.
  function cuantos(ancho, fila) { return fila ? 3 : ancho ? 6 : 4; }
  function esDiscord(a) { return a.id === 'discord' || /^discord( ptb| canary)?$/i.test(a.name); }

  // ---------- En el celular, antes de la cuadrícula ----------
  // { p: [página 1, página 2], dir1: [ids de accesos], dir2: [...] }. Cada página, hasta 3 widgets de izquierda a derecha, que la
  // llenan. Los accesos directos ocupan lo que sobra: solos, 5 × 3; con otro al lado, 4 × 3; entre tres, 2 × 3.
  // resumen: el clima, y la PC, en una columna.
  var CELULAR = ['dir1', 'dir2', 'resumen', 'spotify', 'pomodoro', 'claude', 'notas'], POR_PAGINA = 3, FILAS = 3;
  function celularOriginal() { return { p: [['dir1', 'resumen'], []], dir1: [], dir2: [] }; }
  function celularValido(c) {
    var vistos = {};
    return !!c && Array.isArray(c.p) && c.p.length === 2 && Array.isArray(c.dir1) && Array.isArray(c.dir2) && c.p.every(function (p) {
      return Array.isArray(p) && p.length <= POR_PAGINA && p.every(function (id) { if (CELULAR.indexOf(id) < 0 || vistos[id]) return false; vistos[id] = 1; return true; });
    });
  }
  // En qué página está: 0, 1 o -1.
  function pagina(c, id) { return c.p[0].indexOf(id) >= 0 ? 0 : c.p[1].indexOf(id) >= 0 ? 1 : -1; }
  function dosDirectos(p) { return p.indexOf('dir1') >= 0 && p.indexOf('dir2') >= 0; }
  // Cuántas columnas ocupaban ahí los accesos directos.
  function columnas(p) { return p.length === 1 ? 5 : p.length === 3 ? 2 : dosDirectos(p) ? 3 : 4; }
  // Los accesos que se ven en uno: los elegidos o, sin elegir, los primeros (el segundo sigue donde termina el primero).
  function directosCelular(l, c, id) {
    var r = elegidos(l, c[id]), q = pagina(c, id), otro = id === 'dir2' ? pagina(c, 'dir1') : -1, n = FILAS * columnas(c.p[q < 0 ? 0 : q]);
    if (!r.length) r = orden(l).slice(otro < 0 ? 0 : FILAS * columnas(c.p[otro]));
    return r.slice(0, n);
  }

  var M = { W: W, celularOriginal: celularOriginal, celularValido: celularValido, pagina: pagina, columnas: columnas, directosCelular: directosCelular, original: original, valida: valida, opciones: opciones, donde: donde, relojGrande: relojGrande,
    esDirecto: esDirecto, orden: orden, cuantos: cuantos, esDiscord: esDiscord };
  if (typeof module !== 'undefined' && module.exports) { module.exports = M; return; }

  // LoL todavía no está en Dockit (docs/PLAN-LANZAMIENTO.md): el modelo lo contempla, pero no se ofrece.
  delete W.lol;
  M.fijo = function (id) { return window.SK.cuadricula.fijo(id); };
  window.SK.lugares = M;
})();
