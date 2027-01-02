// Arranque de Dockit: arma la estructura fija, abre Inicio, consulta la sesión de Spotify y registra el service worker.
(function () {
  'use strict';
  var SK = window.SK, raiz = SK.raiz();

  SK.barraLateral(raiz);
  SK.barraInferior(raiz);
  SK.barrasOcultas(raiz);
  SK.sinPc(raiz);

  // Las franjas de una tablet alargada (nucleo/formato.js) llevan el fondo de lo que se ve: base.css.
  function franjas() {
    var c = document.documentElement.classList, p = SK.pantallaActual();
    c.toggle('franja-letra', p === 'letra');
    c.toggle('franja-negra', p === 'suspension' || SK.estado.pleno === 'fotos');
  }
  SK.on('pantalla', franjas);
  SK.on('pleno', franjas);

  SK.ir('inicio');
  SK.pomodoro.retomar();
  if (SK.suspension.recordada()) SK.suspender();   // se recargó estando suspendida (p. ej. reinicio del servidor de noche)
  SK.rep.verSesion();
  setTimeout(function () { SK.preparar(['letra', 'spotify']); }, 3000);

  // Service worker (web/sw.js): los archivos salen de su caché. Cuando hay una versión nueva se activa sola y la
  // página recarga UNA vez, pero nunca con una ventana abierta, en Letra o en pleno enfoque del pomodoro: espera.
  function ocupada() { return SK.ventana.hay() || SK.avisosQuietos() || SK.estado.pleno === 'fotos' || /^(letra|control)$/.test(SK.pantallaActual()); }
  // Se eligió otro formato en la PC (nucleo/formato.js): todo se arma de nuevo, con la misma espera.
  var tFormato = 0;
  function otroFormato() {
    clearTimeout(tFormato);
    if (!SK.otroFormato()) return;   // se volvió atrás mientras esperaba
    if (ocupada()) tFormato = setTimeout(otroFormato, 1000); else location.reload();
  }
  SK.on('otro-formato', otroFormato);
  otroFormato();
  try {
    if (navigator.serviceWorker) {
      var habia = !!navigator.serviceWorker.controller, recargando = false;
      var recargar = function () {
        if (recargando) return;
        if (ocupada()) { setTimeout(recargar, 1000); return; }
        recargando = true; location.reload();
      };
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (!habia) { habia = true; return; }   // primera instalación: esta página ya vino del servidor
        recargar();
      });
      // Después de 'load', para que la primera instalación (baja todos los archivos) no compita con la apertura.
      // La tablet casi nunca recarga: se busca versión nueva cada 5 min con la página a la vista, al cambiar de pantalla
      // (como mucho una vez por minuto), al salir de la suspensión y al volver la PC: actualizar Dockit la corta un rato. Si no cambió nada, el servidor responde 304.
      // Una versión que quedó "esperando" se activa con un aviso: en la Tab 2 el skipWaiting de la instalación
      // a veces no alcanza (quedaba esperando para siempre con la versión vieja a la vista).
      var reg = null, ultima = 0;
      var saltar = function () { if (reg && reg.waiting) reg.waiting.postMessage('saltar'); };
      var buscar = function () {
        if (!reg || document.hidden) return;
        ultima = Date.now();
        saltar();
        reg.update().then(saltar, function () {});
      };
      var registrar = function () {
        navigator.serviceWorker.register('/sw.js').then(function (r) {
          reg = r;
          saltar();
          // ?debug=1: si una versión nueva no se pudo instalar, se ve en la caja de errores.
          r.addEventListener('updatefound', function () {
            var w = r.installing;
            if (w) w.addEventListener('statechange', function () { if (w.state === 'installed') saltar(); });
            if (w && window.skDebug) w.addEventListener('statechange', function () { if (w.state === 'redundant') window.skDebug('No se pudo instalar la versión nueva de la interfaz'); });
          });
        }, function (e) { if (window.skDebug) window.skDebug('No se pudo registrar el service worker: ' + (e && e.message || e)); });
      };
      SK.on('suspension', function (on) { if (!on) buscar(); });
      SK.on('pantalla', function () { if (Date.now() - ultima > 60000) { ultima = Date.now(); setTimeout(buscar, 3000); } });   // después de la animación
      setInterval(buscar, 300000);
      var corte = false;
      SK.on('red', function (si) { if (si && corte) buscar(); corte = !si; });
      // Recargar interfaz (components/equipo.js): pide la versión nueva primero. Si hay, el cambio de service worker recarga solo:
      // se lo espera hasta 30 s, porque a una tablet vieja le cuesta bajarla. Si no hay, se recarga a los 3 s.
      SK.actualizar = function () {
        if (!reg) return location.reload();
        var ya = function () { if (!recargando) { recargando = true; location.reload(); } };
        reg.update().then(saltar, function () {});
        setTimeout(function () { if (reg.installing || reg.waiting) setTimeout(ya, 27000); else ya(); }, 3000);
      };
      if (document.readyState === 'complete') registrar(); else window.addEventListener('load', registrar);
    }
  } catch (e) { /* sin soporte */ }

  // Borrar datos guardados (components/equipo.js): la interfaz y las copias de lo que está en la PC, para bajar todo de nuevo.
  // Queda lo que solo está en el dispositivo. Antes se confirma que la PC responda: sin ella no habría de dónde bajarlo.
  var PROPIO = { 'sk.mate': 1, 'sk.pomodoro': 1, 'sk.pleno': 1, 'sk.equipo': 1, 'sk.idioma': 1, 'sk.formato': 1 };
  SK.borrarGuardado = function (cb) {
    SK.lx('GET', '/api/meta', null, function (s) {
      if (s !== 200) return cb(false);
      cb(true);
      try {
        Object.keys(localStorage).forEach(function (k) { if (/^sk\./.test(k) && !PROPIO[k]) localStorage.removeItem(k); });
      } catch (e) { /* sin almacenamiento */ }
      var volver = function () { location.reload(); };
      function cadaUno(lista, fn, fin) { var i = 0; (function sig() { if (i >= lista.length) return fin(); fn(lista[i++]).then(sig, sig); })(); }
      if (!navigator.serviceWorker || !window.caches) return volver();
      navigator.serviceWorker.getRegistrations().then(function (regs) {
        cadaUno(regs, function (r) { return r.unregister(); }, function () {
          caches.keys().then(function (claves) { cadaUno(claves, function (k) { return caches.delete(k); }, volver); }, volver);
        });
      }, volver);
    });
  };

  // ?debug=1: FPS en la esquina inferior derecha, para medir en la tablet real. Sin el parámetro no corre nada.
  if (/(^|[?&])debug=1(&|$)/.test(location.search)) (function () {
    var caja = document.body.appendChild(SK.texto('div', 'fps', '-- FPS')), n = 0, t0 = 0;
    function cuadro(t) {
      n++;
      if (!t0) t0 = t;
      if (t - t0 >= 500) { caja.textContent = Math.round(n * 1000 / (t - t0)) + ' FPS'; n = 0; t0 = t; }
      requestAnimationFrame(cuadro);
    }
    requestAnimationFrame(cuadro);
  })();
})();
