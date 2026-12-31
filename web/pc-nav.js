// Secciones de la página de la PC (/pc): categorías a la izquierda, como en el frame 09, y una sección por vez.
// La elegida queda en la dirección (#accesos), así sobrevive a una recarga. La de Notas aparece solo si su widget está puesto. pc.css muestra solo lo de esa sección (data-s).
(function () {
  'use strict';
  var SK = window.SK, $ = SK.$, botones = {}, notas = true;
  var SECCIONES = [
    ['dispositivos', SK.t('Dispositivos'), SK.t('Cable USB y WiFi'), 'tablet', 'lavanda'],
    ['accesos', SK.t('Accesos'), SK.t('Programas, webs y atajos'), 'inicio', 'rosa'],
    ['personalizacion', SK.t('Personalización'), SK.t('Inicio, colores y suspensión'), 'paleta', 'verde'],
    ['notas', SK.t('Notas'), SK.t('El tablero de tu tablet'), 'nota', 'durazno'],
    ['conexiones', SK.t('Conexiones'), SK.t('Spotify, Discord y Windows'), 'enlace', 'amarillo'],
    ['general', 'General', SK.t('Idioma, avisos y clima'), 'ajustes', 'azul']
  ];
  function pedida() { var k = location.hash.slice(1); return botones[k] && (k !== 'notas' || notas) ? k : 'dispositivos'; }
  function ver() {
    var k = pedida();
    document.body.setAttribute('data-seccion', k);
    SECCIONES.forEach(function (s) {
      if (s[0] === k) { botones[s[0]].setAttribute('aria-current', 'page'); $('titulo').textContent = s[1]; }
      else botones[s[0]].removeAttribute('aria-current');
    });
    document.querySelector('main').scrollTop = 0;
  }
  SECCIONES.forEach(function (s) {
    var b = $('secciones').appendChild(SK.el('button', 'cat')), i = b.appendChild(SK.el('span', 'cat-ico', SK.icono(s[3], 24))), t = b.appendChild(SK.el('span', 'cat-tx'));
    b.type = 'button'; b.title = s[1];
    i.style.background = 'var(--' + s[4] + ')'; i.style.color = 'var(--on-' + s[4] + ')';
    t.appendChild(SK.texto('span', '', s[1]));
    t.appendChild(SK.texto('span', '', s[2]));
    b.addEventListener('click', function () { location.replace('#' + s[0]); });   // sin sumar pasos a Atrás
    botones[s[0]] = b;
  });
  SK.seccion = function (k) { return SECCIONES.filter(function (s) { return s[0] === k; })[0]; };
  SK.seccionNotas = function (si) {
    if (si === notas) return;
    notas = si;
    botones.notas.hidden = !si;
    if (location.hash === '#notas') ver();
  };
  // Si Dockit deja de responder se avisa en cualquier sección, y se borra solo cuando vuelve.
  SK.on('red', function (hay) { var p = $('sin-red'); if (p.hidden === hay) return; p.hidden = hay; p.textContent = hay ? '' : SK.t('Dockit no responde: fijate que esté abierto en la PC'); });
  window.addEventListener('hashchange', ver);
  ver();
})();
