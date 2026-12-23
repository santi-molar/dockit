// Docki, la mascota de Dockit: el logo con cara. Sus dibujos y qué estado le toca, sin tocar la página; los usan el dispositivo
// (components/docki.js) y la vista previa de /pc. Cuerpo y cabeza van en dos SVG para que mover la cabeza no vuelva a
// dibujar el cuerpo: medido en la Tab 2, gasta menos de la mitad. Lo prueba test/test-docki.js.
(function () {
  'use strict';
  var CUERPO = 'M292 156A60 60 0 0 1 352 96L356 96A60 60 0 0 1 416 156L416 324A92 92 0 0 1 324 416L188 416A92 92 0 0 1 96 324L96 324A80 80 0 0 1 176 244L216 244A76 76 0 0 0 292 168Z';
  var CLARO = 'var(--on-primary-container)', TINTA = 'var(--on-primary)', BLANCO = 'var(--text)';

  function caja(x, y, w, h, r, color, mas) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + r + '" fill="' + color + '"' + (mas || '') + '/>'; }
  function linea(d, ancho, color) { return '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="' + ancho + '" stroke-linecap="round" stroke-linejoin="round"/>'; }
  function ojos(x, y) { return caja(x, y, 31, 35, 11, TINTA) + caja(x + 62, y, 31, 35, 11, TINTA); }
  function bloques(l, color) { return l.map(function (b) { return caja(b[0], b[1], 26, 26, 6, color); }).join(''); }
  function lente(x) { return caja(x, 129, 56, 54, 19, BLANCO, ' stroke="' + TINTA + '" stroke-width="7"'); }
  function parpado(d) { return '<path d="' + d + '" fill="' + TINTA + '" stroke="' + TINTA + '" stroke-width="3" stroke-linejoin="round"/>'; }
  function gota(x, y, k) { return '<path transform="translate(' + x + ' ' + y + ') scale(' + k + ')" d="M0 -22C11 -7 15 0 15 8A15 15 0 0 1 -15 8C-15 0 -11 -7 0 -22z" fill="var(--azul)"/>'; }
  function zeta(x, y, tam) { return '<text x="' + x + '" y="' + y + '" font-size="' + tam + '" font-weight="700" fill="var(--text-3)">z</text>'; }

  // pose: cómo queda la cabeza [x, y, giro]. cara, panza y aire (lo que flota alrededor) son dibujos.
  var E = {
    normal: { pose: [0, 0, 0], cara: ojos(133.5, 138.5) },
    musica: { pose: [0, 2, -4], cara: linea('M135 165Q149 139 163 165', 16, TINTA) + linea('M197 165Q211 139 225 165', 16, TINTA) +
      linea('M97 146V134A83 72 0 0 1 263 134V146', 14, BLANCO) + caja(80, 126, 34, 64, 16, BLANCO) + caja(246, 126, 34, 64, 16, BLANCO) },
    exigido: { pose: [0, 8, 3], cara: linea('M139 141L159 156L139 171', 15, TINTA) + linea('M221 141L201 156L221 171', 15, TINTA), aire: gota(118, 66, 1) + gota(262, 72, .7) },
    jugando: { pose: [0, 6, -5], cara: parpado('M132 152H166V159A12 12 0 0 1 154 171H144A12 12 0 0 1 132 159z') + parpado('M194 152H228V159A12 12 0 0 1 216 171H206A12 12 0 0 1 194 159z'),
      panza: caja(168, 272, 176, 120, 28, TINTA) + bloques([[185, 348], [214, 348], [185, 319]], 'var(--amarillo)') + bloques([[272, 348], [301, 348], [301, 319]], 'var(--rosa)') + bloques([[243, 319], [243, 348]], CLARO) },
    enfocado: { pose: [0, 4, 0], cara: lente(119) + caja(140.4, 151.2, 19.2, 21.7, 6.8, TINTA) + lente(185) + caja(200.4, 151.2, 19.2, 21.7, 6.8, TINTA) + linea('M176 152Q180 148 184 152', 7, TINTA),
      panza: '<circle cx="256" cy="336" r="42" fill="none" stroke="var(--primary-tenue)" stroke-width="14"/>' + linea('M256 294A42 42 0 1 1 214 336', 14, CLARO) },
    dormido: { pose: [2, 16, -7], cara: linea('M136 160H162', 16, TINTA) + linea('M198 160H224', 16, TINTA), aire: zeta(214, 84, 44) + zeta(246, 56, 58), color: 'var(--primary-tenue)', claro: 'var(--docki-noche)' },
    aviso: { pose: [0, -8, -5], cara: ojos(146.5, 130.5) },
    contento: { pose: [0, 0, 0], cara: linea('M135 165Q149 139 163 165', 15, TINTA) + linea('M197 165Q211 139 225 165', 15, TINTA) },   // volvió la PC (components/sin-pc.js)
    perdido: { pose: [-36, -34, -13], cuerpo: [22, 14], cara: ojos(142.5, 145.5) + linea('M145 131L169 121', 8, TINTA) + linea('M233 131L209 121', 8, TINTA),
      panza: '<rect x="101" y="101" width="158" height="110" rx="43" fill="none" stroke="var(--outline-2)" stroke-width="7" stroke-dasharray="16 15" stroke-linecap="round"/>', color: 'var(--silenciado)' }
  };
  function svg(clase, dentro) { return '<svg class="' + clase + '" viewBox="36 18 440 440" aria-hidden="true">' + dentro + '</svg>'; }
  // color: el de la app que avisa; pinta solo el cuerpo.
  function dibujo(k, color) {
    var e = E[k], c = e.cuerpo || [0, 0], p = e.pose;
    return svg('docki-cuerpo', '<g transform="translate(' + c.join(' ') + ')"><path d="' + CUERPO + '" fill="' + (color || e.color || 'var(--primary)') + '"/>' + (e.panza || '') + '</g>') +
      svg('docki-cabeza', '<g transform="translate(' + p[0] + ' ' + p[1] + ') rotate(' + p[2] + ' 180 200)">' + caja(96, 96, 168, 120, 48, e.claro || CLARO) + e.cara + '</g>' + (e.aire || ''));
  }

  // Solo la cabeza, para la cápsula.
  function cabeza() { return '<svg class="docki-cara" viewBox="88 88 184 136" aria-hidden="true"><g transform="rotate(-5 180 156)">' + caja(96, 96, 168, 120, 48, CLARO) + E.aviso.cara + '</g></svg>'; }

  // El color de una app se distingue del tema o se oscurece: WhatsApp es verde y con el tema verde no se notaría.
  function distinto(color, tema) {
    var a = rgb(color), b = rgb(tema);
    if (!a) return '';
    if (b && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 110) a = a.map(function (v) { return Math.round(v * .58); });
    return 'rgb(' + a.join(',') + ')';
  }
  function rgb(c) {
    var n = /^#([0-9a-f]{6})$/i.exec(String(c || '').trim());
    n = n && parseInt(n[1], 16);
    return n === null ? null : [n >> 16 & 255, n >> 8 & 255, n & 255];
  }

  // De lo que está pasando, lo más importante. Dormido no está: es solo de la suspensión (screens/suspension). Jugando va antes que Exigido: con Modo juego la placa trabaja a pleno y es lo esperable.
  function elegir(s) {
    return s.aviso ? 'aviso' : s.sinPc ? 'perdido' : s.juego ? 'jugando' : s.exigida ? 'exigido' : s.enfoque ? 'enfocado' : s.suena ? 'musica' : 'normal';
  }
  // Exigida: tres lecturas seguidas (unos 9 s) con la CPU o la GPU desde 90 %. Se le pasa al bajar de 75 %, para no ir y venir.
  // c: { n, si }; devuelve el nuevo.
  function carga(c, cpu, gpu) {
    var x = Math.max(cpu || 0, gpu || 0), n = x >= 90 ? c.n + 1 : 0;
    return { n: n, si: c.si ? x >= 75 : n >= 3 };
  }

  var D = { ESTADOS: Object.keys(E), dibujo: dibujo, cabeza: cabeza, distinto: distinto, elegir: elegir, carga: carga };
  if (typeof module !== 'undefined' && module.exports) { module.exports = D; return; }
  window.SK.dibujoDocki = D;
})();
