// Dispositivos por cable USB, en la página de la PC (/pc): cuáles ve adb y qué le falta a cada uno (server/modules/sistema/adb.js).
(function () {
  'use strict';
  var SK = window.SK, $ = SK.$, firma = '';

  // [texto, clase] según lo que dice adb. Con un solo dispositivo se sabe además si tiene Dockit abierto.
  function estado(d, abierta) {
    if (d.estado === 'unauthorized' || d.estado === 'authorizing') return [SK.t('Falta un paso: aceptá la depuración USB en la pantalla del dispositivo'), 'aviso-t'];
    if (d.estado !== 'device') return [SK.t('No responde: desenchufá el cable y volvé a enchufarlo'), 'mal-t'];
    if (d.fallo) return [SK.t('No se pudo preparar la conexión: desenchufá el cable y volvé a enchufarlo'), 'mal-t'];
    if (!d.tunel) return [SK.t('Conectando…'), ''];
    if (d.app === 'falta' && !abierta) return [SK.t('Conectado · falta instalar la app'), 'aviso-t'];
    return [abierta ? SK.t('Conectado · Dockit abierto') : SK.t('Conectado · abrí Dockit en el dispositivo'), 'bien'];
  }
  // Instalar o actualizar la app por el cable. Mientras instala, el botón queda con el foco pero no hace nada.
  function botonApp(r, x) {
    var b = r.appendChild(SK.texto('button', 'boton principal', x.app === 'falta' ? SK.t('Instalar la app') : SK.t('Actualizar la app')));
    b.type = 'button';
    b.setAttribute('data-clave', x.id);
    b.setAttribute('aria-disabled', x.instalando ? 'true' : 'false');
    b.addEventListener('click', function () {
      if (x.instalando) return;
      SK.lx('POST', '/api/dispositivos/instalar', { id: x.id }, function (s, d) {
        if (s === 200) pintar(s, d); else SK.pc.avisar(d && d.reason ? d.reason : SK.t('No se pudo instalar la app'));
      });
    });
  }
  function pintar(s, d) {
    var p = $('usb'), f = JSON.stringify([s, d]), pasos, foco;
    if (f === firma || s === 0) return;   // sin servidor avisa pc-nav.js
    firma = f;
    foco = document.activeElement && p.contains(document.activeElement) ? document.activeElement.getAttribute('data-clave') : null;
    p.textContent = '';
    p.appendChild(SK.texto('h3', '', SK.t('Por cable USB')));
    if (s !== 200 || !d) { p.appendChild(SK.texto('p', 'nota mal', SK.t('No se pudieron leer los dispositivos'))); return; }
    d.usb.forEach(function (x) {
      var r = p.appendChild(SK.el('div', 'wifi-fila')), t, e = estado(x, d.abierta && d.usb.length === 1);
      r.insertAdjacentHTML('beforeend', SK.icono('tablet', 24));
      t = r.appendChild(SK.el('div', 'wifi-nombre'));
      t.appendChild(SK.texto('b', '', x.nombre || SK.t('Dispositivo nuevo')));
      t.appendChild(SK.texto('span', x.error ? 'mal-t' : e[1], x.instalando ? SK.t('Instalando la app…') : x.error || e[0]));
      if (x.estado === 'device' && (x.app === 'falta' || x.app === 'vieja')) botonApp(r, x);
    });
    if (foco && (foco = p.querySelector('[data-clave="' + foco + '"]'))) foco.focus();
    if (d.usb.length) return;
    if (!d.adb) { p.appendChild(SK.texto('p', 'nota', SK.t('Para usar un dispositivo por cable hace falta adb, la herramienta de Android, y Dockit no la encontró en esta PC. Por WiFi no se necesita.'))); return; }
    p.appendChild(SK.texto('p', 'nota', SK.t('No hay ninguno conectado. Para usar uno:')));
    pasos = p.appendChild(SK.el('ol', 'cfg-pasos'));
    [SK.t('En el dispositivo, activá las opciones de desarrollador (tocá 7 veces «Número de compilación») y, ahí, la depuración USB.'),
      SK.t('Enchufalo a la PC y aceptá el permiso que aparece en su pantalla.'),
      d.app ? SK.t('Tocá «Instalar la app» acá, o abrí {0} en el navegador del dispositivo.', location.origin) : SK.t('Abrí {0} en el navegador del dispositivo.', location.origin)].forEach(function (x) { pasos.appendChild(SK.texto('li', '', x)); });
  }
  function leer() { if (!document.hidden && document.body.getAttribute('data-seccion') === 'dispositivos') SK.lx('GET', '/api/dispositivos', null, pintar); }
  leer();
  setInterval(leer, 3000);
  document.addEventListener('visibilitychange', leer);
  window.addEventListener('hashchange', leer);
})();
