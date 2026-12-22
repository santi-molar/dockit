// Barra lateral (GUIA-ESTILO.md §3): Inicio, Mezclador y Ajustes, sin etiquetas, y el reloj vertical abajo.
// En el celular suma Spotify (la música es el uso principal).
// El reloj se actualiza al cambiar el minuto (un setTimeout por minuto); tocarlo entra en suspensión.
// En Inicio, sin widgets abiertos, lo reemplaza el reloj grande (SK.relojGrande): mismo temporizador y mismos toques.
// Cuál se ve lo decide una sola clase, 'con-reloj-grande' en #app (inicio.js).
// Dentro de Dockit Launcher, mantenerlo presionado (600 ms) abre las apps de la tablet (components/tablet.js).
(function () {
  'use strict';
  var SK = window.SK;
  var DIALOGOS = { mezclador: 1, ajustes: 1 };
  var DIAS = SK.t('DOM LUN MAR MIÉ JUE VIE SÁB').split(' ');
  var DIAS_LARGOS = SK.t('Domingo Lunes Martes Miércoles Jueves Viernes Sábado').split(' ');
  var MESES = SK.t('enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre').split(' ');
  if (SK.idioma === 'es') DIAS_LARGOS = DIAS_LARGOS.map(function (x) { return x.toLowerCase(); });

  SK.barraLateral = function (raiz) {
    var nav = SK.el('nav', 'lateral'), botones = {}, reloj, h, m, f, G = null, rt = 0;
    nav.setAttribute('aria-label', SK.t('Barra de navegación'));
    // Lugar de cada botón, medido una sola vez: medir en cada cambio de pantalla atrasaba la animación (ver SK.pildora).
    var CAJAS = {};
    function caja(k) {
      var b = k && botones[k], c;
      if (!b) return null;
      if (CAJAS[k]) return CAJAS[k];
      c = SK.pildora.caja(b, nav);
      if (c.w) CAJAS[k] = c;
      return c.w ? c : null;
    }
    function olvidar() { CAJAS = {}; }
    SK.on('formato', olvidar);
    window.addEventListener('resize', olvidar);
    [['inicio', SK.t('Inicio'), function () {
      // En el celular, tocarlo estando en Inicio (y sin una ventana abierta) pasa a la otra página.
      if (SK.movil && SK.pantallaActual() === 'inicio' && !SK.ventana.abierta()) return SK.paginaInicio();
      SK.ir('inicio');
    }],
      ['spotify', 'Spotify', function () { SK.ir('spotify'); }],
      ['mezclador', SK.t('Mezclador'), function () { SK.abrirMezclador(); }],
      ['ajustes', SK.t('Ajustes'), function () { SK.abrirAjustes(); }]
    ].forEach(function (b) {
      if (b[0] === 'spotify' && !SK.movil) return;
      var e = SK.el('button', 'btn', SK.icono(b[0], 26));
      e.setAttribute('aria-label', b[1]);
      e.addEventListener('click', b[2]);
      botones[b[0]] = e;
      nav.appendChild(e);
    });
    // Marca visual: la pantalla actual, o Mezclador o Ajustes mientras su diálogo está abierto (frame 07).
    // aria-current queda en la pantalla; los diálogos usan aria-expanded porque no son pantallas.
    SK.on('lateral', function (k) {
      var n, antes = null;
      for (n in botones) {
        if (botones[n].classList.contains('marcado')) antes = n;
        botones[n].classList.toggle('marcado', n === k);
        if (DIALOGOS[n]) botones[n].setAttribute('aria-expanded', k === n ? 'true' : 'false');
        else if (DIALOGOS[k]) continue;
        else if (n === k) botones[n].setAttribute('aria-current', 'page');
        else botones[n].removeAttribute('aria-current');
      }
      // En Letra y Suspensión la barra no se ve: no se mide ni se mueve nada.
      if (antes !== (botones[k] ? k : null) && !raiz.classList.contains('sin-barras')) SK.pildora(nav, caja(antes), caja(k));
    });

    reloj = SK.el('button', 'btn reloj');
    h = reloj.appendChild(SK.el('span', 'reloj-h'));
    m = reloj.appendChild(SK.el('span', 'reloj-m'));
    f = reloj.appendChild(SK.el('span', 'reloj-f'));
    function toques(reloj) {
      var t = 0, largo = false;
      function soltar() { clearTimeout(t); t = 0; }
      reloj.addEventListener('pointerdown', function (e) {
        largo = false;
        if (e.button || !SK.tablet || !SK.tablet.hay()) return;
        soltar();
        t = setTimeout(function () { t = 0; largo = true; SK.tablet.apps(); }, 600);
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (n) { reloj.addEventListener(n, soltar); });
      reloj.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      reloj.addEventListener('click', function () { if (largo) { largo = false; return; } SK.suspender(); });
    }
    toques(reloj);
    function pintar() {
      var d = new Date(), hh = d.getHours(), mm = ('0' + d.getMinutes()).slice(-2);
      h.textContent = hh;
      m.textContent = mm;
      f.textContent = DIAS[d.getDay()] + ' ' + d.getDate();
      reloj.setAttribute('aria-label', ayuda(d.getDate()));
      if (G) {
        G.h.textContent = hh; G.m.textContent = mm;
        G.dia.textContent = DIAS_LARGOS[d.getDay()];
        G.fecha.textContent = SK.t('{0} de {1}', d.getDate(), MESES[d.getMonth()]);
        G.el.setAttribute('aria-label', ayuda(G.fecha.textContent));
      }
      function ayuda(fecha) {
        return SK.t('{0}, {1} {2}. Tocar para suspender', hh + ':' + mm, DIAS_LARGOS[d.getDay()], fecha) +
          (SK.tablet && SK.tablet.hay() ? '; ' + SK.t('mantener presionado para abrir las apps de {0}', SK.equipo) : '');
      }
      SK.emit('minuto', d);
      clearTimeout(rt);
      rt = setTimeout(pintar, 60000 - d.getSeconds() * 1000 - d.getMilliseconds() + 50);
    }
    // Reloj grande de Inicio (frame 21): lo pide inicio.js al armar la pantalla.
    SK.relojGrande = function () {
      var b = SK.el('button', 'btn reloj-grande'), hora = b.appendChild(SK.el('span', 'rg-hora'));
      G = { el: b, h: hora.appendChild(SK.el('span', 'rg-h')) };
      hora.appendChild(SK.texto('span', 'rg-dos', ':'));
      G.m = hora.appendChild(SK.el('span'));
      G.dia = b.appendChild(SK.el('span', 'rg-dia'));
      G.fecha = b.appendChild(SK.el('span', 'rg-fecha'));
      toques(b);
      pintar();
      return b;
    };
    pintar();
    // Al volver de la pantalla apagada, la hora se corrige enseguida.
    document.addEventListener('visibilitychange', function () { if (!document.hidden) pintar(); });

    raiz.appendChild(nav);
    raiz.appendChild(reloj);
  };
})();
