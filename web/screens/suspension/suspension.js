// Suspensión (frame 20): fondo negro, hora gigante, fecha, clima y canción actual. Sin animaciones, salvo
// el mate, si está en Inicio: duerme abajo a la derecha (screens/inicio/mate.js).
// Entra tocando el reloj o después de un rato sin tocar la pantalla (cada toque reinicia la cuenta), que se elige en la PC; sale tocando la
// pantalla, y ese toque no llega a lo que queda debajo. Mientras dura, solo se consulta Spotify de vez en cuando
// (reproductor.js). Vuelve a la pantalla en la que estaba, Letra incluida, y si se recarga la página estando
// suspendida, sigue suspendida.
(function () {
  'use strict';
  var SK = window.SK, E = SK.estado, R = SK.rep;
  var el = {}, S = { t: 0, toque: 0, previa: '' };

  function crear(raiz) {
    var c = el.raiz = raiz.appendChild(SK.el('div', 'sus'));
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
    el.dib = c.appendChild(SK.el('div', 'sus-svg'));   // el reloj, si no es el Clásico (nucleo/reloj.js)
    el.dib.setAttribute('role', 'img');
    el.cancion = c.appendChild(SK.el('div', 'sus-cancion'));
    el.mate = c.appendChild(SK.el('div', 'sus-mate'));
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
    var R = SK.relojes, c = R.clima(), x = R.datos(d, c), k = SK.pref.relojSus(), propio = k !== 'clasico';
    el.raiz.classList.toggle('con-estilo', propio);
    el.dib.innerHTML = propio ? R.S(k, x, SK.movil) : '';
    if (propio) { R.ajustar(el.dib); el.dib.setAttribute('aria-label', x.h + ':' + x.m + ', ' + x.larga); return; }
    el.h.textContent = x.h; el.m.textContent = x.m;
    el.hora.setAttribute('aria-label', x.h + ':' + x.m);
    el.fecha.textContent = x.larga;
    el.clima.innerHTML = c ? SK.iconoClima(c.cond, 26) + SK.esc(Math.round(c.temp) + '° · ' + (c.desc || '')) : '';
  }
  function cancion() {
    var it = R.d && R.d.item, ar = it ? SK.artistas(it) || it.app || '' : '';   // en modo básico puede no haber artista
    el.cancion.innerHTML = it ? SK.icono('corchea', 18) + '<span class="sus-tema">' + SK.esc(it.name) + '</span>' + (ar ? '<span class="recorte">· ' + SK.esc(ar) + '</span>' : '') : '';
    el.cancion.classList.toggle('oculto', !it);
  }
  SK.on('cancion', function () { if (E.suspendido) cancion(); });
  function pintar() {
    pintarHora(new Date());
    cancion();
  }
  SK.on('minuto', function (d) { if (E.suspendido) pintarHora(d); });
  SK.on('preferencias', function (k) { if (k === 'reloj' && E.suspendido) pintarHora(new Date()); });

  SK.pantalla('suspension', {
    titulo: SK.t('Suspensión'), completa: true, lateral: '', clase: 'suspension', crear: crear,
    mostrar: function () { E.suspendido = true; recordar(true); pintar(); SK.wgMate.dormir(el.mate); SK.emit('suspension', true); },
    ocultar: function () { E.suspendido = false; recordar(false); SK.wgMate.dormir(null); SK.emit('suspension', false); reiniciar(); }
  });

  function recordar(on) { try { if (on) localStorage.setItem('sk.suspendido', '1'); else localStorage.removeItem('sk.suspendido'); } catch (e) { /* sin almacenamiento */ } }
  SK.suspension = { salir: salir, recordada: function () { try { return localStorage.getItem('sk.suspendido') === '1'; } catch (e) { return false; } } };

  // Pasó el tiempo elegido sin tocar la pantalla: Suspensión. Con la página oculta se vuelve a probar al minuto, sin empezar de cero.
  function reiniciar(espera) {
    clearTimeout(S.t);
    if (!SK.pref.suspension()) return;   // nunca: solo a mano
    S.t = setTimeout(function () {
      if (E.suspendido) return;
      if (document.hidden) return reiniciar(60000);
      if (SK.avisosQuietos()) return;   // el pomodoro, en pantalla completa: se vuelve a contar al pausarlo o al salir
      SK.suspender();
    }, typeof espera === 'number' ? espera : SK.pref.suspension() * 60000);
  }
  ['touchstart', 'mousedown', 'keydown'].forEach(function (n) { document.addEventListener(n, function () { reiniciar(); }, { passive: true }); });
  SK.on('preferencias', function (k) { if (k === 'suspension') reiniciar(); });
  SK.on('pleno', function () { reiniciar(); });
  reiniciar();
})();
