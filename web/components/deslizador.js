// Deslizador vertical u horizontal (GUIA-ESTILO.md §4): píldora con el relleno del acento y el ícono adentro, sin tirador.
// Arrastre: el rectángulo se mide una vez al empezar, los
// touchmove se juntan y se aplica uno por cuadro, un toque salta a ese valor y las flechas del teclado lo mueven.
//
// var d = SK.deslizador({ vertical: true, valor: 65, etiqueta: 'Volumen', icono: SK.icono('volumen', 28),
//                         alCambiar: function (v, final) { … } });   // final: true al soltar o con el teclado
// d.el (va al DOM), d.poner(v) (desde datos: no llama a alCambiar ni pisa un arrastre), d.silenciar(bool),
// d.activar(bool), d.valor().
// diferir: true → con touch no salta al apoyar el dedo: decide en el primer movimiento (vertical arrastra; horizontal
// deja desplazar lo que lo contiene) y un toque sin movimiento salta al valor al soltar. Para filas que se desplazan.
(function () {
  'use strict';
  var SK = window.SK;
  var ARR = null;                       // arrastre en curso: { d, rect, tactil }
  var PEND = { hay: 0, x: 0, y: 0, cuadro: 0 };
  var INI = null;                       // toque diferido sin decidir: { d, x, y }

  function valorEn(d, r, x, y) {
    var f = d.vertical ? (r.bottom - y) / r.height : (x - r.left) / r.width;
    return Math.round(SK.limitar(f, 0, 1) * 100);   // el relleno queda bajo el dedo
  }

  function crear(o) {
    o = o || {};
    var d = { vertical: o.vertical !== false, v: -1, apagado: false, diferir: !!o.diferir, alCambiar: o.alCambiar || function () {} };
    var el = SK.el('div', 'desl ' + (d.vertical ? 'desl-v' : 'desl-h') + (o.clase ? ' ' + o.clase : ''));
    var relleno = SK.el('div', 'desl-relleno');
    el.setAttribute('role', 'slider');
    el.setAttribute('tabindex', '0');
    el.setAttribute('aria-label', o.etiqueta || SK.t('Volumen'));
    el.setAttribute('aria-valuemin', '0');
    el.setAttribute('aria-valuemax', '100');
    el.setAttribute('aria-orientation', d.vertical ? 'vertical' : 'horizontal');
    el.appendChild(relleno);
    // Vertical: el ícono va dentro del relleno, arriba, y sube con él. Horizontal: queda fijo a la izquierda.
    if (o.icono) {
      if (d.vertical) relleno.innerHTML = o.icono;
      else el.appendChild(SK.el('span', 'desl-ico', o.icono));
    }
    d.el = el;

    // animar: el valor llega de afuera (no del dedo) → el relleno llega en --motion-normal (§7). Nunca la primera vez.
    function pintar(v, animar) {
      if (v === d.v) return;
      relleno.style.transition = animar && d.v !== -1 ? 'transform var(--motion-normal) var(--ease-estandar)' : 'none';
      d.v = v;
      relleno.style.transform = d.vertical ? 'translateY(' + (100 - v) + '%)' : 'translateX(' + (v - 100) + '%)';
    }
    d.cambiar = function (v, final) {
      var antes = d.v;
      pintar(v);
      if (final) el.setAttribute('aria-valuenow', String(v));
      if (v !== antes || final) d.alCambiar(v, !!final);
    };
    d.poner = function (v) {
      if (ARR && ARR.d === d) return;   // los datos que llegan no pisan el dedo
      v = Math.round(SK.limitar(+v || 0, 0, 100));
      pintar(v, true);
      el.setAttribute('aria-valuenow', String(v));
    };
    d.valor = function () { return d.v; };
    d.silenciar = function (si) { el.classList.toggle('silenciado', !!si); };
    d.activar = function (si) {
      d.apagado = !si;
      el.classList.toggle('inactivo', d.apagado);
      el.setAttribute('aria-disabled', d.apagado ? 'true' : 'false');
    };

    el.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      if (d.diferir) { INI = d.apagado ? null : { d: d, x: e.touches[0].clientX, y: e.touches[0].clientY }; return; }
      empezar(d, e.touches[0].clientX, e.touches[0].clientY, true);
      if (ARR) e.preventDefault();
    }, { passive: false });
    el.addEventListener('touchmove', function (e) {
      var t = e.touches[0], dx, dy;
      if (!ARR && INI && INI.d === d && t) {
        dx = Math.abs(t.clientX - INI.x); dy = Math.abs(t.clientY - INI.y);
        if (Math.max(dx, dy) < 6) return;
        if (dy > dx) empezar(d, t.clientX, t.clientY, true);
        INI = null;
      }
      if (!ARR || ARR.d !== d || !t) return;
      e.preventDefault();
      encolar(t.clientX, t.clientY);
    }, { passive: false });
    // Termina cuando se levanta el último dedo (un segundo dedo que se suelta no corta el arrastre).
    el.addEventListener('touchend', function (e) {
      if (e.touches.length) return;
      if (!ARR && INI && INI.d === d) { empezar(d, INI.x, INI.y, true); INI = null; }   // toque sin movimiento
      terminar();
    });
    el.addEventListener('touchcancel', function () { INI = null; terminar(); });
    el.addEventListener('mousedown', function (e) { if (e.button === 0) empezar(d, e.clientX, e.clientY, false); });
    el.addEventListener('keydown', function (e) {
      var k = e.key, paso = e.shiftKey ? 10 : 1, v = d.v;
      if (d.apagado) return;
      if (k === 'ArrowUp' || k === 'ArrowRight') v += paso;
      else if (k === 'ArrowDown' || k === 'ArrowLeft') v -= paso;
      else if (k === 'Home') v = 0;
      else if (k === 'End') v = 100;
      else return;
      e.preventDefault();
      d.cambiar(SK.limitar(v, 0, 100), true);
    });

    d.poner(o.valor || 0);
    return d;
  }

  function empezar(d, x, y, tactil) {
    var r;
    if (d.apagado) return;
    r = d.el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return;
    // Si la pantalla o el diálogo todavía están entrando (se corren hasta 16 px), se vuelve a medir en cada movimiento hasta que termine.
    ARR = { d: d, rect: r, tactil: tactil, entrando: !!d.el.closest('.entra') };
    d.cambiar(valorEn(d, r, x, y), false);   // un toque sobre la pista salta a ese valor
  }
  function mover(x, y) {
    if (!ARR) return;
    if (ARR.entrando) { ARR.rect = ARR.d.el.getBoundingClientRect(); ARR.entrando = !!ARR.d.el.closest('.entra'); }
    ARR.d.cambiar(valorEn(ARR.d, ARR.rect, x, y), false);
  }
  // Los touchmove llegan más rápido de lo que se dibuja: se guarda la última posición y se aplica una vez por cuadro.
  function encolar(x, y) {
    PEND.x = x; PEND.y = y; PEND.hay = 1;
    if (!PEND.cuadro) { PEND.cuadro = 1; SK.cuadro(vaciar); }
  }
  function vaciar() {
    PEND.cuadro = 0;
    if (!PEND.hay) return;
    PEND.hay = 0;
    mover(PEND.x, PEND.y);
  }
  function terminar() {
    var a = ARR;
    if (!a) return;
    if (PEND.hay) vaciar();
    ARR = null;
    a.d.cambiar(a.d.v, true);
  }

  document.addEventListener('mousemove', function (e) { if (ARR && !ARR.tactil) encolar(e.clientX, e.clientY); });
  document.addEventListener('mouseup', function () { if (ARR && !ARR.tactil) terminar(); });
  // Si la pantalla cambia de tamaño en medio de un arrastre, se vuelve a medir.
  window.addEventListener('resize', function () { if (ARR) ARR.rect = ARR.d.el.getBoundingClientRect(); });

  SK.deslizador = crear;
})();
