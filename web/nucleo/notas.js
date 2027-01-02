// Notas: sus colores y medidas, la letra que entra en cada una y su dibujo. Es lo mismo en los dispositivos
// (screens/inicio/notas.js) y en la PC (pc-notas.js). Los datos los guarda la PC (server/modules/notas/almacen.js), que usa estas medidas.
// Arriba, funciones puras, sin DOM, que prueba test/test-notas.js. Abajo, el dibujo.
(function () {
  'use strict';
  // x e y se guardan en un tablero de ANCHO × ALTO, pero dicen qué parte del recorrido lleva la nota, de borde a borde. El que se ve
  // mide lo que el widget (DE_FABRICA, con las dos barras), y lugar() y poner() hacen la cuenta en los dos sentidos.
  var ANCHO = 528, ALTO = 342, DE_FABRICA = { w: 596, h: 342 }, BORDE = 8, MAX = 12, GIRO = 15;
  // Un dibujo: sus trazos van en un papel de DW × DH, como 'x y x y…'; entre todos, hasta TRAZOS letras.
  var DW = 1000, DH = 750, TRAZOS = 24000;
  // [papel, doblez, tinta]
  var COLORES = { amarillo: ['#ffe07a', '#e0b93f', '#3d2f00'], rosa: ['#ffb8c9', '#e58ba2', '#4a1527'], celeste: ['#a9d5ff', '#78aee0', '#0f3050'], verde: ['#b2e6b8', '#81c08a', '#143d1d'], violeta: ['#c8bfff', '#9d92e0', '#2a2459'] };
  var MEDIDAS = { texto: [[142, 124], [168, 160], [200, 196]], lista: [[142, 124], [178, 186], [204, 214]], imagen: [[150, 126], [180, 150], [212, 176]], dibujo: [[150, 124], [180, 146], [212, 172]] }, LETRA = [21, 22, 26], MINIMA = 14;
  function medidas(n) { var m = MEDIDAS[n.k][n.s]; return { w: m[0], h: m[1] }; }
  function limitar(v, max) { return Math.max(0, Math.min(max, v)); }
  // De 0 (contra la izquierda o arriba) a 1 (contra la derecha o abajo).
  function parte(n) { var m = medidas(n); return { x: limitar(n.x / (ANCHO - m.w), 1), y: limitar(n.y / (ALTO - m.h), 1) }; }
  function ponerParte(n, p) { var m = medidas(n); n.x = Math.round(limitar(p.x, 1) * (ANCHO - m.w)); n.y = Math.round(limitar(p.y, 1) * (ALTO - m.h)); }
  // Por dónde puede ir en el tablero t, { w, h }: quedan BORDE px libres desde la punta de la nota ya girada.
  function recorrido(n, t) {
    var m = medidas(n), a = Math.abs(n.g || 0) * Math.PI / 180, s = Math.sin(a), c = Math.cos(a), x = BORDE + (m.w * c + m.h * s - m.w) / 2, y = BORDE + (m.h * c + m.w * s - m.h) / 2;
    return { x: x, y: y, dx: t.w - m.w - 2 * x, dy: t.h - m.h - 2 * y };
  }
  // Dónde va en el tablero t, en píxeles y sin contar el giro.
  function lugar(n, t) { var m = medidas(n), r = recorrido(n, t || DE_FABRICA), p = parte(n); return { x: r.x + p.x * r.dx, y: r.y + p.y * r.dy, w: m.w, h: m.h }; }
  function poner(n, x, y, t) { var r = recorrido(n, t); ponerParte(n, { x: (x - r.x) / r.dx, y: (y - r.y) / r.dy }); }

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
  // Texto: { fs, lh, lineas: cuántas se ven, sobra: si no entra }. Lista: { fs, lh, items: las que se ven, mas: cuántas quedaron afuera };
  // si no entran, las pendientes van primero y todas son todas en ese orden. Las de c.quietas (opcional) no se mueven al cambiar:
  // { id: 1 } se queda con las pendientes; { id: 2 }, con las hechas.
  function ajustar(n, c, medir) {
    var fs = c.max, l, q, alto, r;
    function deTarea(m) { return Math.max(c.fila, renglones(m.t, c.w - fs * 1.5, fs, medir) * interlinea(fs) + fs * 0.48); }
    function deLista(x) { return x.reduce(function (a, m) { return a + deTarea(m); }, 0); }
    if (n.k === 'texto') {
      while ((r = renglones(n.t, c.w, fs, medir) * interlinea(fs)) > c.h && fs > MINIMA) fs--;
      return { fs: fs, lh: interlinea(fs), lineas: Math.max(1, Math.floor(c.h / interlinea(fs))), sobra: r > c.h };
    }
    while (fs > MINIMA && deLista(n.items) > c.h) fs--;
    if (deLista(n.items) <= c.h) return { fs: fs, lh: interlinea(fs), items: n.items, mas: 0 };
    function alFinal(m) { var x = c.quietas && c.quietas[m.id]; return x ? x === 2 : m.ok; }
    l = n.items.filter(function (m) { return !alFinal(m); }).concat(n.items.filter(alFinal));
    for (q = 0, alto = interlinea(fs); q < l.length && (alto += deTarea(l[q])) <= c.h; q++);
    q = Math.max(1, q);
    return { fs: fs, lh: interlinea(fs), items: l.slice(0, q), mas: l.length - q, todas: l };
  }
  // Cuánto tapa «N más» al pie de una caja de h. fines: dónde termina cada tarea; sin eso, es texto. Arriba quedan renglones enteros: de la
  // tarea que sigue se ve al menos uno, o nada.
  function tapa(fines, h, lh) {
    var t = lh + 4, asoma;
    if (!fines) return h - Math.max(1, Math.floor(h / lh) - 1) * lh;
    asoma = h - t - fines.reduce(function (a, f) { return f <= h - t ? f : a; }, 0);
    return asoma < lh + 4 && asoma < h - t ? t + asoma : t;
  }
  // El toque que frena una lista en movimiento no toca lo que queda debajo: r es lo que se desplaza. deja(): si ese toque vale igual.
  // Devuelve una función para después de correrla por código, que no cuenta como movimiento.
  var QUIETA = 120;   // ms sin moverse
  function frenar(r, deja) {
    var ultimo = -1e9, antes = r.scrollTop, dedo = false, freno = false;
    r.addEventListener('scroll', function (e) {
      if (r.scrollTop === antes) return;
      antes = r.scrollTop; ultimo = e.timeStamp;
      if (dedo) freno = true;
    }, { passive: true });
    r.addEventListener('touchstart', function (e) { dedo = true; freno = e.timeStamp - ultimo < QUIETA || r.scrollTop !== antes; }, { passive: true });
    r.addEventListener('touchend', function () { dedo = false; ultimo = -1e9; }, { passive: true });   // ya la frenó: el que sigue vale
    r.addEventListener('touchcancel', function () { dedo = freno = false; }, { passive: true });   // pasó a deslizar: no hay toque
    r.addEventListener('click', function (e) {
      var era = freno;
      freno = false;
      if (era && !deja(e)) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    return function () { antes = r.scrollTop; };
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
  // El lugar donde una nota nueva tapa menos a las que ya están, como se guarda.
  function hueco(l, k, s, t) {
    var mejor = null, i, j;
    function probar(x, y) {
      var n = { k: k, s: s }, p;
      ponerParte(n, { x: x, y: y });
      p = lugar(n, t);
      n.tapa = l.reduce(function (a, v) {
        var o = lugar(v, t), w = Math.min(p.x + p.w, o.x + o.w) - Math.max(p.x, o.x), h = Math.min(p.y + p.h, o.y + o.h) - Math.max(p.y, o.y);
        return a + (w > 0 && h > 0 ? w * h : 0);
      }, 0);
      if (!mejor || n.tapa < mejor.tapa) mejor = n;
    }
    for (j = 0; j < 4; j++) for (i = 0; i < 6; i++) probar(i / 5, j / 3);
    return { x: mejor.x, y: mejor.y };
  }
  var M = { ANCHO: ANCHO, ALTO: ALTO, MAX: MAX, GIRO: GIRO, COLORES: COLORES, DE_FABRICA: DE_FABRICA, BORDE: BORDE, medidas: medidas, parte: parte, ponerParte: ponerParte, lugar: lugar, poner: poner, renglones: renglones, ajustar: ajustar, tapa: tapa, frenar: frenar, hueco: hueco, TRAZOS: TRAZOS, curva: curva, punto: punto };
  if (typeof module !== 'undefined' && module.exports) { module.exports = M; return; }

  // ---------- Dibujo (styles/notas.css) ----------
  var SK = window.SK, lienzo = null, anchos = {}, cuantos = 0, MARGEN = 14, ARRIBA = 20, PLIEGUE = 28, FILA = 36;
  SK.notas = M;
  // Ancho de un texto con la letra de las notas a 1 px. Con canvas: no hace calcular la página. Lo ya medido se recuerda: cada nota se
  // ajusta probando tamaños de letra, con las mismas palabras cada vez.
  M.medir = function (t) {
    if (!lienzo) { lienzo = document.createElement('canvas').getContext('2d'); lienzo.font = '600 100px Inter, sans-serif'; }
    var k = '=' + t;   // «constructor» también es una palabra
    if (k in anchos) return anchos[k];
    if (++cuantos > 3000) olvidar();
    return (anchos[k] = lienzo.measureText(t).width / 98);   // con un poco de margen
  };
  function olvidar() { anchos = {}; cuantos = 1; }
  // Llama a fn cuando la letra ya está cargada (antes, las medidas son de otra) o si no se pudo cargar: queda la de reemplazo.
  M.conLetra = function (fn) {
    function lista() { lienzo = null; olvidar(); fn(); }
    if (document.fonts && document.fonts.load) document.fonts.load('600 20px Inter').then(lista, lista); else setTimeout(lista, 0);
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
  // Lo que no entra se recorre con el dedo, con el desplazamiento del navegador: adentro de p (.pap-larga) va r, lo que se desplaza, y encima,
  // mientras falte ver, el botón que baja a lo que sigue. Va afuera de r porque algo fijo adentro hace que se deslice a la mitad de cuadros.
  // El dedo lo atraviesa (pointer-events), para deslizar también desde ahí: el toque le llega a r, que mira si fue sobre él. El teclado y los
  // lectores de pantalla lo usan como a cualquier botón. c.libre: lo que hay libre debajo de la caja; d, sin verse, lo suma para tocarlo mejor.
  function larga(p, r, n, c, lh) {
    var b = SK.el('button', 'pap-mas'), d = SK.el('div', 'pap-debajo'), lista = n.k === 'lista', fines = [], dicho = -1, cuadro = 0, bajando = false, destino = -1, iba = 0, corrida;   // destino: adónde está yendo «N más»
    var tapa = 0;
    // Lo que tapa el botón, hasta alto, y lo que sigue para abajo sin verse.
    function tapar(alto) {
      tapa = alto;
      b.style.height = tapa + 'px';
      d.style.height = Math.max(0, Math.min(c.libre || MARGEN, c.fila - alto)) + 'px';
    }
    p.classList.add('pap-larga');
    p.style.height = c.h + 'px';
    r.style.background = b.style.background = d.style.borderColor = COLORES[n.c][0];   // de un color entero, se desplaza sin volver a dibujarse
    b.type = 'button';
    p.appendChild(r); p.appendChild(b); p.appendChild(d);
    // Si el toque cayó sobre el botón. Lo dice el navegador, que sabe cuánto está girada la nota.
    function encima(e) {
      var si;
      if (b.hidden || !e.detail) return false;   // sin detalle es del teclado: no tiene lugar
      b.style.pointerEvents = 'auto';
      si = document.elementFromPoint(e.clientX, e.clientY) === b;
      b.style.pointerEvents = '';
      return si;
    }
    function suelta() { bajando = false; destino = -1; }
    corrida = frenar(r, function (e) { return bajando && encima(e); });   // «N más» varias veces seguidas
    r.addEventListener('click', function (e) {
      if (e.defaultPrevented) { suelta(); return; }   // frenó la lista
      if (encima(e)) { e.stopPropagation(); bajar(); }
    }, true);
    r.addEventListener('touchcancel', suelta, { passive: true });
    function ver() { cuadro = 0; contar(r.scrollTop); }
    function contar(y) {
      var faltan = 0;
      if (y < iba || y > destino - 1) destino = -1;   // llegó, o volvieron para arriba
      iba = y;
      if (fines[fines.length - 1] > y + c.h + 1) fines.forEach(function (f) { if (f > y + c.h - tapa + 1) faltan++; });
      if (faltan === dicho) return;
      dicho = faltan;
      b.hidden = d.hidden = !faltan;
      if (faltan) b.textContent = lista ? SK.t('{0} más', faltan) : SK.t('Ver más');
    }
    r.addEventListener('scroll', function () { if (!cuadro) cuadro = requestAnimationFrame(ver); }, { passive: true });
    function bajar() {
      var y = Math.max(r.scrollTop, destino), i = 0, a;   // si todavía está bajando, sigue desde donde iba a parar
      while (lista && fines[i] <= y + c.h - tapa + 1) i++;
      a = lista && i ? fines[i - 1] : 0;   // la primera que no se ve entera, arriba de todo; si ya está ahí, lo que sigue de ella
      bajando = true;
      destino = Math.min(a > y + 1 ? a : y + c.h - tapa, r.scrollHeight - r.clientHeight);
      r.scrollTo({ top: destino, behavior: SK.movimiento() ? 'smooth' : 'auto' });
    }
    b.addEventListener('click', bajar);
    d.addEventListener('click', bajar);
    // Ya en la página: recién ahí hay medidas.
    p._medir = function () {
      fines = lista ? [].map.call(r.querySelectorAll('.pap-tarea'), function (f) { return f.offsetTop + f.offsetHeight; }) : [r.scrollHeight];
    };
    p._desde = function (y) {
      tapar(M.tapa(lista ? fines : null, c.h, lh));
      if (y) { r.scrollTop = y; corrida(); ver(); } else contar(0);
    };
    return p;
  }
  // Al poner notas en la página: l es [[la nota, por dónde iba la anterior (recorrido)]]. En una donde entra todo no hace nada.
  // Primero se miden todas y después se cambian: de a una, la página se vuelve a calcular por cada nota.
  M.recorrer = function (l) {
    l = l.map(function (x) { return [x[0].querySelector('.pap-larga'), x[1]]; }).filter(function (x) { return x[0]; });
    l.forEach(function (x) { x[0]._medir(); });
    l.forEach(function (x) { x[0]._desde(x[1]); });
  };
  M.recorrido = function (h) { var r = h && h.querySelector('.pap-corre'); return r ? r.scrollTop : 0; };
  // El contenido de n: el texto o las tareas, en una caja de c.w × c.h. tocar(tarea): al tocar un renglón; sin eso, solo se ven
  // y lo que no entra queda afuera (el tablero de la PC, donde la nota se abre para escribir). c.simple: por ahora, lo mismo con tocar.
  M.cuerpo = function (n, c, tocar) {
    if (n.k === 'imagen') return foto(n);
    if (n.k === 'dibujo') return M.dibujo(n);
    var a = ajustar(n, c, M.medir), col = COLORES[n.c], p = SK.el('div', n.k === 'texto' ? 'pap-texto' : 'pap-lista'), r = tocar && !c.simple && (a.sobra || a.mas) ? SK.el('div', 'pap-corre') : null;
    p.style.width = c.w + 'px'; p.style.maxHeight = c.h + 'px'; p.style.fontSize = a.fs + 'px'; p.style.lineHeight = a.lh + 'px';
    if (n.k === 'texto') {
      (r || p).textContent = n.t;
      if (r) return larga(p, r, n, c, a.lh);
      p.style.webkitLineClamp = a.lineas;
      return p;
    }
    (r ? a.todas : a.items).forEach(function (m) {
      var f = (r || p).appendChild(SK.el(tocar ? 'button' : 'div', 'pap-tarea' + (m.ok ? ' hecha' : ''), casilla(m.ok, col)));
      f.style.minHeight = c.fila + 'px';
      f.appendChild(SK.texto('span', '', m.t));
      if (!tocar) return;
      f.type = 'button';
      f.setAttribute('role', 'checkbox');
      f.setAttribute('aria-checked', m.ok ? 'true' : 'false');
      f.addEventListener('click', function () { tocar(m); });
    });
    if (r) return larga(p, r, n, c, a.lh);
    if (a.mas) p.appendChild(SK.texto('div', 'pap-mas', SK.t('{0} más', a.mas)));
    if (a.mas && c.simple) { p.classList.add('pap-simple'); p.style.height = c.h + 'px'; }   // «N más», abajo, donde va a quedar
    return p;
  };
  M.caja = function (n) { var m = medidas(n); return { w: m.w - MARGEN * 2, h: m.h - ARRIBA - MARGEN, max: LETRA[n.s], fila: FILA }; };
  // La hoja de ese tablero, { w, h }, sin su contenido: papel con la punta doblada y la cinta.
  M.hoja = function (n, tablero) {
    var l = lugar(n, tablero), w = l.w, h = l.h, c = COLORES[n.c], e = SK.el('div', 'pap'), f = PLIEGUE, d = n.id.charCodeAt(n.id.length - 1), t;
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
