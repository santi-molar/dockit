// Suspensión (frame 20): fondo negro, hora gigante, fecha, clima y canción actual. Sin animaciones.
// Entra tocando el reloj o a los 30 min sin tocar la pantalla (cada toque reinicia la cuenta); sale tocando la
// pantalla, y ese toque no llega a lo que queda debajo. Mientras dura, solo se consulta Spotify de vez en cuando
// (reproductor.js). Vuelve a la pantalla en la que estaba, Letra incluida, y si se recarga la página estando
// suspendida, sigue suspendida.
(function () {
  'use strict';
  var SK = window.SK, E = SK.estado, R = SK.rep;
  var INACTIVO = 30 * 60 * 1000;
  var DIAS = SK.t('Domingo Lunes Martes Miércoles Jueves Viernes Sábado').split(' ');
  var MESES = SK.t('enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre').split(' ');
  var CLIMA_VIEJO = 2 * 3600 * 1000;
  var el = {}, S = { t: 0, toque: 0, previa: '' };

  function crear(raiz) {
    var c = raiz.appendChild(SK.el('div', 'sus'));
    c.setAttribute('role', 'button');
    c.tabIndex = 0;
    c.setAttribute('aria-label', SK.t('Pantalla en suspensión. Tocar para volver'));
    el.fecha = c.appendChild(SK.el('div', 'sus-fecha'));
    el.hora = c.appendChild(SK.el('div', 'sus-hora'));
    el.hora.setAttribute('role', 'img');
    el.h = el.hora.appendChild(SK.el('span', 'sus-h'));
    el.hora.appendChild(SK.texto('span', 'sus-dos', ':'));
    el.m = el.hora.appendChild(SK.el('span', 'sus-m'));
    el.clima = c.appendChild(SK.el('div', 'sus-clima'));
    el.cancion = c.appendChild(SK.el('div', 'sus-cancion'));
    // Tocar sale. En pantallas táctiles se frena el clic que vendría después, para que no toque lo de abajo.
    c.addEventListener('touchstart', function (e) { e.preventDefault(); }, { passive: false });
    c.addEventListener('touchend', function (e) { e.preventDefault(); S.toque = Date.now(); salir(); });
    c.addEventListener('click', function () { if (Date.now() - S.toque > 800) salir(); });
    c.addEventListener('keydown', salir);
  }
  function salir() { if (SK.pantallaActual() === 'suspension') SK.ir(S.previa || 'inicio'); }
  // Entrada única (reloj de la barra lateral e inactividad): recuerda de qué pantalla venía.
  SK.suspender = function () {
    var p = SK.pantallaActual();
    if (p === 'suspension') return;
    S.previa = p;
    SK.ir('suspension');
  };

  function pintarHora(d) {
    var hh = String(d.getHours()), mm = ('0' + d.getMinutes()).slice(-2);
    el.h.textContent = hh; el.m.textContent = mm;
    el.hora.setAttribute('aria-label', hh + ':' + mm);
    el.fecha.textContent = SK.t('{0}, {1} de {2}', DIAS[d.getDay()], d.getDate(), MESES[d.getMonth()]);
  }
  function cancion() {
    var it = R.d && R.d.item, ar = it ? SK.artistas(it) || it.app || '' : '';   // en modo básico puede no haber artista
    el.cancion.innerHTML = it ? SK.icono('corchea', 18) + '<span class="sus-tema">' + SK.esc(it.name) + '</span>' + (ar ? '<span class="recorte">· ' + SK.esc(ar) + '</span>' : '') : '';
    el.cancion.classList.toggle('oculto', !it);
  }
  SK.on('cancion', function () { if (E.suspendido) cancion(); });
  function pintar() {
    var c = null;
    pintarHora(new Date());
    cancion();
    try { c = JSON.parse(localStorage.getItem('sk.clima')); } catch (e) { c = null; }
    if (c && !(c.at && Date.now() - c.at < CLIMA_VIEJO)) c = null;   // un clima de hace horas no se muestra
    el.clima.innerHTML = c && c.ok ? SK.iconoClima(c.cond, 26) + SK.esc(Math.round(c.temp) + '° · ' + (c.desc || '')) : '';
  }
  SK.on('minuto', function (d) { if (E.suspendido) pintarHora(d); });

  SK.pantalla('suspension', {
    titulo: SK.t('Suspensión'), completa: true, lateral: '', clase: 'suspension', crear: crear,
    mostrar: function () { E.suspendido = true; recordar(true); pintar(); SK.emit('suspension', true); },
    ocultar: function () { E.suspendido = false; recordar(false); SK.emit('suspension', false); reiniciar(); }
  });

  function recordar(on) { try { if (on) localStorage.setItem('sk.suspendido', '1'); else localStorage.removeItem('sk.suspendido'); } catch (e) { /* sin almacenamiento */ } }
  SK.suspension = { salir: salir, recordada: function () { try { return localStorage.getItem('sk.suspendido') === '1'; } catch (e) { return false; } } };

  // 30 min sin tocar la pantalla: Suspensión. Con la página oculta se vuelve a probar al minuto (no otros 30).
  function reiniciar(espera) {
    clearTimeout(S.t);
    S.t = setTimeout(function () {
      if (E.suspendido) return;
      if (document.hidden) return reiniciar(60000);
      SK.suspender();
    }, typeof espera === 'number' ? espera : INACTIVO);
  }
  ['touchstart', 'mousedown', 'keydown'].forEach(function (n) { document.addEventListener(n, function () { reiniciar(); }, { passive: true }); });
  reiniciar();
})();
