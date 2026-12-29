// La PC: widget de 1 × 1 de Inicio (docs/PLAN-0.6.0.md, etapa 13). La temperatura en el número y el uso en la barra, de la CPU y la GPU.
// Tocarlo abre un panel con los detalles y la RAM, donde menos moleste (cuadricula.js, panelPc); mantenerlo presionado 1 s, el cartel
// para apagar. Con teclado no se puede mantener presionado: para eso está en el engranaje. Los datos los pide inicio.js.
(function () {
  'use strict';
  var SK = window.SK, el = {}, d = null, abierto = false;
  var CARGA_MS = 1000, TOQUE_MS = 350, ESPERA_MS = 120, MUEVE = 12, CALOR = 85;   // ESPERA_MS: un toque corto no llega a ponerse rojo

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
    var l = partes(), alto = SK.movil ? 35 : 60, ancho = SK.movil ? 7 : 12, k = JSON.stringify(l);
    if (k !== el.k) {
      el.k = k;
      el.boton.setAttribute('aria-label', SK.t('PC. {0}. Tocar para ver los detalles; mantener presionado para apagar', dicho(l[0]) + '. ' + dicho(l[1])));
      l.slice(0, 2).forEach(function (x, i) {
        var c = el.cols[i], h = x.v == null ? 0 : Math.max(ancho, Math.round(alto * x.v / 100));
        c.classList.toggle('calor', x.calor);
        c.children[0].textContent = x.dato || uso(x);   // sin el lector de temperaturas, el uso
        c.querySelector('i').style.display = h && alto - h <= 10 ? 'none' : '';   // lo libre no entra
        c.querySelector('b').style.height = h + 'px';
        c.querySelector('b').style.display = h ? '' : 'none';
      });
    }
    if (abierto) pintarPanel(l);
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

  // ---------- Mantener presionado: apagar ----------
  // El casillero se ve como un acceso rojo mientras el borde se completa. Soltar antes, o moverse, no hace nada.
  function tocar(b) {
    var t = 0, rojo = 0, desde = 0, x, y;
    function soltar() { clearTimeout(t); clearTimeout(rojo); t = 0; b.classList.remove('cargando'); }
    b.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      soltar();
      desde = Date.now(); x = e.clientX; y = e.clientY;
      rojo = setTimeout(function () { b.classList.add('cargando'); }, ESPERA_MS);
      t = setTimeout(function () { soltar(); SK.pc.apagar(); }, CARGA_MS);
    });
    b.addEventListener('pointermove', function (e) { if (t && Math.abs(e.clientX - x) + Math.abs(e.clientY - y) > MUEVE) { soltar(); desde = 0; } });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (n) { b.addEventListener(n, soltar); });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    // detail 0: con teclado o lector de pantalla.
    b.addEventListener('click', function (e) { if (e.detail && Date.now() - desde > TOQUE_MS) return; if (abierto) cerrar(); else abrir(); });
  }
  function confirmarApagado() {
    var ocupado = false;
    function energia(accion) {
      if (ocupado) return;
      ocupado = true;
      SK.lx('POST', '/api/pc/power', { action: accion }, function (s) {
        ocupado = false;
        if (s === 200) return SK.toast(accion === 'restart' ? SK.t('Reiniciando la PC…') : SK.t('Apagando la PC…'));
        SK.toast(s === 503 ? SK.t('Apagar la PC solo funciona en Windows') : s === 0 || s === 403 ? SK.msg(s) : accion === 'restart' ? SK.t('No se pudo reiniciar la PC') : SK.t('No se pudo apagar la PC'));
      });
    }
    SK.dialogo({ titulo: SK.t('¿Apagar la PC?'), ancho: 520, cuerpo: SK.t('Se cierran todas las aplicaciones abiertas y {0} pierde la conexión.', SK.equipo),
      acciones: [{ tipo: 'contorno', texto: SK.t('Reiniciar'), accion: function () { energia('restart'); } },
        { tipo: 'peligro', texto: SK.t('Apagar'), accion: function () { energia('shutdown'); } }] });
  }
  SK.pc = { apagar: confirmarApagado };   // también desde el engranaje (components/equipo.js)

  // Los llama inicio.js: crear, con la caja del widget; datos, con cada lectura (null: la PC no responde);
  // latir, cuando algo cambió de lugar; cerrado, al sacar el panel.
  SK.wgPc = {
    crear: function (raiz) {
      var col = '<span class="pcw-col"><span></span><em><i></i><b></b></em><small></small></span>';
      el.boton = raiz.appendChild(SK.el('button', 'btn pcw', '<span class="pcw-datos">' + col + col + '</span><span class="pcw-apagar"><span class="pcw-borde"></span><span class="pcw-tapa"><i></i></span><span class="pcw-tapa izq"><i></i></span>' + SK.icono('apagar', SK.movil ? 38 : 66, 2.4) + '</span>'));
      el.cols = [].slice.call(el.boton.querySelectorAll('.pcw-col'));
      ['CPU', 'GPU'].forEach(function (n, i) { el.cols[i].lastChild.textContent = n; });
      el.boton.setAttribute('aria-expanded', 'false');
      tocar(el.boton);
      pintar();
    },
    datos: function (x) { d = x; pintar(); },
    latir: function () { if (abierto) pintar(); },
    cerrar: cerrar,
    cerrado: function () { abierto = false; el.boton.setAttribute('aria-expanded', 'false'); }
  };
})();
