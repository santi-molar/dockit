// Aviso flotante (notificaciones de la PC) y aviso breve (toast). Ninguno oscurece la pantalla ni cuenta como ventana.
(function () {
  'use strict';
  var SK = window.SK;

  // ---------- Aviso flotante (GUIA-ESTILO.md §4, frame 04) ----------
  // Lo usan las notificaciones de Windows (nucleo/notificaciones.js).
  // SK.aviso({ logo: url, fondo: color detrás del logo (opcional), app: 'Discord', cuando: 'ahora', extra: '3 mensajes', titulo, remitente, texto,
  //            acciones: [{ texto, tipo, accion }], duracion: 6000 }) → { el, cerrar, actualizar(o) }.
  // Uno por vez (uno nuevo reemplaza al anterior). Se va solo, o deslizándolo hacia arriba; mientras se toca, no se va.
  var AV = null;
  var DURACION = 6000;

  function quitar() {
    var a = AV;
    if (!a) return;
    AV = null;
    clearTimeout(a.t);
    // Sale hacia arriba (§7); si se lo estaba deslizando, sigue desde donde quedó el dedo.
    a.el.style.setProperty('--dy', (a.dy || 0) + 'px');
    a.el.setAttribute('inert', '');
    SK.animar(a.el, 'sale', SK.MS.rapido, function () { if (a.el.parentNode) a.el.parentNode.removeChild(a.el); });
    if (a.alCerrar) a.alCerrar();
  }

  SK.on('suspension', function (on) { if (on) quitar(); });

  SK.aviso = function (o) {
    var el, cuerpo, meta, acc, a;
    quitar();
    el = SK.el('div', 'aviso');
    el.setAttribute('role', 'status');
    el.setAttribute('aria-label', SK.t('Notificación de {0}', o.app || ''));
    if (o.logo) {
      var img = SK.el('img', 'aviso-logo');
      img.src = o.logo;
      img.alt = '';
      img.addEventListener('error', function () { if (img.parentNode) img.parentNode.removeChild(img); });   // app sin ícono
      if (o.fondo) { img.style.background = o.fondo; img.className += ' con-fondo'; }
      el.appendChild(img);
    }
    cuerpo = SK.el('div', 'aviso-cuerpo');
    meta = SK.el('div', 'aviso-meta');
    cuerpo.appendChild(meta);
    cuerpo.appendChild(SK.el('div', 'aviso-titulo recorte'));
    cuerpo.appendChild(SK.el('div', 'aviso-texto recorte'));
    if (o.acciones && o.acciones.length) {
      acc = SK.el('div', 'aviso-acciones');
      o.acciones.forEach(function (x) {
        acc.appendChild(SK.boton({ texto: x.texto, tipo: x.tipo, chico: true, cierra: false, accion: function () { if (x.accion) x.accion(); if (AV === a) quitar(); } }));
      });
      cuerpo.appendChild(acc);
    }
    el.appendChild(cuerpo);
    a = AV = { el: el, t: 0, alCerrar: o.alCerrar, dur: o.duracion || DURACION };

    function pintar(p) {
      meta.innerHTML = SK.esc(p.app || '') + '<span>·</span>' + SK.esc(p.cuando || SK.t('ahora')) +
        (p.extra ? '<span class="aviso-extra">' + SK.esc(p.extra) + '</span>' : '');
      cuerpo.children[1].textContent = p.titulo || '';
      cuerpo.children[2].innerHTML = (p.remitente ? '<b>' + SK.esc(p.remitente) + ':</b> ' : '') + SK.esc(p.texto || '');
    }
    // Mientras hay un dedo apoyado no se cuenta el tiempo; al soltar se vuelve a programar.
    function programar() { clearTimeout(a.t); if (a.tocando) return; a.t = setTimeout(function () { if (AV === a) quitar(); }, a.dur); }
    pintar(o);
    arrastrable(a, programar);
    SK.raiz().appendChild(el);
    SK.animar(el, 'entra', SK.MS.normal);
    programar();
    return {
      el: el,
      cerrar: function () { if (AV === a) quitar(); },
      // Para agrupar mensajes seguidos en el mismo aviso: cambia el contenido y vuelve a contar el tiempo.
      actualizar: function (p) { if (AV !== a) return; pintar(p); programar(); }
    };
  };

  // Deslizar hacia arriba lo descarta; si no pasa el umbral, vuelve a su lugar. Sigue al dedo con transform.
  function arrastrable(a, reprogramar) {
    var el = a.el, y0 = null, dy = 0;
    el.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      y0 = e.touches[0].clientY; dy = 0;
      SK.animar.parar(el, 'entra');   // que siga al dedo aunque todavía estuviera entrando
      a.tocando = true;
      clearTimeout(a.t);
    }, { passive: true });
    el.addEventListener('touchmove', function (e) {
      if (y0 === null) return;
      dy = a.dy = Math.min(0, e.touches[0].clientY - y0);
      el.style.transform = dy ? 'translateY(' + dy + 'px)' : '';
      el.style.opacity = dy ? String(Math.max(0.3, 1 + dy / 120)) : '';
    }, { passive: true });
    function soltar() {
      if (y0 === null) return;
      y0 = null;
      if (AV !== a) return;   // ya lo reemplazó otro aviso: este arrastre no cierra al nuevo
      a.tocando = false;
      if (dy < -40) { quitar(); return; }
      a.dy = 0;
      el.style.transform = '';
      el.style.opacity = '';
      reprogramar();
    }
    el.addEventListener('touchend', soltar);
    el.addEventListener('touchcancel', soltar);
  }
  SK.aviso.cerrar = quitar;

  // ---------- Aviso breve (toast) — GUIA-ESTILO.md §9 ----------
  // Tarjeta --surface-3 de radio 16, centrada arriba de la barra inferior, 3 s. Uno nuevo reemplaza al anterior.
  var TO = { el: null, t: 0 };
  SK.toast = function (msg) {
    var el = TO.el;
    if (!el) {
      el = TO.el = SK.el('div', 'toast');
      el.setAttribute('role', 'status');
    }
    el.textContent = msg;
    SK.animar.parar(el, 'sale');   // un toast nuevo mientras el anterior se iba: se queda
    if (el.parentNode !== SK.raiz()) { SK.raiz().appendChild(el); SK.animar(el, 'entra', SK.MS.normal); }
    el.style.left = Math.round(SK.raiz().offsetWidth / 2 - el.offsetWidth / 2) + 'px';
    clearTimeout(TO.t);
    // Entra desde abajo; a los 3 s sale con opacity (§7).
    TO.t = setTimeout(function () { SK.animar(el, 'sale', SK.MS.rapido, function () { if (el.parentNode) el.parentNode.removeChild(el); }); }, 3000);
  };
})();
