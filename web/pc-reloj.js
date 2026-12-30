// El reloj en la página de la PC (/pc, Personalización): los dibujos para elegirlo. Los estilos
// son los de nucleo/reloj.js; acá se suma el Clásico, que en los dispositivos es texto común. Muestra siempre las 15:05.
(function () {
  'use strict';
  var SK = window.SK, R = SK.relojes;
  var ESTILOS = [['clasico', SK.t('Clásico')], ['gordo', SK.t('Gordo')], ['pildora', SK.t('Píldora')], ['galleta', SK.t('Galleta')]];

  function muestra() {
    var d = new Date();
    d.setHours(15, 5);
    return R.datos(d, null);
  }
  function clasico(x, y, tam, peso, sep, sube, d, dos, min, fin) {
    return '<text x="' + x + '" y="' + y + '" font-size="' + tam + '" font-weight="' + peso + '" letter-spacing="' + sep + '"' + (fin ? ' text-anchor="' + fin + '"' : '') + '>' +
      R.tramo(d.h, 'var(--primary)') + R.tramo(':', dos, 0, -sube) + R.tramo(d.m, min, 0, sube) + '</text>';
  }
  function tarjeta(k) {
    var s, d = muestra();
    if (k === 'clasico') s = clasico(56, 45, 37, 600, -1.6, 3, d, 'var(--text-3)', 'var(--text)', 'middle');
    else if (k === 'gordo') s = R.gordas(56, 47, 42, 'var(--surface-2)', [[d.h, 'var(--primary)', 'var(--reloj-2)'], [':', 'var(--text-3)'], [d.m, 'var(--text)', 'var(--text-2)']], 'middle');
    else if (k === 'pildora') s = R.pildora(0, 9, 112, 46, 'var(--primary-container)') + R.finas(56, 42, 29, -1, 2, d, 'var(--reloj-2)', 'var(--text)', 'middle');
    else s = R.conGalleta(56, 32, 32, 'var(--on-primary-container)', [[0, 14, 38, 36], [74, 14, 38, 36]], 'var(--primary-container)', 'var(--reloj-lente)') + R.cifrasGalleta(56, 31, 55, 29, d);
    return R.svg('0 0 112 64', '100%', 64, s);
  }
  SK.relojPC = { ESTILOS: ESTILOS, tarjeta: tarjeta };
})();
