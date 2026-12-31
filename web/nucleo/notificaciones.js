// Avisos de notificaciones de la PC (frame 04, GUIA-ESTILO.md §4): las notificaciones de Windows de cualquier app
// (servidor: modules/medios, /api/notificaciones). La lógica viene de los avisos de WhatsApp de la versión personal:
// - pregunta solo con la página visible y fuera de la suspensión, y la PC contesta cuando llega una (o a los 12 s); la primera consulta (o al volver a
//   activarlos) solo toma el punto de partida, así no aparece lo viejo; al despertar se ignoran las de hace más de 2 min;
// - se elige en la PC (nucleo/preferencias.js): 'txt' Con texto | 'from' Solo remitente | 'off' Apagados;
// - si llegan varias, queda la última; con el pomodoro en pantalla completa, solo se cuentan;
// - sin el ayudante, apagadas en la PC o sin permiso por WiFi, sigue en silencio, sin errores en la interfaz.
(function () {
  'use strict';
  var SK = window.SK, E = SK.estado;
  var CADA = 500, CALMA = 15000, RECIENTE = 120000;
  var N = { desde: null, t: 0, ocupado: 0, turno: 0, av: null };

  function modo() { return SK.pref.avisos(); }
  function activo() { return !document.hidden && !E.suspendido && modo() !== 'off'; }

  function mostrar(lista) {
    var it = lista[lista.length - 1], n = lista.length, turno = ++N.turno, img, t;
    var o = { app: it.app, nombre: it.titulo || it.app || SK.t('Notificación'), color: it.color, silueta: it.silueta };
    o.texto = modo() === 'from' || !it.texto ? (it.titulo ? SK.t('Nueva notificación') : '') : it.texto;
    if (!it.logo) return poner();
    // Sale con el dibujo ya cargado: el ícono, su color y el texto cambian juntos. Si no carga, la inicial.
    img = new Image(); img.alt = '';
    img.onload = function () { o.img = img; poner(); };
    img.onerror = poner;
    t = setTimeout(poner, 1000);
    img.src = '/api/notificaciones/logo?a=' + it.logo;
    function poner() {
      clearTimeout(t);
      if (turno !== N.turno) return;   // ya salió, o llegó otra después
      N.turno++;
      if (!activo()) return;
      if (SK.avisosQuietos()) return SK.pleno.contar(n);   // la pantalla completa se abrió mientras cargaba
      if (N.av) return N.av.actualizar(o);
      o.alCerrar = function () { N.av = null; };
      N.av = SK.aviso(o);
    }
  }

  // Si el servidor dijo que no hay (apagadas, sin acceso, sin permiso), se vuelve a mirar cada 15 s.
  function siguiente(espera) { clearTimeout(N.t); N.t = 0; if (activo()) N.t = setTimeout(consultar, espera); }
  function consultar() {
    clearTimeout(N.t); N.t = 0;
    if (!activo() || N.ocupado) return;
    N.ocupado = 1;
    SK.lx('GET', '/api/notificaciones' + (N.desde == null ? '' : '?espera=1&desde=' + N.desde), null, function (s, d) {
      var a = [], ahora;
      N.ocupado = 0;
      if (s !== 200 || !d || !d.supported) { N.desde = null; return siguiente(CALMA); }
      if (N.desde != null && d.items && d.items.length && modo() !== 'off') {
        ahora = d.ahora || Date.now();   // el reloj de la PC: el de la tablet puede estar corrido
        d.items.forEach(function (x) { if (!x.t || ahora - x.t <= RECIENTE) a.push(x); });
        if (a.length && activo()) { if (SK.avisosQuietos()) SK.pleno.contar(a.length); else mostrar(a); }   // la respuesta pudo llegar ya en suspensión
      }
      // Lo que llegó ya en suspensión no se da por visto: se vuelve a pedir al despertar (y ahí valen los 2 min).
      if (typeof d.ultimo === 'number' && (activo() || N.desde == null)) N.desde = d.ultimo;
      siguiente(CADA);
    });
  }
  // Apagados: deja de consultar y olvida el punto de partida (al volver a activarlos no aparece lo viejo).
  SK.on('preferencias', function (k) {
    if (k !== 'avisos') return;
    if (modo() === 'off') { clearTimeout(N.t); N.t = 0; N.desde = null; if (N.av) N.av.cerrar(); return; }
    consultar();
  });
  SK.on('suspension', function () { if (activo()) consultar(); else { clearTimeout(N.t); N.t = 0; } });
  document.addEventListener('visibilitychange', function () { if (activo()) consultar(); else { clearTimeout(N.t); N.t = 0; } });
  setTimeout(consultar, 1500);
})();
