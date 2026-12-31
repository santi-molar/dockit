// Aviso flotante (notificaciones de la PC) y aviso breve (toast). Ninguno oscurece la pantalla ni cuenta como ventana.
(function () {
  'use strict';
  var SK = window.SK;

  // ---------- Aviso flotante (docs/PLAN-0.6.0.md, etapa 8; reemplaza al del frame 04) ----------
  // Lo usan las notificaciones de Windows (nucleo/notificaciones.js) y el pomodoro.
  // SK.aviso({ icono: nombre, el de los avisos de Dockit; o de otra app, img: su dibujo en blanco, ya cargado (silueta: uno separado de su ícono), y
  // color: el suyo ('' el gris); sin img, la inicial de app; sin app, la campana. nombre, texto, duracion: 6000 })
  // o SK.aviso({ app, nodo: contenido propio, fijo: no se va solo ni al tocarlo }), el de Claude (screens/inicio/claude.js).
  // alCerrar(gesto): gesto, si lo corrió con el dedo. → { el, cerrar, actualizar(o) }. Uno por vez (uno nuevo reemplaza al anterior). Se va solo, al tocarlo o deslizándolo hacia abajo
  // (hacia arriba donde no hay barra); mientras se toca, no se va.
  var AV = null;
  var DURACION = 6000;

  function quitar(gesto) {
    var a = AV;
    if (!a) return;
    AV = null;
    clearTimeout(a.t);
    // Sale hacia su borde (§7, --sale en componentes.css); si se lo estaba deslizando, sigue desde donde quedó el dedo.
    a.el.style.setProperty('--dy', (a.dy || 0) + 'px');
    a.el.setAttribute('inert', '');
    SK.animar(a.el, 'sale', SK.MS.rapido, function () { if (a.el.parentNode) a.el.parentNode.removeChild(a.el); });
    if (a.alCerrar) a.alCerrar(gesto === true);
    SK.emit('aviso-fin');
  }

  SK.on('suspension', function (on) { if (on) quitar(); });

  SK.aviso = function (o) {
    var el, fig, nombre, texto, a, caja;
    quitar();
    SK.emit('aviso', o);   // el mate chusmea
    el = SK.el('div', 'aviso');
    el.setAttribute('role', 'status');
    a = AV = { el: el, t: 0, alCerrar: o.alCerrar, dur: o.duracion || DURACION, fijo: !!o.fijo };
    if (o.nodo) {
      el.classList.add('con-nodo');
      el.setAttribute('aria-label', SK.t('Notificación de {0}', o.app || ''));
      el.appendChild(o.nodo);
      if (!o.fijo) el.addEventListener('click', function () { if (AV === a) quitar(); });
      return poner();
    }
    fig = el.appendChild(SK.el('div', 'aviso-fig'));
    caja = el.appendChild(SK.el('div', 'aviso-cuerpo'));
    nombre = caja.appendChild(SK.el('div', 'aviso-nombre recorte'));
    texto = caja.appendChild(SK.el('div', 'aviso-texto recorte'));
    el.addEventListener('click', function () { if (AV === a) quitar(); });

    function pintar(p) {
      var ajeno = !p.icono && !!p.app;
      el.setAttribute('aria-label', p.app ? SK.t('Notificación de {0}', p.app) : SK.t('Notificación'));
      fig.className = 'aviso-fig' + (ajeno ? ' ajeno' : '') + (p.silueta ? ' silueta' : '');
      fig.style.background = ajeno && p.color || '';
      if (!ajeno) fig.innerHTML = SK.icono(p.icono || 'campana', 26);
      else { fig.textContent = p.img ? '' : SK.inicial(p.app); if (p.img) fig.appendChild(p.img); }
      nombre.textContent = p.nombre || p.app || '';
      texto.textContent = p.texto || '';
    }
    // Mientras hay un dedo apoyado no se cuenta el tiempo; al soltar se vuelve a programar.
    function programar() { clearTimeout(a.t); if (a.tocando || a.fijo) return; a.t = setTimeout(function () { if (AV === a) quitar(); }, a.dur); }
    pintar(o);
    return poner();
    function poner() {
      arrastrable(a, programar);
      SK.raiz().appendChild(el);
      SK.animar(el, 'entra', SK.MS.normal);
      subirToast();
      programar();
      return {
        el: el,
        cerrar: function () { if (AV === a) quitar(); },
        // Otra notificación mientras está a la vista: queda la última y vuelve a contar el tiempo.
        actualizar: function (p) { if (AV !== a) return; SK.emit('aviso', p); pintar(p); programar(); }
      };
    }
  };

  // Deslizar hacia su borde lo descarta; si no pasa el umbral, vuelve a su lugar. Sigue al dedo con transform.
  function arrastrable(a, reprogramar) {
    var el = a.el, y0 = null, dy = 0, s = 1;   // s: 1 se descarta hacia abajo; -1, hacia arriba
    el.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      y0 = e.touches[0].clientY; dy = 0;
      s = arriba() ? -1 : 1;
      SK.animar.parar(el, 'entra');   // que siga al dedo aunque todavía estuviera entrando
      a.tocando = true;
      clearTimeout(a.t);
    }, { passive: true });
    el.addEventListener('touchmove', function (e) {
      if (y0 === null) return;
      dy = a.dy = s * Math.max(0, s * (e.touches[0].clientY - y0));
      el.style.transform = dy ? 'translateY(' + dy + 'px)' : '';
      el.style.opacity = dy ? String(Math.max(0.3, 1 - s * dy / 120)) : '';
    }, { passive: true });
    function soltar() {
      if (y0 === null) return;
      y0 = null;
      if (AV !== a) return;   // ya lo reemplazó otro aviso: este arrastre no cierra al nuevo
      a.tocando = false;
      if (s * dy > 40) { quitar(true); return; }
      a.dy = 0;
      el.style.transform = '';
      el.style.opacity = '';
      reprogramar();
    }
    el.addEventListener('touchend', soltar);
    el.addEventListener('touchcancel', soltar);
  }
  SK.aviso.abierto = function () { return !!AV; };
  SK.aviso.cerrar = function () { quitar(); };

  // ---------- Aviso breve (toast) — GUIA-ESTILO.md §9 ----------
  // Tarjeta --surface-3 de radio 16, centrada arriba de la barra inferior, 3 s. Uno nuevo reemplaza al anterior.
  var TO = { el: null, t: 0 };
  // Dónde va el aviso flotante (componentes.css, celular.css): arriba si no hay barra o, en el celular, con una ventana abierta.
  function arriba() { var c = SK.raiz().classList; return c.contains('sin-barras') || c.contains('con-pleno') || c.contains('con-fotos') || (SK.movil && c.contains('con-ventana')); }
  SK.on('ventana', function () { SK.raiz().classList.toggle('con-ventana', SK.ventana.abierta()); subirToast(); });
  SK.on('pantalla', subirToast);
  SK.on('barras', subirToast);
  // Con un aviso flotante abajo, el toast va encima de él, sin taparlo.
  function subirToast() {
    if (TO.el) TO.el.style.bottom = AV && !arriba() ? SK.raiz().offsetHeight - AV.el.offsetTop + 8 + 'px' : '';
  }
  SK.toast = function (msg) {
    var el = TO.el;
    if (!el) {
      el = TO.el = SK.el('div', 'toast');
      el.setAttribute('role', 'status');
    }
    el.textContent = msg;
    SK.animar.parar(el, 'sale');   // un toast nuevo mientras el anterior se iba: se queda
    if (el.parentNode !== SK.raiz()) { SK.raiz().appendChild(el); SK.animar(el, 'entra', SK.MS.normal); }
    subirToast();
    el.style.left = Math.round(SK.raiz().offsetWidth / 2 - el.offsetWidth / 2) + 'px';
    clearTimeout(TO.t);
    // Entra desde abajo; a los 3 s sale con opacity (§7).
    TO.t = setTimeout(function () { SK.animar(el, 'sale', SK.MS.rapido, function () { if (el.parentNode) el.parentNode.removeChild(el); }); }, 3000);
  };
})();
