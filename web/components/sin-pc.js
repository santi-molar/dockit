// «Se cortó la conexión con la PC» (boceto de Docki): a los 15 s sin respuesta tapa la pantalla, con Docki buscando su cuerpo.
// Mientras está, prueba cada 3 s; al volver la PC, Docki salta y todo sigue donde estaba. No aparece en suspensión ni sobre una
// ventana abierta (las apps de Android, por ejemplo), y si se cierra con la X no vuelve hasta el próximo corte.
// Con Docki oculto desde la PC no aparece. Con la página oculta o en suspensión casi no se consulta: no se cuenta nada, y al volver
// se empieza de cero.
(function () {
  'use strict';
  var SK = window.SK, D = SK.dibujoDocki;
  var CORTE = 15000, CADA = 3000, FESTEJO = 1800;

  SK.sinPc = function (raiz) {
    var P = null, corte = 0, fallo = 0, cortado = false, cerrada = false;   // fallo: cuándo fue el último pedido sin respuesta
      // P: la pantalla a la vista { el, docki, titulo, texto, botones, probar, t }

    function dormida() { return document.hidden || SK.estado.suspendido; }
    function toca() { return cortado && !cerrada && !dormida() && !SK.ventana.abierta() && SK.pref.docki(); }
    function revisar() {
      if (toca()) { if (!P) mostrar(); } else if (P && !P.volvio) quitar();
    }

    // Pasaron los 15 s. Si hace rato que nadie consulta, antes se confirma: un solo pedido fallado no es un corte.
    function cumplir() {
      corte = 0;
      if (Date.now() - fallo > 5000) SK.lx('GET', '/api/meta', null, function (s) { if (s === 0 && !dormida()) { cortado = true; revisar(); } });
      else { cortado = true; revisar(); }
    }
    function olvidar() { clearTimeout(corte); corte = 0; cortado = false; }

    function mostrar() {
      var el = SK.el('div', 'sin-pc'), x = SK.el('button', 'btn sin-pc-x', SK.icono('cerrar', 24)), lado = SK.el('div', 'sin-pc-lado'), app = window.DockitAndroid;
      P = { el: el, t: 0, volvio: false };
      el.setAttribute('role', 'region');
      el.setAttribute('aria-label', SK.t('Conexión con la PC'));
      P.docki = el.appendChild(SK.el('div', 'sin-pc-docki', D.dibujo('perdido')));
      P.docki.setAttribute('data-gesto', 'perdido');
      el.appendChild(lado);
      lado.setAttribute('role', 'status');
      P.titulo = lado.appendChild(SK.texto('div', 'sin-pc-titulo', SK.t('Se cortó la conexión con la PC')));
      P.texto = lado.appendChild(SK.texto('p', 'sin-pc-texto', SK.wifi ? SK.t('Fijate que Dockit esté abierto y que la PC esté en el mismo WiFi. Se reintenta solo.') : SK.t('Fijate que Dockit esté abierto y que el cable esté conectado. Se reintenta solo.')));
      P.botones = lado.appendChild(SK.el('div', 'sin-pc-botones'));
      P.probar = P.botones.appendChild(SK.boton({ texto: SK.t('Probar de nuevo'), accion: function () { probar(true); } }));
      // Solo en la app y sin una PC ya vinculada (con una, sin cable pasa sola al WiFi).
      if (app && app.vincular && !SK.wifi && !app.vinculado()) P.botones.appendChild(SK.boton({ texto: SK.t('Vincular por WiFi'), clase: 'sin-pc-otro', accion: function () { app.vincular(); } }));
      x.setAttribute('aria-label', SK.t('Cerrar'));
      x.addEventListener('click', function () { cerrada = !P.volvio; quitar(); });
      el.appendChild(x);
      raiz.appendChild(el);
      el.tabIndex = -1;
      el.focus({ preventScroll: true });   // si estaba escribiendo, se cierra el teclado
      SK.animar(el, 'entra', SK.MS.lento);
      SK.animar(P.docki.lastChild, 'entra', 550);
      P.t = setTimeout(probar, CADA);
    }
    function quitar() {
      var p = P;
      P = null;
      clearTimeout(p.t);
      p.el.setAttribute('inert', '');
      SK.animar(p.el, 'sale', SK.MS.rapido, function () { raiz.removeChild(p.el); });
    }
    // Cualquier respuesta alcanza: el evento 'red' avisa que volvió.
    function probar(aMano) {
      var p = P;
      if (!p || p.volvio) return;
      clearTimeout(p.t);
      if (aMano === true) { p.probar.disabled = true; p.probar.textContent = SK.t('Probando…'); }
      SK.lx('GET', '/api/meta', null, function (s) {
        if (p !== P || s !== 0) return;
        clearTimeout(p.t);
        p.t = setTimeout(probar, CADA);
        setTimeout(function () { p.probar.disabled = false; p.probar.textContent = SK.t('Probar de nuevo'); }, aMano === true ? 500 : 0);   // que se note que probó
      });
    }
    function volvio() {
      var p = P;
      p.volvio = true;
      clearTimeout(p.t);
      p.docki.innerHTML = D.dibujo('contento');
      p.titulo.textContent = SK.t('Listo, volvió la PC');
      p.texto.textContent = SK.t('Seguís donde estabas.');
      p.botones.classList.add('sin-pc-nada');
      SK.animar(p.docki, 'entra', 650);
      p.t = setTimeout(function () { if (P === p) quitar(); }, FESTEJO);
    }

    SK.on('red', function (si) {
      if (!si) {
        fallo = Date.now();
        if (!corte && !cortado && !dormida()) corte = setTimeout(cumplir, CORTE);
        return;
      }
      olvidar(); cerrada = false;
      if (P && !P.volvio) volvio();
    });
    SK.on('suspension', function (on) { if (!on) return; olvidar(); if (P) quitar(); });
    document.addEventListener('visibilitychange', function () {
      if (P) { if (document.hidden) clearTimeout(P.t); else if (P.volvio) quitar(); else probar(); }
      else if (document.hidden) olvidar();
    });
    // Un teclado físico no llega a lo que quedó debajo.
    document.addEventListener('keydown', function (e) { if (P && !P.el.contains(e.target)) { e.preventDefault(); e.stopPropagation(); P.el.focus(); } }, true);
    SK.on('ventana', revisar);
    SK.on('preferencias', function (k) { if (k === 'docki') revisar(); });
  };
})();
