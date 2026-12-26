// Arranque de Dockit: arma la estructura fija, abre Inicio, consulta la sesión de Spotify y registra el service worker.
(function () {
  'use strict';
  var SK = window.SK, raiz = SK.raiz();

  SK.barraLateral(raiz);
  SK.barraInferior(raiz);
  SK.barrasOcultas(raiz);
  SK.sinPc(raiz);

  SK.ir('inicio');
  if (SK.suspension.recordada()) SK.suspender();   // se recargó estando suspendida (p. ej. reinicio del servidor de noche)
  SK.rep.verSesion();
  setTimeout(function () { SK.preparar(['letra', 'spotify']); }, 3000);

  // Service worker (web/sw.js): los archivos salen de su caché. Cuando hay una versión nueva se activa sola y la
  // página recarga UNA vez, pero nunca con una ventana abierta o en Letra: espera.
  function ocupada() { return SK.ventana.abierta() || /^(letra|control)$/.test(SK.pantallaActual()); }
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
      // (como mucho una vez por minuto) y al salir de la suspensión. Si no cambió nada, el servidor responde 304.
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
      // Recargar interfaz (components/equipo.js): pide la versión nueva primero. Si hay, el cambio de service worker recarga solo;
      // si no llega en 3 s, se recarga igual.
      SK.actualizar = function () {
        if (!reg) return location.reload();
        reg.update().then(function () {}, function () {});
        setTimeout(function () { if (!recargando) { recargando = true; location.reload(); } }, 3000);
      };
      if (document.readyState === 'complete') registrar(); else window.addEventListener('load', registrar);
    }
  } catch (e) { /* sin soporte */ }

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
