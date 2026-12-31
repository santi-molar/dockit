// La PC en Inicio. La temperatura en el número y el uso en la barra. En 1 × 1, la CPU y la GPU: tocarlo abre un panel con los detalles y la
// RAM, donde menos moleste (cuadricula.js, panelDe), y mantenerlo presionado 1 s, las opciones (suspender, reiniciar y apagar). En 2 × 2, las
// tres con el uso y un botón para las opciones. Los datos los pide inicio.js.
(function () {
  'use strict';
  var SK = window.SK, el = {}, d = null, abierto = false, z = '';   // z: el tamaño (cuadricula.js)
  var CARGA_MS = 1000, TOQUE_MS = 350, ESPERA_MS = 120, DOBLE_MS = 400, MUEVE = 12, CALOR = 85;   // ESPERA_MS: un toque corto no llega a ponerse rojo

  // [nombre, uso, temperatura, lo que va al lado del nombre en el panel]
  function partes() {
    function una(n, x) { x = x || {}; return { n: n, v: x.load == null ? null : SK.limitar(Math.round(x.load), 0, 100), t: x.temp == null ? null : Math.round(x.temp) }; }
    var r = d && d.ram, l = [una('CPU', d && d.cpu), una('GPU', d && d.gpu), una('RAM', r && { load: r.percent })];
    l.forEach(function (x) { x.dato = x.t == null ? '' : x.t + '°'; x.calor = x.t != null && x.t >= CALOR; });
    if (r && r.used) l[2].dato = Math.round(r.used / 1073741824) + ' GB';
    return l;
  }
  function uso(x) { return x.v == null ? '–' : x.v + '%'; }
  function dicho(x) { return x.n + ': ' + (x.v == null ? SK.t('sin datos') : x.v + ' %') + (x.t == null ? '' : ', ' + SK.t('{0} grados', x.t)); }

  function pintar() {
    var l = partes(), k = JSON.stringify(l);
    if (!z) return;
    if (k !== el.k) {
      el.k = k;
      if (z === 'd') el.datos.setAttribute('aria-label', l.map(function (x, i) { return dicho(x) + (i === 2 && x.dato ? ', ' + x.dato : ''); }).join('. '));
      else el.boton.setAttribute('aria-label', SK.t('PC. {0}. Tocar para ver los detalles; mantener presionado para apagar, suspender o reiniciar', dicho(l[0]) + '. ' + dicho(l[1])));
      el.cols.forEach(function (c, i) { columna(c, l[i], i); });
    }
    if (abierto) pintarPanel(l);
  }
  // En 1 × 1 el alto de la barra es fijo; en 2 × 2 es el que quede (.alta lo agranda).
  function columna(c, x, i) {
    var alto = SK.movil ? 35 : 60, ancho = z === 'd' ? (SK.movil ? 12 : 22) : SK.movil ? 7 : 12, h = x.v ? Math.max(ancho, Math.round(alto * x.v / 100)) : 0, usado = c.querySelector('b');
    c.classList.toggle('calor', x.calor);
    c.children[0].textContent = x.t == null ? uso(x) : x.t + '°';   // sin el lector de temperaturas, el uso
    c.querySelector('i').style.display = (z === 'd' ? x.v > 93 : h && alto - h <= 10) ? 'none' : '';   // lo libre no entra
    usado.style.height = z === 'd' ? 'max(' + ancho + 'px, calc(' + x.v + '% - ' + (SK.movil ? 2.5 : 3.5) + 'px))' : h + 'px';
    usado.style.display = h ? '' : 'none';
    if (z === 'd') c.children[3].textContent = i === 2 ? x.dato : x.t == null ? '' : uso(x);
  }

  // ---------- Panel ----------
  function crearPanel() {
    var w = el.panel = SK.el('div', 'tarjeta pcp', '<div class="pcp-cab"><span>PC</span></div>'), b = w.firstChild.appendChild(SK.el('button', 'btn pcp-cerrar', SK.icono('cerrar', 20)));
    w.setAttribute('role', 'group');
    w.setAttribute('aria-label', 'PC');
    b.setAttribute('aria-label', SK.t('Cerrar'));
    b.addEventListener('click', function () { cerrar(); el.boton.focus(); });
    el.filas = [0, 1, 2].map(function () {
      var f = w.appendChild(SK.el('div', 'pcp-fila', '<div><span></span><small></small><b></b></div><svg aria-hidden="true"><path/><path/></svg>'));
      f.setAttribute('role', 'img');
      return f;
    });
    // Con teclado o lector de pantalla no se puede mantener presionado: a la vista, solo cuando se llega con el teclado.
    b = w.appendChild(SK.el('button', 'btn pcp-opciones', SK.icono('apagar', 24)));
    b.appendChild(SK.texto('span', '', SK.t('Apagar, suspender o reiniciar')));
    b.addEventListener('click', opciones);
  }
  // La barra ondulada, quieta: lo usado en ondas y lo libre recto.
  function onda(v, w) {
    var g = SK.movil ? 6 : 7, a = SK.movil ? 3.4 : 4, largo = SK.movil ? 28 : 32, m = g / 2, y = a + m, fin = m + Math.max(0, (w - g) * v / 100), s = 'M' + m + ' ' + y, x;
    for (x = m + 2; x < fin; x += 2) s += 'L' + x + ' ' + (y - a * Math.sin((x - m) / largo * 2 * Math.PI)).toFixed(1);
    return [v ? s + 'L' + (fin + .1).toFixed(1) + ' ' + (y - a * Math.sin((fin - m) / largo * 2 * Math.PI)).toFixed(1) : '', fin + 2 * g < w - m || !v ? 'M' + (v ? fin + 2 * g - 1 : m) + ' ' + y + 'H' + (w - m) : ''];
  }
  function pintarPanel(l) {
    l.forEach(function (x, i) {
      var f = el.filas[i], t = f.firstChild.children, s = f.lastChild, w = s.clientWidth, k = [JSON.stringify(x), w].join(), o;
      if (f._k === k || !w) return;
      f._k = k;
      f.setAttribute('aria-label', dicho(x) + (i === 2 && x.dato ? ', ' + x.dato : ''));
      f.classList.toggle('calor', x.calor);
      t[0].textContent = x.n; t[1].textContent = x.dato; t[2].textContent = uso(x);
      o = onda(x.v || 0, w);
      s.children[0].setAttribute('d', o[1]); s.children[1].setAttribute('d', o[0]);
    });
  }
  function abrir() {
    if (!el.panel) crearPanel();
    abierto = true;
    el.boton.setAttribute('aria-expanded', 'true');
    SK.widgets.poner('pc', el.panel);
    pintar();
  }
  function cerrar() { SK.widgets.quitar('pc'); }

  // ---------- Mantener presionado: las opciones ----------
  // El casillero se ve como un acceso rojo mientras el borde se completa. Soltar antes, o moverse, no hace nada.
  function tocar(b) {
    var t = 0, rojo = 0, desde = 0, x, y;
    function soltar() { clearTimeout(t); clearTimeout(rojo); t = 0; b.classList.remove('cargando'); }
    b.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      soltar();
      desde = Date.now(); x = e.clientX; y = e.clientY;
      rojo = setTimeout(function () { b.classList.add('cargando'); }, ESPERA_MS);
      t = setTimeout(function () { soltar(); opciones(); }, CARGA_MS);
    });
    b.addEventListener('pointermove', function (e) { if (t && Math.abs(e.clientX - x) + Math.abs(e.clientY - y) > MUEVE) { soltar(); desde = 0; } });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (n) { b.addEventListener(n, soltar); });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    // detail 0: con teclado o lector de pantalla.
    b.addEventListener('click', function (e) { if (e.detail && Date.now() - desde > TOQUE_MS) return; if (abierto) cerrar(); else abrir(); });
  }
  // Suspender, reiniciar y apagar: tocar una la hace en el momento, sin otra pregunta. También desde el engranaje (components/equipo.js).
  function opciones() {
    var c = SK.el('div'), g, dlg, desde = Date.now(), ocupado = false;
    c.appendChild(SK.texto('p', 'energia-texto', SK.t('Reiniciar y apagar cierran todas las aplicaciones abiertas.')));
    g = c.appendChild(SK.el('div', 'energia'));
    [['suspend', 'luna', SK.t('Suspender'), SK.t('Suspendiendo la PC…'), SK.t('No se pudo suspender la PC')], ['restart', 'reiniciar', SK.t('Reiniciar'), SK.t('Reiniciando la PC…'), SK.t('No se pudo reiniciar la PC')],
      ['shutdown', 'apagar', SK.t('Apagar'), SK.t('Apagando la PC…'), SK.t('No se pudo apagar la PC')]].forEach(function (x) {
      var b = g.appendChild(SK.el('button', 'btn energia-' + x[0], SK.icono(x[1], SK.movil ? 26 : 32)));
      b.appendChild(SK.texto('span', '', x[2]));
      b.addEventListener('click', function (e) {
        if (ocupado || (e.detail && Date.now() - desde < DOBLE_MS)) return;   // el segundo toque de un doble no elige
        ocupado = true;
        dlg.cerrar();
        SK.lx('POST', '/api/pc/power', { action: x[0] }, function (s) {
          SK.toast(s === 200 ? x[3] : s === 503 ? SK.t('Apagar la PC solo funciona en Windows') : s === 0 || s === 403 ? SK.msg(s) : x[4]);
        });
      });
    });
    dlg = SK.dialogo({ titulo: SK.t('¿Qué hacemos con la PC?'), ancho: SK.movil ? 560 : 640, cuerpo: c });
  }
  SK.pc = { opciones: opciones };

  // ---------- Los dos tamaños ----------
  function armar() {
    var col = '<span class="pcw-col"><span></span><em><i></i><b></b></em><small></small>', b;
    el.raiz.textContent = ''; el.k = '';
    el.raiz.classList.toggle('grande', z === 'd');
    if (z === 'd') {
      el.datos = el.raiz.appendChild(SK.el('div', 'pcg-datos', [col, col, col].join('<small></small></span>') + '<small></small></span>'));
      el.datos.setAttribute('role', 'img');
      b = el.raiz.appendChild(SK.el('button', 'btn pcg-apagar', SK.icono('apagar', SK.movil ? 24 : 30)));
      b.setAttribute('aria-label', SK.t('Apagar, suspender o reiniciar'));
      b.addEventListener('click', opciones);
    } else {
      el.boton = el.raiz.appendChild(SK.el('button', 'btn pcw', '<span class="pcw-datos">' + col + '</span>' + col + '</span></span><span class="pcw-apagar"><span class="pcw-borde"></span><span class="pcw-tapa"><i></i></span><span class="pcw-tapa izq"><i></i></span>' + SK.icono('apagar', SK.movil ? 38 : 66, 2.4) + '</span>'));
      el.boton.setAttribute('aria-expanded', 'false');
      tocar(el.boton);
    }
    el.cols = [].slice.call(el.raiz.querySelectorAll('.pcw-col'));
    el.cols.forEach(function (c, i) { c.children[2].textContent = ['CPU', 'GPU', 'RAM'][i]; });
    pintar();
  }

  // Los llama inicio.js: crear, con la caja del widget; poner, con su lugar; datos, con cada lectura (null: la PC no responde);
  // latir, cuando algo cambió de lugar; cerrado, al sacar el panel.
  SK.wgPc = {
    crear: function (raiz) { el.raiz = raiz; },
    poner: function (c) { if (c.z !== z) { z = c.z; armar(); } },
    datos: function (x) { d = x; pintar(); },
    latir: function () { if (abierto) pintar(); },
    conPanel: function (x) { return x.z === 'u'; },
    cerrar: cerrar,
    cerrado: function () { abierto = false; el.boton.setAttribute('aria-expanded', 'false'); }
  };
})();
