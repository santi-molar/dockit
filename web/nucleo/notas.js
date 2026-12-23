// Notas: sus colores y medidas, la letra que entra en cada una y su dibujo. Es lo mismo en los dispositivos
// (screens/inicio/notas.js) y en la PC (pc-notas.js). Los datos los guarda la PC (server/modules/notas/almacen.js), que usa estas medidas.
// Arriba, funciones puras, sin DOM, que prueba test/test-notas.js. Abajo, el dibujo.
(function () {
  'use strict';
  // El tablero mide siempre lo mismo; donde no entra, se achica entero.
  var ANCHO = 528, ALTO = 342, MAX = 12, GIRO = 15;
  // Un dibujo: sus trazos van en un papel de DW × DH, como 'x y x y…'; entre todos, hasta TRAZOS letras.
  var DW = 1000, DH = 750, TRAZOS = 24000;
  // [papel, doblez, tinta]
  var COLORES = { amarillo: ['#ffe07a', '#e0b93f', '#3d2f00'], rosa: ['#ffb8c9', '#e58ba2', '#4a1527'], celeste: ['#a9d5ff', '#78aee0', '#0f3050'], verde: ['#b2e6b8', '#81c08a', '#143d1d'], violeta: ['#c8bfff', '#9d92e0', '#2a2459'] };
  var MEDIDAS = { texto: [[142, 124], [168, 160], [200, 196]], lista: [[142, 124], [178, 186], [204, 214]], imagen: [[150, 126], [180, 150], [212, 176]], dibujo: [[150, 124], [180, 146], [212, 172]] }, LETRA = [21, 22, 26], MINIMA = 14;
  function medidas(n) { var m = MEDIDAS[n.k][n.s]; return { w: m[0], h: m[1] }; }
  function limitar(v, max) { return Math.max(0, Math.min(max, v)); }
  // Dónde va, sin salirse del tablero (al agrandarla puede quedar afuera).
  function lugar(n) { var m = medidas(n); return { x: limitar(n.x, ANCHO - m.w), y: limitar(n.y, ALTO - m.h), w: m.w, h: m.h }; }

  // Renglones que ocupa un texto. medir(t): su ancho con letra de 1 px.
  function renglones(t, ancho, fs, medir) {
    return String(t).split('\n').reduce(function (total, l) {
      var r = 1, usado = 0, esp = medir(' ') * fs;
      l.split(' ').forEach(function (p) {
        var w = medir(p) * fs;
        if (usado && usado + esp + w > ancho) { r++; usado = 0; } else if (usado) usado += esp;
        if (w > ancho) { r += Math.ceil(w / ancho) - 1; w = w % ancho; }   // una palabra más larga que el papel se corta
        usado += w;
      });
      return total + r;
    }, 0);
  }
  function interlinea(fs) { return Math.round(fs * 1.26); }
  // La letra más grande con la que entra, hasta c.max. c: { w, h, max, fila: alto mínimo de una tarea, para poder tocarla }.
  // Texto: { fs, lh, lineas: cuántas se ven }. Lista: { fs, lh, items: las que se ven, mas: cuántas quedaron afuera }; si no entran,
  // las pendientes van primero, y c.quietas ({ id: 1 }, opcional) no se mueven aunque estén hechas.
  function ajustar(n, c, medir) {
    var fs = c.max, l, q, alto;
    function deTarea(m) { return Math.max(c.fila, renglones(m.t, c.w - fs * 1.5, fs, medir) * interlinea(fs) + fs * 0.48); }
    function deLista(x) { return x.reduce(function (a, m) { return a + deTarea(m); }, 0); }
    if (n.k === 'texto') {
      while (fs > MINIMA && renglones(n.t, c.w, fs, medir) * interlinea(fs) > c.h) fs--;
      return { fs: fs, lh: interlinea(fs), lineas: Math.max(1, Math.floor(c.h / interlinea(fs))) };
    }
    while (fs > MINIMA && deLista(n.items) > c.h) fs--;
    if (deLista(n.items) <= c.h) return { fs: fs, lh: interlinea(fs), items: n.items, mas: 0 };
    function alFinal(m) { return m.ok && !(c.quietas && c.quietas[m.id]); }
    l = n.items.filter(function (m) { return !alFinal(m); }).concat(n.items.filter(alFinal));
    for (q = 0, alto = interlinea(fs); q < l.length && (alto += deTarea(l[q])) <= c.h; q++);
    q = Math.max(1, q);
    return { fs: fs, lh: interlinea(fs), items: l.slice(0, q), mas: l.length - q };
  }
  // El trazo como curva: pasa por la mitad entre punto y punto, así no se ven los quiebres.
  function curva(t) {
    var p = t.split(' ').map(Number), n = p.length, d = 'M' + p[0] + ' ' + p[1], i;
    for (i = 2; i < n - 2; i += 2) d += 'Q' + p[i] + ' ' + p[i + 1] + ' ' + (p[i] + p[i + 2]) / 2 + ' ' + (p[i + 1] + p[i + 3]) / 2;
    return d + 'L' + p[n - 2] + ' ' + p[n - 1];
  }
  // Punto del dibujo que cae en (dx, dy), medido desde el centro de una nota de w × h (el dibujo ocupa el 90 % × 84 %, notas.css).
  function punto(dx, dy, w, h) {
    var z = Math.min(w * 0.9 / DW, h * 0.84 / DH);
    return [Math.round(limitar(DW / 2 + dx / z, DW)), Math.round(limitar(DH / 2 + (dy - h * 0.01) / z, DH))];
  }
  // El lugar donde una nota nueva tapa menos a las que ya están.
  function hueco(l, k, s) {
    var m = MEDIDAS[k][s], mejor = null, x, y, i, j;
    for (j = 0; j < 4; j++) for (i = 0; i < 6; i++) {
      x = Math.round(8 + i * (ANCHO - m[0] - 16) / 5); y = Math.round(12 + j * (ALTO - m[1] - 20) / 3);
      var tapa = l.reduce(function (a, n) {
        var o = lugar(n), w = Math.min(x + m[0], o.x + o.w) - Math.max(x, o.x), h = Math.min(y + m[1], o.y + o.h) - Math.max(y, o.y);
        return a + (w > 0 && h > 0 ? w * h : 0);
      }, 0);
      if (!mejor || tapa < mejor.tapa) mejor = { x: x, y: y, tapa: tapa };
    }
    return { x: mejor.x, y: mejor.y };
  }
  var M = { ANCHO: ANCHO, ALTO: ALTO, MAX: MAX, GIRO: GIRO, COLORES: COLORES, medidas: medidas, lugar: lugar, renglones: renglones, ajustar: ajustar, hueco: hueco, TRAZOS: TRAZOS, curva: curva, punto: punto };
  if (typeof module !== 'undefined' && module.exports) { module.exports = M; return; }

  // ---------- Dibujo (styles/notas.css) ----------
  var SK = window.SK, lienzo = null, MARGEN = 14, ARRIBA = 20, PLIEGUE = 28, FILA = 36;
  SK.notas = M;
  // Ancho de un texto con la letra de las notas a 1 px. Con canvas: no hace calcular la página.
  M.medir = function (t) {
    if (!lienzo) { lienzo = document.createElement('canvas').getContext('2d'); lienzo.font = '600 100px Inter, sans-serif'; }
    return lienzo.measureText(t).width / 98;   // con un poco de margen
  };
  // Llama a fn cuando la letra ya está cargada: antes, las medidas son de otra.
  M.conLetra = function (fn) {
    if (document.fonts && document.fonts.load) document.fonts.load('600 20px Inter').then(function () { lienzo = null; fn(); }, function () { /* queda la de reemplazo */ });
  };
  function casilla(ok, c) {
    return '<svg class="pap-casilla" width="1em" height="1em" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="1.5" y="1.5" width="17" height="17" rx="5" stroke="currentColor" stroke-width="2.4"' + (ok ? ' fill="currentColor"' : '') + '/>' +
      (ok ? '<path d="M5.5 10.5L8.7 13.5L14.5 7" stroke="' + c[0] + '" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>' : '') + '</svg>';
  }
  M.casilla = casilla;
  // Las que no cargaron (la PC no estaba) se piden de nuevo cuando la PC responde, pocas veces.
  var rotas = [];
  SK.on('red', function (si) {
    if (!si || !rotas.length) return;
    rotas.splice(0).forEach(function (i) { if (document.contains(i)) { i.hidden = false; i.src = i.src; } });
  });
  // La imagen, pegada como una foto, y lo que dice abajo. La versión de a una (screens/inicio) la agranda con CSS.
  function foto(n) {
    var p = SK.el('div', 'pap-foto'), i = p.appendChild(SK.el('img')), veces = 0;
    p.style.background = COLORES[n.c][1];
    i.addEventListener('error', function () { i.hidden = true; if (veces++ < 5) rotas.push(i); });
    i.alt = n.t; i.draggable = false; i.src = '/api/notas/imagen?h=' + n.img;
    p = SK.el('div', 'pap-imagen').appendChild(p).parentNode;
    p.appendChild(SK.texto('div', 'pap-epigrafe', n.t));
    return p;
  }
  M.dibujo = function (n) {
    return SK.el('div', 'pap-dibujo', '<svg viewBox="0 0 ' + DW + ' ' + DH + '" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="20" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      n.trazos.map(function (t) { return '<path d="' + curva(t) + '"/>'; }).join('') + '</svg>');
  };
  // El contenido de n: el texto o las tareas, en una caja de c.w × c.h. tocar(tarea): al tocar un renglón; sin eso, solo se ven.
  M.cuerpo = function (n, c, tocar) {
    if (n.k === 'imagen') return foto(n);
    if (n.k === 'dibujo') return M.dibujo(n);
    var a = ajustar(n, c, M.medir), col = COLORES[n.c], p = SK.el('div', n.k === 'texto' ? 'pap-texto' : 'pap-lista');
    p.style.width = c.w + 'px'; p.style.maxHeight = c.h + 'px'; p.style.fontSize = a.fs + 'px'; p.style.lineHeight = a.lh + 'px';
    if (n.k === 'texto') { p.textContent = n.t; p.style.webkitLineClamp = a.lineas; return p; }
    a.items.forEach(function (m) {
      var f = p.appendChild(SK.el(tocar ? 'button' : 'div', 'pap-tarea' + (m.ok ? ' hecha' : ''), casilla(m.ok, col)));
      f.style.minHeight = c.fila + 'px';
      f.appendChild(SK.texto('span', '', m.t));
      if (!tocar) return;
      f.type = 'button';
      f.setAttribute('role', 'checkbox');
      f.setAttribute('aria-checked', m.ok ? 'true' : 'false');
      f.addEventListener('click', function () { tocar(m); });
    });
    if (a.mas) p.appendChild(SK.texto('div', 'pap-mas', SK.t('{0} más', a.mas)));
    return p;
  };
  M.caja = function (n) { var m = medidas(n); return { w: m.w - MARGEN * 2, h: m.h - ARRIBA - MARGEN, max: LETRA[n.s], fila: FILA }; };
  // La hoja del tablero, sin su contenido: papel con la punta doblada y la cinta.
  M.hoja = function (n) {
    var l = lugar(n), w = l.w, h = l.h, c = COLORES[n.c], e = SK.el('div', 'pap'), f = PLIEGUE, d = n.id.charCodeAt(n.id.length - 1), t;
    e.style.left = l.x + 'px'; e.style.top = l.y + 'px'; e.style.width = w + 'px'; e.style.height = h + 'px';
    e.style.zIndex = n.z; e.style.transform = 'rotate(' + n.g + 'deg)'; e.style.color = c[2];
    e.innerHTML = '<svg class="pap-hoja" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true"><path class="pap-papel" d="M8 0H' + (w - 8) + 'a8 8 0 0 1 8 8V' + (h - f) + 'L' + (w - f) + ' ' + h + 'H8a8 8 0 0 1 -8 -8V8a8 8 0 0 1 8 -8z" fill="' + c[0] + '"/>' +
      '<path d="M' + w + ' ' + (h - f) + 'H' + (w - f + 8) + 'a8 8 0 0 0 -8 8V' + h + 'z" fill="' + c[1] + '"/></svg>';
    t = e.appendChild(SK.el('div', 'pap-cinta'));
    t.style.left = w / 2 - 28 + (d % 3 - 1) * 14 + 'px';   // cada una pegada a su modo, siempre igual
    t.style.transform = 'rotate(' + [-5, 3, -2, 6, -4][d % 5] + 'deg)';
    return e;
  };
})();
