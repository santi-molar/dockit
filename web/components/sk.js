// Dockit — base de la interfaz: espacio de nombres SK y ayudas chicas. Solo ES5 (Chrome 106 de la tablet).
(function () {
  'use strict';
  var SK = window.SK = window.SK || {};

  SK.$ = function (id) { return document.getElementById(id); };

  // Crea un elemento. html se usa como innerHTML (solo con texto propio o pasado por SK.esc).
  SK.el = function (tag, clase, html) {
    var e = document.createElement(tag);
    if (clase) e.className = clase;
    if (html != null) e.innerHTML = html;
    return e;
  };
  SK.inicial = function (n) { var m = /[\uD800-\uDBFF][\uDC00-\uDFFF]|\S/.exec(n); return m ? m[0].toUpperCase() : '?'; };   // la primera letra de un nombre (o su emoji)
  SK.texto = function (tag, clase, txt) {
    var e = SK.el(tag, clase);
    e.textContent = txt == null ? '' : String(txt);
    return e;
  };
  SK.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  SK.limitar = function (v, min, max) { return v < min ? min : v > max ? max : v; };

  // Un dibujo por cuadro, solo mientras dura un gesto (nunca en reposo).
  SK.cuadro = function (fn) { return window.requestAnimationFrame(fn); };

  // Corre fn recién cuando ya se dibujó el próximo cuadro: lo tocado se ve enseguida y los pedidos al servidor (unos
  // 8 ms cada uno en la tablet) salen después.
  SK.despues = function (fn) { SK.cuadro(function () { setTimeout(fn, 0); }); };

  // ---------- Animaciones (GUIA-ESTILO.md §7) ----------
  // SK.animar(el, clase, ms, fin): pone la clase que dispara la animación de CSS y, al terminar, la quita y llama a fin.
  // La clase (y con ella el will-change) dura solo la animación. Con movimiento reducido no anima: llama a fin enseguida.
  // Las clases de salida ('sale') no se quitan: el elemento se va en fin. SK.animar.parar(el, clase) la cancela sin fin.
  var REDUCIDO = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  SK.movimiento = function () { return !(REDUCIDO && REDUCIDO.matches); };
  // Duraciones en ms, las mismas que --motion-* de tokens.css.
  SK.MS = { rapido: 150, normal: 200, lento: 250 };
  SK.animar = function (el, clase, ms, fin) {
    var k = '_sk_' + clase, listo = false, tenia = el.classList.contains(clase), cs;
    var nombre = new RegExp('(^|-)' + clase + '$');   // sk-entra, sk-dialogo-entra, sk-aviso-sale…
    SK.animar.parar(el, clase);
    // Si se va mientras todavía entra, la salida arranca desde donde iba (no desde el estado final).
    if (clase === 'sale' && el.classList.contains('entra')) {
      cs = getComputedStyle(el);
      el.style.opacity = cs.opacity;
      el.style.transform = cs.transform === 'none' ? '' : cs.transform;
      SK.animar.parar(el, 'entra');
    }
    if (!SK.movimiento()) { if (fin) fin(); return; }
    if (tenia) void el.offsetWidth;   // reinicia la animación si la clase recién se quitó
    el.classList.add(clase);
    function terminar(e) {
      if (listo || (e && (e.target !== el || !nombre.test(e.animationName)))) return;
      listo = true;
      clearTimeout(el[k].t);
      el.removeEventListener('animationend', terminar);
      el[k] = null;
      if (clase !== 'sale') el.classList.remove(clase);
      if (fin) fin();
    }
    el[k] = { t: setTimeout(terminar, ms * 2), fn: terminar };   // por si no llega animationend (la Tab 2 puede tardar en arrancarla)
    el.addEventListener('animationend', terminar);
  };
  SK.animar.parar = function (el, clase) {
    var k = '_sk_' + clase, a = el[k];
    if (a) { clearTimeout(a.t); el.removeEventListener('animationend', a.fn); el[k] = null; }
    el.classList.remove(clase);
  };

  // ---------- Píldora de selección (§7) ----------
  // SK.pildora(contenedor, desde, hasta): el fondo de la selección se desliza de un ítem al otro con transform
  // (translate + scale, técnica FLIP), --motion-normal. desde/hasta: botones del contenedor, null (sin selección:
  // aparece o se va con opacity) o una caja { x, y, w, h } medida antes con SK.pildora.caja (si el grupo se redibujó).
  // La píldora existe solo mientras se mueve: en reposo cada botón tiene su propio fondo (el de los frames). Durante
  // el movimiento el contenedor lleva la clase 'moviendo', que les saca ese fondo (CSS de cada grupo).
  // Es una animación de CSS (sk-pildora) y no una transición, para no forzar el cálculo de estilos antes del primer cuadro.
  // Con dos cajas ya medidas (barra lateral) no se lee nada del diseño: en la Tab 2 eran 25 a 55 ms por cambio de pantalla.
  SK.pildora = function (c, desde, hasta) {
    var a, b, fin, p = c._pildora, primera = !c._pildoraYa, op = 1, m, medido = !(desde && desde.nodeType) && !(hasta && hasta.nodeType);
    c._pildoraYa = 1;
    if (!SK.movimiento() || (!medido && !c.offsetWidth)) return;
    if (primera && !desde) return;   // primer pintado del grupo: la selección ya está, sin fundido
    if (!medido && getComputedStyle(c).position === 'static') c.style.position = 'relative';
    // Si todavía se estaba moviendo (toques rápidos), arranca desde donde va, no desde el destino anterior.
    if (p && p.parentNode === c) {
      m = /matrix\(([^)]+)\)/.exec(getComputedStyle(p).transform);
      if (m) {
        m = m[1].split(',').map(parseFloat);
        desde = { x: m[4], y: m[5], w: m[0] * p.offsetWidth, h: m[3] * p.offsetHeight };
        op = +getComputedStyle(p).opacity;
      }
    }
    a = desde && (desde.nodeType ? SK.pildora.caja(desde, c) : desde);
    b = hasta && (hasta.nodeType ? SK.pildora.caja(hasta, c) : hasta);
    if (!a && !b) return;
    if (a && b && a.x === b.x && a.y === b.y && a.w === b.w) return;
    fin = b || a;
    if (p && p.parentNode) p.parentNode.removeChild(p);
    p = c._pildora = SK.el('div', 'pildora');   // siempre nueva: así la animación arranca de cero
    p.setAttribute('aria-hidden', 'true');
    clearTimeout(c._pildoraT);
    p.style.width = fin.w + 'px';
    p.style.height = fin.h + 'px';
    p.style.setProperty('--desde', a ? 'translate(' + a.x + 'px,' + a.y + 'px) scale(' + a.w / fin.w + ',' + a.h / fin.h + ')' : 'translate(' + b.x + 'px,' + b.y + 'px)');
    p.style.setProperty('--desde-op', a ? String(op) : '0');
    p.style.transform = 'translate(' + fin.x + 'px,' + fin.y + 'px)';
    p.style.opacity = b ? '1' : '0';
    c.classList.add('moviendo');
    c.insertBefore(p, c.firstChild);
    c._pildoraT = setTimeout(function () {
      c.classList.remove('moviendo');
      if (p.parentNode) p.parentNode.removeChild(p);
    }, SK.MS.normal * 2);   // con margen, por si la Tab 2 arranca tarde la transición
  };
  // Caja de un botón dentro de su contenedor, sin transform (offset*: no la achica el scale(.96) del toque).
  SK.pildora.caja = function (el, c) {
    var x = el.offsetLeft, y = el.offsetTop;
    if (el.offsetParent !== c) { x -= c.offsetLeft + c.clientLeft; y -= c.offsetTop + c.clientTop; }
    return { x: x, y: y, w: el.offsetWidth, h: el.offsetHeight };
  };

  // Color: rgb (0–255) → [tono 0–360, saturación 0–1, luminosidad 0–1], y de vuelta a 'hsl(…)'.
  SK.aHsl = function (r, g, b) {
    var mx, mn, h, s, l, d;
    r /= 255; g /= 255; b /= 255;
    mx = Math.max(r, g, b); mn = Math.min(r, g, b); l = (mx + mn) / 2; d = mx - mn;
    if (!d) return [0, 0, l];
    s = d / (1 - Math.abs(2 * l - 1));
    h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, s, l];
  };
  SK.hsl = function (h, s, l) { return 'hsl(' + Math.round(h) + ',' + (s * 100).toFixed(1) + '%,' + (l * 100).toFixed(1) + '%)'; };

  // Atajo de teclado para mostrar: ['ctrl','shift','f9'] → 'Ctrl + Shift + F9'.
  var TECLA_TXT = { ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', win: SK.enLinux ? 'Super' : 'Win', esc: 'Esc', espacio: SK.t('Espacio'), retroceso: SK.t('Retroceso'), inicio: SK.t('Inicio'), fin: SK.t('Fin'),
    arriba: SK.t('Arriba'), abajo: SK.t('Abajo'), izquierda: SK.t('Izquierda'), derecha: SK.t('Derecha'), pausa: SK.t('Pausa'), reproducir: SK.t('Reproducir'),
    siguiente: SK.t('Siguiente'), anterior: SK.t('Anterior'), silencio: SK.t('Silencio'), supr: SK.t('Supr'), repag: SK.t('RePág'), avpag: SK.t('AvPág'), imppant: SK.t('ImpPant'), 'vol+': 'Vol +', 'vol-': 'Vol −' };
  SK.atajo = function (l) {
    return (l || []).map(function (k) { return TECLA_TXT[k] || (k.length < 4 ? k.toUpperCase() : k.charAt(0).toUpperCase() + k.slice(1)); }).join(' + ');
  };

  // Raíz de la interfaz: el lienzo de 1280 × 800 (#app).
  SK.raiz = function () { return SK.$('app') || document.body; };

  // Posición de un elemento dentro de #app (para colgar ventanas de un botón).
  SK.rectEnApp = function (el) {
    var r = el.getBoundingClientRect(), a = SK.raiz().getBoundingClientRect();
    return { left: r.left - a.left, top: r.top - a.top, width: r.width, height: r.height, right: r.right - a.left, bottom: r.bottom - a.top };
  };
})();
