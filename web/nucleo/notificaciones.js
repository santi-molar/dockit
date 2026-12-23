// Avisos de notificaciones de la PC (frame 04, GUIA-ESTILO.md §4): las notificaciones de Windows de cualquier app
// (servidor: modules/medios, /api/notificaciones). La lógica viene de los avisos de WhatsApp de la versión personal:
// - consulta cada 1,5 s solo con la página visible y fuera de la suspensión; la primera consulta (o al volver a
//   activarlos) solo toma el punto de partida, así no aparece lo viejo; al despertar se ignoran las de hace más de 2 min;
// - se elige en la PC (nucleo/preferencias.js): 'txt' Con texto | 'from' Solo remitente | 'off' Apagados;
// - varias seguidas de la misma app y el mismo remitente se agrupan en un aviso ("3 notificaciones") con la última;
// - sin el ayudante, apagadas en la PC o sin permiso por WiFi, sigue en silencio, sin errores en la interfaz.
(function () {
  'use strict';
  var SK = window.SK, E = SK.estado;
  var CADA = 1500, CALMA = 15000, RECIENTE = 120000;
  var N = { desde: null, t: 0, ocupado: 0, n: 0, av: null, clave: '' };

  function modo() { return SK.pref.avisos(); }
  function activo() { return !document.hidden && !E.suspendido && modo() !== 'off'; }

  function mostrar(lista) {
    var it = lista[lista.length - 1], k = it.app + '\u0000' + it.titulo, o;
    lista = lista.filter(function (x) { return x.app + '\u0000' + x.titulo === k; });
    N.n = (N.av && N.clave === k ? N.n : 0) + lista.length;
    o = { app: it.app || 'Windows', cuando: SK.t('ahora'), extra: N.n > 1 ? SK.t('{0} notificaciones', N.n) : '', cuantos: N.n, titulo: it.titulo || it.app || SK.t('Notificación'), remitente: '' };
    o.texto = modo() === 'from' || !it.texto ? (it.titulo ? SK.t('Nueva notificación de {0}', it.app || SK.t('una app')) : '') : it.texto;
    o.color = it.color;
    if (N.av && N.clave === k) return N.av.actualizar(o);
    if (N.av) N.av.cerrar(true);
    N.clave = k;
    o.logo = it.logo ? '/api/notificaciones/logo?a=' + it.logo : '';
    o.acciones = [{ texto: SK.t('Descartar'), tipo: 'texto' }];
    o.alCerrar = function () { N.av = null; N.n = 0; N.clave = ''; };
    N.av = SK.aviso(o);
  }

  // Si el servidor dijo que no hay (apagadas, sin acceso, sin permiso), se vuelve a mirar cada 15 s, no cada 1,5.
  function siguiente(espera) { clearTimeout(N.t); N.t = 0; if (activo()) N.t = setTimeout(consultar, espera); }
  function consultar() {
    clearTimeout(N.t); N.t = 0;
    if (!activo() || N.ocupado) return;
    N.ocupado = 1;
    SK.lx('GET', '/api/notificaciones' + (N.desde == null ? '' : '?desde=' + N.desde), null, function (s, d) {
      var a = [], ahora;
      N.ocupado = 0;
      if (s !== 200 || !d || !d.supported) { N.desde = null; return siguiente(CALMA); }
      if (N.desde != null && d.items && d.items.length && modo() !== 'off') {
        ahora = d.ahora || Date.now();   // el reloj de la PC: el de la tablet puede estar corrido
        d.items.forEach(function (x) { if (!x.t || ahora - x.t <= RECIENTE) a.push(x); });
        if (a.length && activo()) mostrar(a);   // la respuesta pudo llegar ya en suspensión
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
