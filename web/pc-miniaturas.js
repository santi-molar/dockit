// Los widgets en chico, para el panel de /pc › Personalización › Inicio (pc-organizar.js): dibujos con ejemplos, no los de verdad.
(function () {
  'use strict';
  var SK = window.SK, TX = 'var(--text)', T3 = 'var(--text-3)';

  function svg(w, h, dentro) { return '<svg viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true" font-family="Inter, sans-serif" font-weight="600">' + dentro + '</svg>'; }
  function r(x, y, w, h, rx, color) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + rx + '" fill="' + color + '"/>'; }
  function c(x, y, radio, color) { return '<circle cx="' + x + '" cy="' + y + '" r="' + radio + '" fill="' + color + '"/>'; }
  function t(x, y, tam, color, texto, fin) { return '<text x="' + x + '" y="' + y + '" font-size="' + tam + '" fill="' + color + '"' + (fin ? ' text-anchor="' + fin + '"' : '') + '>' + SK.esc(texto) + '</text>'; }
  function ico(nombre, x, y, tam, color) { return '<g color="' + color + '" transform="translate(' + x + ' ' + y + ')">' + SK.icono(nombre, tam) + '</g>'; }
  function fondo(color, w) { return r(0, 0, w || 258, 300, 32, color); }

  var M = {
    reloj: function (i) {
      var d = new Date(), R = SK.relojes;
      d.setHours(15, 5);
      return R.widget(i.reloj === 'ninguno' ? i.relojSus : i.reloj, 'm', R.datos(d, i.relojClima === false ? null : { cond: 'clear', temp: 27, desc: '' }), 258);
    },
    clima: function () {
      return svg(258, 300, fondo('var(--clima-sol)') + t(20, 84, 72, 'var(--on-clima-sol)', '27°') + '<g color="var(--clima-sol-forma)" transform="translate(158 22)">' + SK.formaClima('sol', 80) + '</g>' +
        t(20, 136, 19, 'var(--on-clima-sol)', SK.t('Despejado')) + r(18, 180, 222, 100, 20, 'var(--clima-sol-barra)') + [26, 23, 21].map(function (g, n) { return t(56 + n * 74, 238, 20, 'var(--on-clima-sol)', g + '°', 'middle'); }).join(''));
    },
    pc: function () {
      return svg(258, 300, fondo('var(--surface)') + [['48°', 'CPU', 26], ['41°', 'GPU', 20], ['52%', 'RAM', 52]].map(function (x, n) {
        var cx = 56 + n * 73, h = x[2] * 1.2;
        return t(cx, 46, 28, TX, x[0], 'middle') + r(cx - 11, 62, 22, 113 - h, 11, 'var(--track)') + r(cx - 11, 182 - h, 22, h, 11, 'var(--primary)') + t(cx, 208, 16, T3, x[1], 'middle');
      }).join('') + r(20, 228, 218, 52, 26, 'var(--danger-container)') + ico('apagar', 115, 240, 28, 'var(--danger)'));
    },
    spotify: function () {
      return svg(258, 300, fondo('var(--surface)') + t(20, 42, 18, TX, SK.t('A continuación')) + [['Mareas', 'azul'], ['Ruta 2', 'rosa'], [SK.t('Sin apuro'), 'amarillo'], ['Terraza', 'verde']].map(function (x, n) {
        return r(20, 66 + n * 56, 44, 44, 10, 'var(--' + x[1] + ')') + t(76, 94 + n * 56, 17, TX, x[0]);
      }).join(''));
    },
    bateria: function () {
      return svg(258, 300, fondo('var(--surface)') + [[50, 'buds'], [62, 'mouse'], [73, 'teclado']].map(function (x, n) {
        var y = 20 + n * 90;
        return '<clipPath id="bt-mini' + n + '"><rect x="20" y="' + y + '" width="218" height="80" rx="24"/></clipPath><g clip-path="url(#bt-mini' + n + ')">' + r(20, y, 218, 80, 0, 'var(--surface-3)') + r(20, y, 2.18 * x[0], 80, 0, 'var(--primary-container)') + '</g>' +
          ico(x[1], 40, y + 21, 38, 'var(--on-primary-container)') + t(218, y + 50, 28, 'var(--on-primary-container)', x[0] + '%', 'end');
      }).join(''));
    },
    // Los de Claude, con los colores de su terminal (styles/claude.css), que no siguen el tema.
    claude: function () {
      return svg(258, 300, fondo('#1a1816') + '<path fill="#ffd166" d="M0 40a40 40 0 0 1 40-40h178a40 40 0 0 1 40 40v18H0z"/>' + t(22, 40, 20, '#2e2200', SK.t('pide permiso')) + '<path fill="#d97757" d="M78 98h102v68H78zM61 132h17v17H61zM180 108h17v17h-17zM87 166h8v17h-8zM104 166h8v17h-8zM146 166h8v17h-8zM163 166h8v17h-8z"/><path fill="#1a1816" d="M95 115h9v17h-9zM154 115h9v17h-9z"/>' +
        r(20, 222, 105, 52, 10, '#2b2723') + r(133, 222, 105, 52, 10, '#d97757'));
    },
    uso: function () {
      return svg(258, 300, fondo('#1a1816') + t(22, 42, 18, '#a39b90', SK.t('tokens hoy')) + '<path fill="#d97757" d="M22 60h30v8H22zM22 92h30v8H22zM22 60h8v40h-8zM60 60h8v40h-8zM60 60h30v8H60zM82 60h8v40h-8zM60 92h30v8H60zM98 60h8v40h-8zM106 76h8v8h-8zM114 60h8v16h-8zM114 84h8v16h-8z"/>' +
        [4, 6, 2, 0, 5, 1, 8].map(function (n, i) { var o = '', k; for (k = 0; k < 8; k++) o += r(22 + i * 31, 262 - k * 17, 26, 13, 0, k < n ? (i === 6 ? '#d97757' : '#8a4a35') : '#24201d'); return o; }).join(''));
    },
    fotos: function () {
      return '<svg viewBox="0 0 258 300" aria-hidden="true"><clipPath id="ft-mini"><rect width="258" height="300" rx="32"/></clipPath><g clip-path="url(#ft-mini)">' + r(0, 0, 258, 300, 0, 'var(--azul)') + c(188, 78, 26, '#fff0c9') +
        '<path fill="var(--primary)" d="M0 214 82 112l58 72 44-46 74 82v80H0z"/><path fill="var(--primary-container)" d="M0 252q70-46 140-16t118-10v74H0z"/></g></svg>';
    },
    notas: function () {
      var k = SK.notas.COLORES.amarillo;
      return svg(258, 300, r(18, 26, 222, 252, 24, k[0]) + '<path fill="' + k[1] + '" d="M190 278v-26a24 24 0 0 1 24-24h26z"/>' + [SK.t('Comprar café'), SK.t('Pilas AA'), SK.t('Llamar a Ana')].map(function (x, n) { return t(40, 82 + n * 42, 24, k[2], x); }).join(''));
    },
    pomodoro: function () {
      return svg(258, 300, fondo('var(--surface)') + t(129, 38, 17, 'var(--primary)', SK.t('Enfoque'), 'middle') + '<g fill="none" stroke-width="10" stroke-linecap="round"><circle cx="129" cy="138" r="78" stroke="var(--track)"/><circle cx="129" cy="138" r="78" stroke="var(--primary)" stroke-dasharray="380 999" transform="rotate(-90 129 138)"/></g>' +
        t(129, 150, 36, TX, '18:42', 'middle') + r(97, 236, 64, 46, 18, 'var(--primary)') + ico('pausa', 117, 247, 24, 'var(--on-primary)') + c(64, 259, 22, 'var(--surface-2)') + c(194, 259, 22, 'var(--surface-2)'));
    }
  };
  // El mate como se ve en un casillero de w × h, a la escala z; sin patio, solo el mate. Los dibujos son los del dispositivo.
  SK.miniMate = function (c, w, h, z, fecha) {
    var D = SK.MATE, m = SK.mate, l = m.lugar(D, false, w, h), n = SK.el('span', 'mini-mate'), x = m.lienzo(D), tema = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim();
    m.pintar(x, D, m.grilla(D, { patio: c.patio, fecha: fecha || '', pose: 'calma' }), m.colores(D, 'dia', c.cuero, tema));
    n.style.width = Math.round(w * z) + 'px'; n.style.height = Math.round(h * z) + 'px';
    x.style.width = D.W * l.u * z + 'px'; x.style.height = D.H * l.u * z + 'px'; x.style.left = l.x * z + 'px'; x.style.top = l.y * z + 'px';
    n.appendChild(x);
    return n;
  };
  // Un nodo, para poner en su tarjeta.
  SK.miniatura = function (id, interfaz) { return id === 'mate' ? SK.miniMate(interfaz.mate, 143, 167, 72 / 167) : SK.el('span', '', M[id](interfaz)).firstChild; };
})();
