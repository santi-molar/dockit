// Íconos del clima en colores sólidos: Suspensión (frame 20) e Inicio en el celular.
// El sol (galletita de 10 ondas) y la luna son los del frame 01. Nube, lluvia, tormenta y niebla no tienen
// frame: formas propias con la paleta del frame. SK.formaClima son las de las tarjetas de Inicio en la tablet (frames 21 y 22).
// SK.iconoClima(cond, tam) → SVG. cond: clear, clear-night, partly, partly-night, cloud, rain, snow, storm, fog.
(function () {
  'use strict';
  var SK = window.SK;
  var SOL = '#ffd166', LUNA = '#dbe4ff', NUBE = '#c9d3e6', GOTA = '#a8c7fa';
  var P_LUNA = 'M15.5 3.5a8.5 8.5 0 1 0 5 15.4A9 9 0 0 1 15.5 3.5z';
  var P_NUBE = 'M7 19a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 17.7 9.1 4.5 4.5 0 0 1 17 19z';
  var P_NUBE_ALTA = 'M7 16a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 17.7 6.1 4.5 4.5 0 0 1 17 16z';
  var P_NUBE_BAJA = 'M6.5 21a4 4 0 0 1-.5-7.97A5.5 5.5 0 0 1 16.3 12.3 4 4 0 0 1 16 21z';
  var CACHE = {};

  // Sol: radio r ± a con 10 ondas, como el polígono del frame (a = 5 % del radio en grande, 9 % en chico).
  function sol(cx, cy, r, a) {
    var p = [], i, t;
    for (i = 0; i < 120; i++) {
      t = i * Math.PI / 60;
      p.push((cx + (r + a * Math.cos(10 * t)) * Math.cos(t)).toFixed(2) + ',' + (cy + (r + a * Math.cos(10 * t)) * Math.sin(t)).toFixed(2));
    }
    return '<polygon points="' + p.join(' ') + '" fill="' + SOL + '"/>';
  }
  function luna(trans) { return '<path d="' + P_LUNA + '" fill="' + LUNA + '"' + (trans ? ' transform="' + trans + '"' : '') + '/>'; }
  function nube(d) { return '<path d="' + d + '" fill="' + NUBE + '"/>'; }

  function dibujo(c, grande) {
    var ond = grande ? 0.053 : 0.09;
    if (c === 'clear') return grande ? sol(12, 12, 9.6, 0.51) : sol(12, 12, 8.8, 0.84);   // medidas del frame
    if (c === 'clear-night') return luna();
    if (c === 'partly') return sol(15.5, 8.5, 5.4, 5.4 * ond) + nube(P_NUBE_BAJA);
    if (c === 'partly-night') return luna('translate(9.5 -1) scale(.6)') + nube(P_NUBE_BAJA);
    if (c === 'rain') return nube(P_NUBE_ALTA) + '<path d="M8.5 18.5l-1 2.5M12.5 18.5l-1 2.5M16.5 18.5l-1 2.5" stroke="' + GOTA + '" stroke-width="1.9" stroke-linecap="round" fill="none"/>';
    if (c === 'snow') return nube(P_NUBE_ALTA) + '<path d="M8 19v.01M12 21.5v.01M16 19v.01" stroke="' + LUNA + '" stroke-width="2.6" stroke-linecap="round" fill="none"/>';
    if (c === 'storm') return nube(P_NUBE_ALTA) + '<path d="M12.6 14.5l-3.2 4.6h2.9l-1.4 3.9 4.3-5.6h-2.9l1.6-2.9z" fill="' + SOL + '"/>';
    if (c === 'fog') return '<path d="M4 8h16M2.5 12.5h19M5 17h14" stroke="' + NUBE + '" stroke-width="2.2" stroke-linecap="round" fill="none"/>';
    return nube(P_NUBE);
  }

  SK.iconoClima = function (cond, tam) {
    var k = cond + '|' + (tam >= 60 ? 'g' : 'c');
    if (!CACHE[k]) CACHE[k] = dibujo(cond, tam >= 60);
    return '<svg width="' + tam + '" height="' + tam + '" viewBox="0 0 24 24" aria-hidden="true">' + CACHE[k] + '</svg>';
  };

  // Las cuatro formas de las tarjetas de Inicio (frames 21 y 22), de un solo color (el del texto); las gotas, en --gota.
  // SK.formaClima(familia, tam) → SVG. familia: sol, luna, lluvia, nube (components/clima-datos.js).
  var P_NUBE_FORMA = 'M7 19a5 5 0 0 1-.6-9.96A6.2 6.2 0 0 1 18.2 10.1 4.5 4.5 0 0 1 17.5 19z';
  var FORMAS = {
    sol: '<polygon points="23.1,12.0 23.0,12.5 22.7,12.9 22.3,13.4 21.9,13.7 21.6,14.1 21.4,14.5 21.4,15.0 21.5,15.4 21.6,16.0 21.7,16.5 21.7,17.1 21.6,17.5 21.3,17.9 20.8,18.2 20.3,18.3 19.7,18.5 19.2,18.6 18.9,18.9 18.6,19.2 18.5,19.7 18.3,20.3 18.2,20.8 17.9,21.3 17.5,21.6 17.1,21.7 16.5,21.7 16.0,21.6 15.4,21.5 15.0,21.4 14.5,21.4 14.1,21.6 13.7,21.9 13.4,22.3 12.9,22.7 12.5,23.0 12.0,23.1 11.5,23.0 11.1,22.7 10.6,22.3 10.3,21.9 9.9,21.6 9.5,21.4 9.0,21.4 8.6,21.5 8.0,21.6 7.5,21.7 6.9,21.7 6.5,21.6 6.1,21.3 5.8,20.8 5.7,20.3 5.5,19.7 5.4,19.2 5.1,18.9 4.8,18.6 4.3,18.5 3.7,18.3 3.2,18.2 2.7,17.9 2.4,17.5 2.3,17.1 2.3,16.5 2.4,16.0 2.5,15.4 2.6,15.0 2.6,14.5 2.4,14.1 2.1,13.7 1.7,13.4 1.3,12.9 1.0,12.5 0.9,12.0 1.0,11.5 1.3,11.1 1.7,10.6 2.1,10.3 2.4,9.9 2.6,9.5 2.6,9.0 2.5,8.6 2.4,8.0 2.3,7.5 2.3,6.9 2.4,6.5 2.7,6.1 3.2,5.8 3.7,5.7 4.3,5.5 4.8,5.4 5.1,5.1 5.4,4.8 5.5,4.3 5.7,3.7 5.8,3.2 6.1,2.7 6.5,2.4 6.9,2.3 7.5,2.3 8.0,2.4 8.6,2.5 9.0,2.6 9.5,2.6 9.9,2.4 10.3,2.1 10.6,1.7 11.1,1.3 11.5,1.0 12.0,0.9 12.5,1.0 12.9,1.3 13.4,1.7 13.7,2.1 14.1,2.4 14.5,2.6 15.0,2.6 15.4,2.5 16.0,2.4 16.5,2.3 17.1,2.3 17.5,2.4 17.9,2.7 18.2,3.2 18.3,3.7 18.5,4.3 18.6,4.8 18.9,5.1 19.2,5.4 19.7,5.5 20.3,5.7 20.8,5.8 21.3,6.1 21.6,6.5 21.7,6.9 21.7,7.5 21.6,8.0 21.5,8.6 21.4,9.0 21.4,9.5 21.6,9.9 21.9,10.3 22.3,10.6 22.7,11.1 23.0,11.5"/>',
    luna: '<path d="M20.6 14.6A9 9 0 1 1 10.2 3.2a7.2 7.2 0 0 0 10.4 11.4z"/>',
    nube: '<path d="' + P_NUBE_FORMA + '"/>',
    lluvia: '<path d="' + P_NUBE_FORMA + '" transform="translate(0 -4)"/><path class="gotas" d="M8.2 18l-.9 2.8M12.6 18l-.9 2.8M17 18l-.9 2.8" fill="none" stroke-width="2.2" stroke-linecap="round"/>'
  };
  SK.formaClima = function (familia, tam) {
    return '<svg width="' + tam + '" height="' + tam + '" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + FORMAS[familia] + '</svg>';
  };
})();
