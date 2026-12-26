// Ventana del engranaje: lo que solo se puede hacer desde el dispositivo (pantalla de inicio de Android, vincular por
// WiFi, recargar la interfaz, abrir sus apps, suspenderlo) y la versión. Todo lo demás se configura en la app de la PC (/pc).
// Sin el widget de la PC en Inicio, suma Modo juego y apagar (GUIA-ESTILO.md §13).
(function () {
  'use strict';
  var SK = window.SK, V = null;   // V: { cuerpo, dlg } con la ventana abierta

  SK.abrirEquipo = function (alCerrar) {
    V = { cuerpo: SK.el('div') };
    armar();
    V.dlg = SK.dialogo({ titulo: SK.t('Ajustes'), ancho: 600, cuerpo: V.cuerpo, alCerrar: function () { V = null; if (alCerrar) alCerrar(); } });
  };
  function rearmar() { if (V) { armar(); V.dlg.centrar(); } }
  SK.on('pantalla-inicio', rearmar);   // Android avisa cómo quedó
  SK.on('preferencias', function (k) { if (k === 'widgets') rearmar(); });   // el widget de la PC se puso o se sacó

  function armar() {
    var c = V.cuerpo, conPc, version = SK.fila({ titulo: SK.t('Versión'), valor: '…' });
    c.textContent = '';
    c.appendChild(acciones());
    conPc = SK.movil ? !SK.lugares.fijo('resumen') : !SK.lugares.hay('pc');
    c.classList.toggle('equipo-largo', conPc);   // con las filas de la PC, todo más bajo: si no, tapa la barra de música
    if (conPc) c.appendChild(grupoPc());
    c.appendChild(SK.grupo([
      SK.fila({ titulo: SK.t('Suspender ahora'), valor: SK.t('Muestra la hora en grande. Se sale con un toque'), accion: function () { SK.suspender(); } })
    ].concat(android(), [
      SK.fila({ titulo: SK.t('Recargar interfaz'), valor: SK.t('Si algo se ve mal o dejó de responder'), accion: function () {
        SK.ventana.cerrar();
        SK.toast(SK.t('Buscando la versión nueva…'));
        if (SK.actualizar) SK.actualizar(); else location.reload();
      } }),
      version
    ])));
    c.appendChild(SK.texto('p', 'equipo-nota', SK.t('Las conexiones, los colores, los widgets y todo lo demás se configuran en Dockit, en la PC.')));
    SK.despues(function () { verVersion(version); });
  }
  // La del servidor y, al lado, la de la interfaz que tiene guardada el dispositivo (la caché del service worker).
  function verVersion(fila) {
    SK.lx('GET', '/api/meta', null, function (s, d) {
      var v = s === 200 && d && d.version ? d.version : SK.t('Sin conexión con la PC');
      fila.valor(v);
      if (window.caches && caches.keys) caches.keys().then(function (k) {
        k = k.filter(function (x) { return /^sk-/.test(x); });
        if (k.length) fila.valor(v + ' · ' + SK.t('interfaz {0}', k[0].slice(3, 10)));
      }, function () {});
    });
  }
  // Los botones de arriba. Las apps, solo en la app de Android.
  function acciones() {
    var g = SK.el('div', 'equipo-acciones');
    function boton(icono, texto, fn) {
      var b = g.appendChild(SK.el('button', 'btn equipo-accion', SK.icono(icono, 28)));
      b.appendChild(SK.texto('span', '', texto));
      b.addEventListener('click', fn);
    }
    boton('mouse', SK.t('Control remoto'), function () { SK.ir('control'); });
    if (SK.tablet.hay()) boton('apps', SK.nombreApps, function () { SK.tablet.apps(); });
    return g;
  }
  // Solo en la app: pantalla de inicio de Android y vincular por WiFi.
  function android() {
    var app = window.DockitAndroid, sw;
    if (!app || !app.usarInicio) return [];
    // Android pregunta y avisa cómo quedó; si se cancela, se vuelve a mostrar lo que hay.
    sw = SK.interruptor({ etiqueta: SK.t('Pantalla de inicio'), activo: app.esInicio(), alCambiar: function (v) { app.usarInicio(v); setTimeout(function () { sw.poner(app.esInicio()); }, 1500); } });
    return [
      SK.fila({ titulo: SK.t('Pantalla de inicio'), valor: SK.t('Dockit se abre al prenderlo y con el botón Inicio'), control: sw.el }),
      SK.fila({ titulo: SK.t('Conexión con la PC'), valor: SK.wifi ? SK.t('Por WiFi · tocá para vincular con otra PC') : app.vinculado() ? SK.t('Por cable USB · sin el cable, por WiFi') : SK.t('Por cable USB · tocá para vincular por WiFi'),
        flecha: true, accion: function () { app.vincular(); } })
    ];
  }
  function grupoPc() {
    var fr = document.createDocumentFragment(), g, sw, f;
    function ver() { var n = SK.pc.juego(); sw.poner(n.on); sw.el.disabled = !n.puede; f.valor(n.texto); }
    sw = SK.interruptor({ etiqueta: SK.t('Modo juego'), activo: false, alCambiar: function (on) { sw.el.disabled = true; SK.pc.cambiarJuego(on, ver); } });
    f = SK.fila({ titulo: SK.t('Modo juego'), valor: '', control: sw.el });
    ver();
    SK.pc.leer(ver);   // fuera de Inicio no se consulta: la última lectura puede ser vieja
    g = SK.grupo([f, SK.fila({ titulo: SK.t('Apagar la PC'), valor: SK.t('También se puede reiniciar'), flecha: true, accion: SK.pc.apagar })]);
    g.lastChild.classList.add('equipo-pc');
    fr.appendChild(g);
    return fr;
  }
})();
