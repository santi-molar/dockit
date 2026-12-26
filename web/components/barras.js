// Barras ocultas de Inicio (docs/PLAN-0.5.0.md): se eligen en la PC (config.interfaz.ocultar) y los widgets ocupan su lugar
// (nucleo/lugares.js; en el celular, celular.css). En el borde queda una rayita: al tocarla aparecen un rato, sobre los widgets oscurecidos, y se van a
// los 8 s sin tocarlas, al tocar afuera o al abrir algo. Son las mismas barras de siempre; dónde van lo dice estructura.css:
// oculta-lateral y oculta-musica en #app (solo en Inicio) y asoma mientras se ven.
(function () {
  'use strict';
  var SK = window.SK, ESPERA = 8000;

  SK.barrasOcultas = function (raiz) {
    var rayita, velo, t = 0, clases = raiz.classList;
    rayita = raiz.appendChild(SK.el('button', 'rayita', '<i></i>'));
    velo = raiz.appendChild(SK.el('div', 'velo'));

    function abierta() { return clases.contains('asoma'); }
    function contar() { clearTimeout(t); t = setTimeout(cerrar, ESPERA); }
    function cerrar() { clearTimeout(t); clases.remove('asoma'); }
    function abrir() {
      // El lugar que la barra de música les deja a los botones: todos menos Inicio.
      raiz.style.setProperty('--botones', raiz.querySelectorAll('.lateral .btn:not(.oculto)').length - 1);
      clases.toggle('angosta', raiz.offsetWidth < 740);   // solo cuenta en el celular
      clases.add('asoma');
      contar();
    }
    function poner() {
      var o = SK.pref.ocultas(), si = SK.pantallaActual() === 'inicio';
      cerrar();
      clases.toggle('oculta-lateral', si && o.lateral);
      clases.toggle('oculta-musica', si && o.musica);
      rayita.setAttribute('aria-label', o.musica ? SK.t('Mostrar las barras') : SK.t('Mostrar la barra lateral'));
      SK.emit('barras');
    }
    rayita.addEventListener('click', abrir);
    velo.addEventListener('click', cerrar);
    // Con el dedo apoyado (el volumen, por ejemplo) no se va.
    raiz.addEventListener('pointerdown', function () { if (abierta()) clearTimeout(t); });
    ['pointerup', 'pointercancel'].forEach(function (n) { raiz.addEventListener(n, function () { if (abierta()) contar(); }); });
    SK.on('lateral', cerrar);   // se abrió el mezclador, Ajustes o las apps
    SK.on('pantalla', poner);
    SK.on('preferencias', function (k) { if (k === 'widgets') poner(); });
    poner();
  };
})();
