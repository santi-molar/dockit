// Barra lateral (GUIA-ESTILO.md §3): Inicio, Mezclador y Ajustes, sin etiquetas.
// En el celular suma Spotify (la música es el uso principal). Acá se avisa cada cambio de minuto ('minuto'), con un setTimeout por
// minuto, y está lo que hace al tocarlo el reloj, que es un widget de Inicio (screens/inicio/reloj.js).
// Con Dockit como pantalla de inicio de Android, suma Apps.
(function () {
  'use strict';
  var SK = window.SK;
  var DIALOGOS = { mezclador: 1, ajustes: 1, apps: 1 };

  // Tocar el reloj suspende; mantenerlo presionado (600 ms), con Dockit como pantalla de inicio, abre las apps (components/tablet.js).
  SK.toquesReloj = function (reloj) {
    var t = 0, largo = false, x = 0;
    function soltar() { clearTimeout(t); t = 0; }
    reloj.addEventListener('pointerdown', function (e) {
      largo = false; x = e.clientX;
      if (e.button || !SK.tablet || !SK.tablet.hay()) return;
      soltar();
      t = setTimeout(function () { t = 0; largo = true; SK.tablet.apps(); }, 600);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (n) { reloj.addEventListener(n, soltar); });
    reloj.addEventListener('pointermove', function (e) { if (t && Math.abs(e.clientX - x) > 10) soltar(); });   // en el celular: está pasando de página
    reloj.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    reloj.addEventListener('click', function () { if (largo) { largo = false; return; } SK.suspender(); });
  };
  SK.ayudaReloj = function (x, fecha) {
    return SK.t('{0}, {1} {2}. Tocar para suspender', x.h + ':' + x.m, x.dia, fecha) +
      (SK.tablet && SK.tablet.hay() ? '; ' + SK.t('mantener presionado para abrir las apps de {0}', SK.equipo) : '');
  };

  SK.barraLateral = function (raiz) {
    var nav = SK.el('nav', 'lateral'), botones = {}, rt = 0;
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
    SK.on('barras', olvidar);   // ocultas en Inicio, los botones van en otro lado (components/barras.js)
    window.addEventListener('resize', olvidar);
    [['inicio', SK.t('Inicio'), function () {
      // En el celular, tocarlo estando en Inicio (y sin una ventana abierta) pasa a la otra página.
      if (SK.movil && SK.pantallaActual() === 'inicio' && !SK.ventana.abierta()) return SK.paginaInicio();
      SK.ir('inicio');
    }],
      ['spotify', 'Spotify', function () { SK.ir('spotify'); }],
      ['mezclador', SK.t('Mezclador'), function () { SK.abrirMezclador(); }],
      ['ajustes', SK.t('Ajustes'), function () { SK.abrirAjustes(); }],
      ['apps', SK.nombreApps, function () { SK.abrirApps(); }]
    ].forEach(function (b) {
      if (b[0] === 'spotify' && !SK.movil) return;
      var e = SK.el('button', 'btn b-' + b[0], SK.icono(b[0], 26));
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

    function mostrar() { botones.apps.classList.toggle('oculto', !SK.tablet.hay()); }
    SK.on('pantalla-inicio', mostrar);
    function pintar() {
      var d = new Date();
      SK.emit('minuto', d);
      clearTimeout(rt);
      rt = setTimeout(pintar, 60000 - d.getSeconds() * 1000 - d.getMilliseconds() + 50);
    }
    mostrar();
    pintar();
    // Al volver de la pantalla apagada, la hora se corrige enseguida.
    document.addEventListener('visibilitychange', function () { if (!document.hidden) pintar(); });

    raiz.appendChild(nav);
  };
})();
