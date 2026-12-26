// Lugares de Inicio (GUIA-ESTILO.md §13): qué widget va en cada uno y dónde aparecen Discord y LoL. En el celular, dos páginas
// con hasta 3 widgets cada una (ver "En el celular").
// Se organizan en la PC (/pc, Personalización): los cambios están en web/pc-lugares.js. Acá, lo que hace falta para
// dibujarlos: funciones puras, sin DOM, que también usa el servidor para validar lo que guarda (server/config.js).
//
// Distribución de la tablet: { q: [4 lugares], inv: { discord: [q, h], lol: [q, h] } }.
//   Lugares: 0 arriba a la izquierda, 1 abajo a la izquierda, 2 arriba a la derecha, 3 abajo a la derecha.
//   Cada uno es { a: 1, m: [id, null] } (un ancho) o { a: 0, m: [id | null, id | null] } (dos medios).
//   t: 1, solo abajo a la izquierda y con accesos directos (dir1, dir2): 3 en fila, y el reloj grande debajo.
//   inv: los que se ven "solo al usarlos" y el lugar que toman prestado. h: 0 o 1 (qué mitad); null, el lugar entero.
(function () {
  'use strict';
  var GAP = 12, PUNTA = 32, UNION = 8, JUNTOS = 4, RELOJ = 132;   // JUNTOS: separación entre accesos directos; UNION: su punta; RELOJ: alto del grande
  // Las medidas de Inicio: izq y der, el ancho de cada columna; arriba y abajo, el alto de cada fila. Sin la barra lateral hay
  // 90 px más de ancho y sin los controles de música, 104 más de alto (docs/PLAN-0.5.0.md).
  function medidas(o) {
    var m = { izq: o && o.lateral ? 570 : 528, der: o && o.lateral ? 654 : 606, arriba: o && o.musica ? 340 : 300, abajo: o && o.musica ? 406 : 342 };
    m.x = o && o.lateral ? 22 : 112;   // dónde empieza en la pantalla
    m.w = m.izq + GAP + m.der; m.h = m.arriba + GAP + m.abajo;
    return m;
  }
  // Lo que cambia las medidas, sacado de config.interfaz: { sinReloj, lateral, musica } (las dos últimas, si están ocultas).
  function opciones(i) { var b = i.ocultar || {}; return { sinReloj: i.reloj === 'ninguno', lateral: !!b.lateral, musica: !!b.musica }; }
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

  // Caja de un lugar dentro del área de contenido (1146 × 654 con las dos barras). La columna izquierda está alineada con los accesos.
  function caja(q, h, o) {
    var d = medidas(o), izq = q < 2, x = izq ? 0 : d.izq + GAP, w = izq ? d.izq : d.der, y = q % 2 ? d.arriba + GAP : 0, alto = q % 2 ? d.abajo : d.arriba, m = (w - GAP) / 2;
    return h == null ? { x: x, y: y, w: w, h: alto } : { x: x + h * (m + GAP), y: y, w: m, h: alto };
  }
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

  // ---------- Lo que se ve ----------
  // o: ver opciones. Sin reloj, los accesos en fila ocupan también el lugar del grande.
  // Con los invitados abiertos (lista de ids): { id: { x, y, w, h, medio, lugar } } por cada widget puesto.
  // Un invitado medio sobre un ancho tapa la mitad: lo que había pasa a la otra mientras dure. Al que queda tapado entero le corresponde null.
  function vista(e, abiertos, o) {
    var r = {}, sinReloj = !!o && o.sinReloj;
    e.q.forEach(function (c, q) {
      [0, 1].forEach(function (h) {
        var id = c.m[h], mitad = c.a ? null : h, tapa = null, b, oculto = false;
        if (!id) return;
        abiertos.forEach(function (k) {
          var p = e.inv[k];
          if (!p || p[0] !== q) return;
          if (p[1] == null || p[1] === mitad) oculto = true;
          else if (c.a) tapa = p[1];
        });
        if (tapa !== null && W[id].uso) oculto = true;
        if (oculto) { r[id] = null; return; }
        if (tapa !== null) mitad = 1 - tapa;
        b = caja(q, mitad, o);
        b.medio = mitad !== null; b.lugar = q;
        if (esDirecto(id)) { b.fila = !!(c.t && !b.medio); if (b.fila && !sinReloj) b.h = (b.h - JUNTOS) / 2; }   // con las celdas de alto como las de 6 en ese mismo lugar
        r[id] = b;
      });
    });
    unir(r, sinReloj, medidas(o).h);
    return r;
  }
  // Dos de accesos directos que se tocan forman un bloque: quedan a 4 px y solo se redondean las puntas de afuera.
  // p: las cuatro puntas, desde arriba a la izquierda y en el sentido del reloj.
  function unir(r, sinReloj, alto) {
    var celda, l = ['dir1', 'dir2'].filter(function (id) { return r[id]; }), A, B, a, b, baja;
    l.forEach(function (id) { r[id].p = [PUNTA, PUNTA, PUNTA, PUNTA]; });
    if (l.length < 2) return;
    a = r.dir1; b = r.dir2;
    if (b.y < a.y || (b.y === a.y && b.x < a.x)) { a = r.dir2; b = r.dir1; }
    A = { x: a.x, y: a.y, w: a.w, h: a.h }; B = { x: b.x, y: b.y, w: b.w, h: b.h };
    if (A.y + A.h + GAP === B.y && A.x < B.x + B.w && B.x < A.x + A.w) {   // uno sobre el otro: se estira el más angosto
      baja = A.w === B.w ? (GAP - JUNTOS) / 2 : A.w < B.w ? GAP - JUNTOS : 0;
      a.h += baja; b.y -= GAP - JUNTOS - baja; b.h += GAP - JUNTOS - baja;
      // Con 3 en fila abajo, todas las celdas miden lo mismo: tres filas (de 167, con las dos barras) hasta el reloj grande; con 4 arriba, las de esos 4.
      // Sin reloj, esas tres filas llegan hasta abajo de todo; con 4 arriba, la de abajo toma lo que queda.
      if (b.fila && sinReloj) {
        if (A.w === B.w) { celda = Math.floor((alto - 2 * JUNTOS) / 3); a.h = 2 * celda + JUNTOS; b.y = a.y + a.h + JUNTOS; b.h = alto - b.y; }
      } else if (b.fila) {
        if (A.w === B.w) { celda = Math.floor((alto - RELOJ - GAP - 2 * JUNTOS) / 3); a.h = 2 * celda + JUNTOS; b.y = a.y + a.h + JUNTOS; }
        b.h = (a.h - JUNTOS) / 2;
      }
      if (B.x <= A.x) a.p[3] = UNION;
      if (B.x + B.w >= A.x + A.w) a.p[2] = UNION;
      if (A.x <= B.x) b.p[0] = UNION;
      if (A.x + A.w >= B.x + B.w) b.p[1] = UNION;
    } else if (A.y === B.y && A.x + A.w + GAP === B.x) {   // al lado
      a.w += (GAP - JUNTOS) / 2; b.x -= (GAP - JUNTOS) / 2; b.w += (GAP - JUNTOS) / 2;
      a.p[1] = b.p[0] = UNION;
      if (B.h >= A.h) a.p[2] = UNION;
      if (A.h >= B.h) b.p[3] = UNION;
    }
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
  // Los de un widget de accesos directos, hasta 6. Sin elegir (o si se borraron todos): los 6 primeros, y en el segundo, los 6 que siguen.
  function directos(l, ids, id) {
    var r = elegidos(l, ids);
    return r.length ? r : orden(l).slice(id === 'dir2' ? 6 : 0, id === 'dir2' ? 12 : 6);
  }
  // Cuántos accesos entran: 6 en un ancho, 3 en una fila y 4 en un medio.
  function cuantos(ancho, fila) { return fila ? 3 : ancho ? 6 : 4; }
  function esDiscord(a) { return a.id === 'discord' || /^discord( ptb| canary)?$/i.test(a.name); }

  // ---------- En el celular ----------
  // { p: [página 1, página 2], dir1: [ids de accesos], dir2: [...] }. Cada página, hasta 3 widgets de izquierda a derecha, que la
  // llenan. Los accesos directos ocupan lo que sobra: solos, 5 × 3; con otro al lado, 4 × 3; entre tres, 2 × 3.
  // resumen: el clima, CPU / GPU / RAM, Modo juego y apagar, en una columna.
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
  // Qué parte del ancho toma cada uno (flex-grow). 0: el resumen, que con uno al lado mide siempre lo mismo.
  function peso(p, id) { return p.length !== 2 ? 1 : id === 'resumen' ? 0 : esDirecto(id) && !dosDirectos(p) ? 2 : 1; }
  function columnas(p) { return p.length === 1 ? 5 : p.length === 3 ? 2 : dosDirectos(p) ? 3 : 4; }
  // Los accesos que se ven en uno: los elegidos o, sin elegir, los primeros (el segundo sigue donde termina el primero).
  function directosCelular(l, c, id) {
    var r = elegidos(l, c[id]), q = pagina(c, id), otro = id === 'dir2' ? pagina(c, 'dir1') : -1, n = FILAS * columnas(c.p[q < 0 ? 0 : q]);
    if (!r.length) r = orden(l).slice(otro < 0 ? 0 : FILAS * columnas(c.p[otro]));
    return r.slice(0, n);
  }

  var M = { W: W, CELULAR: CELULAR, POR_PAGINA: POR_PAGINA, FILAS: FILAS, celularOriginal: celularOriginal, celularValido: celularValido, pagina: pagina, peso: peso, columnas: columnas, directosCelular: directosCelular, original: original, valida: valida, caja: caja, medidas: medidas, opciones: opciones, RELOJ: RELOJ, donde: donde, choca: choca, puede: puede, vista: vista, relojGrande: relojGrande,
    esDirecto: esDirecto, orden: orden, directos: directos, cuantos: cuantos, esDiscord: esDiscord };
  if (typeof module !== 'undefined' && module.exports) { module.exports = M; return; }

  // LoL todavía no está en Dockit (docs/PLAN-LANZAMIENTO.md): el modelo lo contempla, pero no se ofrece.
  delete W.lol;
  // La distribución que mandó la PC (nucleo/preferencias.js) o la de fábrica.
  M.estado = function () { var l = window.SK.interfaz().lugares; return l && valida(l) ? l : original(); };
  M.celular = function () { var c = window.SK.interfaz().celular; return celularValido(c) ? c : celularOriginal(); };
  M.fijo = function (id) { return window.SK.movil ? pagina(M.celular(), id) >= 0 : !!donde(M.estado(), id); };
  M.hay = function (id) { var e = M.estado(); return !!(e.inv[id] || donde(e, id)); };
  window.SK.lugares = M;
})();
