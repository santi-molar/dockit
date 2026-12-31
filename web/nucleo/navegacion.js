// Navegación entre pantallas (GUIA-ESTILO.md §3 y §5).
// Cada pantalla se registra con SK.pantalla(nombre, { crear(el), mostrar(), ocultar(), completa, lateral }) y se crea
// la primera vez que se abre. completa = sin barra lateral ni barra inferior (Letra y Suspensión).
// lateral = botón de la barra lateral que queda marcado (con lateral '' ninguno: Spotify, Letra y Suspensión).
// El mezclador y Ajustes no son pantallas: son diálogos, y mientras están abiertos la barra lateral marca su botón.
(function () {
  'use strict';
  var SK = window.SK;
  var P = {}, N = { actual: null, anterior: null, marca: null };

  SK.pantalla = function (nombre, def) { P[nombre] = def; };

  function marcar(k) {
    N.marca = k;
    SK.emit('lateral', k);
  }

  // Arma la pantalla sin mostrarla (la primera vez que se abre, o antes, con preparar).
  function armar(nombre) {
    var def = P[nombre];
    def.el = SK.el('section', 'pantalla oculto' + (def.completa ? ' completa' : '') + (def.clase ? ' ' + def.clase : ''));
    def.el.setAttribute('aria-label', def.titulo || nombre);
    def.el.setAttribute('aria-hidden', 'true');
    SK.raiz().insertBefore(def.el, SK.raiz().firstChild);
    if (def.crear) def.crear(def.el);
  }

  // Lo que puede esperar a que termine la animación de entrada (consultas, sobre todo): si corre durante la animación,
  // la tablet pierde cuadros.
  SK.ENTRADA = 350;

  SK.ir = function (nombre) {
    var def = P[nombre], viejo = N.actual && P[N.actual];
    if (!def) return;
    SK.ventana.cerrarYa();
    if (nombre === N.actual) { if (SK.estado.pleno) SK.ventana.cerrar(); return; }   // el botón de inicio de Android, con el pomodoro o una foto tapando Inicio
    if (viejo) {
      viejo.el.classList.add('oculto');
      viejo.el.setAttribute('aria-hidden', 'true');
      if (viejo.ocultar) viejo.ocultar();
    }
    if (!def.el) armar(nombre);
    def.el.classList.remove('oculto');
    def.el.removeAttribute('aria-hidden');
    SK.raiz().classList.toggle('sin-barras', !!def.completa);
    // "Volver" no regresa a Suspensión ni a Letra (se sale de ellas, no se vuelve).
    if (N.actual && !P[N.actual].completa) N.anterior = N.actual;
    N.actual = nombre;
    marcar(def.lateral || nombre);
    if (def.mostrar) def.mostrar();
    if (viejo && nombre !== 'suspension') entrar(def.el);
    SK.emit('pantalla', nombre);
  };
  // Animación de entrada (estructura.css, .entra): se reinicia en cada cambio y se quita al terminar.
  function entrar(el) { SK.animar(el, 'entra', SK.MS.lento); }
  // Deja armadas las pantallas de uso común, de a una y sin que se esté tocando nada: así la primera vez abren tan
  // rápido como las siguientes. Solo en la tablet.
  SK.preparar = function (l) {
    var toque = 0;
    function tocar() { toque = Date.now(); }
    if (SK.movil) return;
    document.addEventListener('touchstart', tocar, { passive: true, capture: true });
    (function sig() {
      if (!l.length) { document.removeEventListener('touchstart', tocar, { capture: true }); return; }
      if (!document.hidden && Date.now() - toque > 2000) {
        var n = l.shift(), def = P[n];
        if (def && !def.el) armar(n);
      }
      setTimeout(sig, 1000);
    })();
  };
  SK.volver = function () { SK.ir(N.anterior || 'inicio'); };
  SK.pantallaActual = function () { return N.actual; };

  // Mezclador y Ajustes: diálogos sobre la pantalla actual. Al cerrarse vuelve la marca de la pantalla.
  function alternar(nombre, abrir) {
    var def = P[N.actual];
    if (N.marca === nombre) { SK.ventana.cerrar(); return; }   // segundo toque: lo cierra
    abrir(function () { marcar(def && def.lateral || N.actual); });
    marcar(nombre);
  }
  SK.abrirMezclador = function () { alternar('mezclador', SK.mezclador.abrir); };
  SK.abrirApps = function () { alternar('apps', SK.tablet.apps); };   // el botón de la barra lateral
  SK.abrirAjustes = function () { alternar('ajustes', SK.abrirEquipo); };
})();
