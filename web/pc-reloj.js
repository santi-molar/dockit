// El reloj en la página de la PC (/pc, Personalización): las tarjetas para elegirlo y cómo queda en Inicio y en suspensión. Los estilos
// son los de nucleo/reloj.js; acá se suma el Clásico, que en los dispositivos es texto común. Muestra siempre las 15:05.
(function () {
  'use strict';
  var SK = window.SK, R = SK.relojes;
  var ESTILOS = [['clasico', SK.t('Clásico')], ['gordo', SK.t('Gordo')], ['pildora', SK.t('Píldora')], ['galleta', SK.t('Galleta')], ['ninguno', SK.t('Sin reloj')]];
  var CANCION = '<rect x="560" y="728" width="160" height="44" rx="22" fill="#141416"/><g transform="translate(580 739)" color="var(--primary)">' + SK.icono('corchea', 22) + '</g>';

  function muestra(hayClima) {
    var d = new Date();
    d.setHours(15, 5);
    return R.datos(d, hayClima ? { cond: 'clear', temp: 29, desc: SK.t('Despejado') } : null);
  }
  function clasico(x, y, tam, peso, sep, sube, d, dos, min, fin) {
    return '<text x="' + x + '" y="' + y + '" font-size="' + tam + '" font-weight="' + peso + '" letter-spacing="' + sep + '"' + (fin ? ' text-anchor="' + fin + '"' : '') + '>' +
      R.tramo(d.h, 'var(--primary)') + R.tramo(':', dos, 0, -sube) + R.tramo(d.m, min, 0, sube) + '</text>';
  }
  function tarjeta(k, d) {
    var s;
    if (k === 'ninguno') return R.svg('0 0 112 64', '100%', 64, '<g fill="none" stroke="var(--outline-2)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><circle cx="56" cy="32" r="19"/><path d="M56 21v11l7 5M36 52L76 12"/></g>');
    if (k === 'clasico') s = clasico(56, 45, 37, 600, -1.6, 3, d, 'var(--text-3)', 'var(--text)', 'middle');
    else if (k === 'gordo') s = R.gordas(56, 47, 42, 'var(--surface-2)', [[d.h, 'var(--primary)', 'var(--reloj-2)'], [':', 'var(--text-3)'], [d.m, 'var(--text)', 'var(--text-2)']], 'middle');
    else if (k === 'pildora') s = R.pildora(0, 9, 112, 46, 'var(--primary-container)') + R.finas(56, 42, 29, -1, 2, d, 'var(--reloj-2)', 'var(--text)', 'middle');
    else s = R.conGalleta(56, 32, 32, 'var(--on-primary-container)', [[0, 14, 38, 36], [74, 14, 38, 36]], 'var(--primary-container)', 'var(--reloj-lente)') + R.cifrasGalleta(56, 31, 55, 29, d);
    return R.svg('0 0 112 64', '100%', 64, s);
  }
  // El de Inicio: el grande o, si no hay lugar, el de la barra lateral.
  function inicio(k, grande, hayClima) {
    var d = muestra(hayClima);
    if (k !== 'clasico') return R[grande ? 'H' : 'V'](k, d);
    if (grande) return R.svg('0 0 618 132', '100%', '100%', clasico(0, 118, 148, 600, -7, 12, d, 'var(--text-3)', 'var(--text)') +
      R.texto(580, 86, 26, 600, 'var(--primary)', d.dia, 'end') + R.texto(580, 117, 18, 400, 'var(--text-3)', d.fecha, 'end'));
    return R.svg('0 0 80 130', '100%', '100%', R.texto(40, 47.8, 38, 400, 'var(--primary)', d.h, 'middle') + R.texto(40, 87.8, 38, 400, 'var(--text)', d.m, 'middle') + R.texto(40, 113.4, 12, 600, 'var(--text-3)', d.corto, 'middle'));
  }
  function suspension(k, hayClima) {
    var d = muestra(hayClima), s;
    s = k !== 'clasico' ? R.S(k, d) : R.svg('0 0 1280 800', '100%', '100%', R.texto(640, 161, 26, 400, 'var(--text-3)', d.larga, 'middle') +
      clasico(634, 531, 440, 300, -22, 0, d, 'var(--primary-tenue)', 'var(--text-ico)', 'middle') + R.climaS(d, 618));
    return s.replace(/<\/svg>$/, CANCION + '</svg>');
  }
  SK.relojPC = {
    inicio: inicio, suspension: suspension,
    // Las tarjetas, iguales a las de los temas: cada una con el color elegido.
    tarjetas: function (caja, elegido, elegir) {
      var g = caja.appendChild(SK.el('div', 'temas')), d = muestra();
      g.setAttribute('role', 'group');
      g.setAttribute('aria-label', SK.t('Estilo del reloj'));
      ESTILOS.forEach(function (e) {
        var x = g.appendChild(SK.el('button', 'tema', tarjeta(e[0], d) + '<span class="tema-pie"></span>')), si = elegido === e[0];
        x.type = 'button';
        x.setAttribute('data-clave', 'reloj-' + e[0]);
        x.setAttribute('aria-pressed', si ? 'true' : 'false');
        x.lastChild.appendChild(SK.texto('span', '', e[1]));
        if (si) x.lastChild.appendChild(SK.el('span', '', SK.icono('tilde', 18)));
        x.addEventListener('click', function () { if (!si) elegir(e[0]); });
      });
    }
  };
})();
