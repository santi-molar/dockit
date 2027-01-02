// Comunicación con el servidor local y eventos.
// con los nombres de Dockit: cabecera X-Dockit y error {"dockit":"not_connected"}.
(function () {
  'use strict';
  var SK = window.SK;
  var EV = {};

  // Eventos internos: SK.on('reproductor', fn), SK.emit('reproductor', datos).
  SK.on = function (n, f) { (EV[n] || (EV[n] = [])).push(f); };
  SK.emit = function (n, a, b) {
    var l = EV[n] || [], i;
    for (i = 0; i < l.length; i++) {
      try { l[i](a, b); } catch (e) { if (window.console) console.error('Dockit[' + n + ']', e); }
    }
  };

  // Estado compartido: bloqueo por 429 de Spotify y sesión.
  SK.estado = { bloqueoHasta: 0, spotify: null };

  // Celular conectado por WiFi con la APK (launcher/). Algunas cosas solo se pueden con el cable o desde la PC: la
  // interfaz no las ofrece y el servidor las rechaza con un motivo (server/modules/wifi/permisos.js).
  try { SK.wifi = !!window.DockitAndroid && window.DockitAndroid.conexion() === 'wifi'; } catch (e) { SK.wifi = false; }
  var negado = '';

  // SK.lx(método, url, cuerpo, cb(status, datos)). status 0 = sin conexión con la PC.
  SK.lx = function (m, u, cuerpo, cb) {
    var x = new XMLHttpRequest();
    x.open(m, u);
    x.setRequestHeader('X-Dockit', '1');
    if (cuerpo) x.setRequestHeader('Content-Type', 'application/json');
    if (SK.pomodoro && /^(foco|corto)$/.test(SK.pomodoro.estado())) x.setRequestHeader('X-Pomodoro', '1');   // andando: la PC no actualiza la app
    x.timeout = 15000;
    x.onload = function () {
      var d = null;
      try { d = x.responseText ? JSON.parse(x.responseText) : null; } catch (e) { /* sin JSON */ }
      if (x.status === 429) SK.estado.bloqueoHasta = Date.now() + ((parseInt(x.getResponseHeader('Retry-After'), 10) || 5) * 1000);
      if (x.status === 401 && d && d.dockit === 'not_connected') SK.emit('sesion', false);
      negado = x.status === 403 && d && d.error === 'wifi' ? d.reason : '';
      SK.emit('red', true);
      SK.idiomaPC(x.getResponseHeader('X-Idioma'));   // se cambió en la PC
      if (SK.interfazPC) SK.interfazPC(x.getResponseHeader('X-Interfaz'));   // la página de la PC no lo carga
      if (SK.formatoPC) SK.formatoPC(x.getResponseHeader('X-Formato'));
      if (SK.notasPC) SK.notasPC(x.getResponseHeader('X-Notas'));
      if (SK.claudePC) SK.claudePC(x.getResponseHeader('X-Claude'));
      if (cb) cb(x.status, d);
    };
    x.onerror = x.ontimeout = function () { SK.emit('red', false); if (cb) cb(0, null); };
    x.send(cuerpo ? JSON.stringify(cuerpo) : null);
    return x;   // para poder cortarlo
  };

  // Pedido a la API de Spotify a través del proxy de la PC (/api/s/…).
  var API = 'https://api.spotify.com/v1';
  SK.req = function (m, u, cuerpo, cb) { SK.lx(m, '/api/s' + (u.indexOf(API) === 0 ? u.slice(API.length) : u), cuerpo, cb); };

  // Mensaje para un error de Spotify.
  SK.msg = function (s) {
    return s === 401 ? SK.t('Sesión vencida') :
      s === 403 ? negado || SK.t('Spotify rechazó la acción: puede faltar un permiso (reconectá desde la PC) o la cuenta no es Premium') :
      s === 404 ? SK.t('No hay equipo activo: abrí Spotify en la PC') :
      s === 429 ? SK.t('Demasiadas solicitudes, esperá unos segundos') :
      s === 0 ? SK.t('Sin conexión con la PC por {0}', SK.wifi ? 'WiFi' : 'USB') :
      s === 502 ? SK.t('La PC no pudo conectar con Spotify') : 'Error ' + s;
  };

  // m:ss
  SK.mt = function (ms) { var s = Math.floor((ms || 0) / 1000), m = Math.floor(s / 60); s %= 60; return m + ':' + (s < 10 ? '0' : '') + s; };
})();
