// El color de una tapa, para la pantalla de Letra: el que más se ve entre los que tienen color, aclarado si hace falta para leerse
// sobre el fondo, y un tono oscuro del mismo para el ícono que va encima. elegir() es pura: la prueba test/test-color.js.
(function () {
  'use strict';
  var LADO = 24, SECTORES = 24, CONTRASTE = 4.5;

  function luz(c) {
    var v = c.map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  }
  function contraste(a, b) { a = luz(a); b = luz(b); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }
  function aHsl(r, g, b) {
    var x, n, d, h = 0, l;
    r /= 255; g /= 255; b /= 255;
    x = Math.max(r, g, b); n = Math.min(r, g, b); d = x - n; l = (x + n) / 2;
    if (d) h = x === r ? ((g - b) / d + 6) % 6 : x === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l, d];
  }
  function aRgb(h, s, l) {
    var a = s * Math.min(l, 1 - l);
    return [0, 8, 4].map(function (n) { var k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); });
  }
  function hex(c) { return '#' + c.map(function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function deHex(t) { return [1, 3, 5].map(function (i) { return parseInt(t.substr(i, 2), 16); }); }

  // px: los píxeles (RGBA); fondo: '#rrggbb'. Devuelve { color, encima } o null si la tapa casi no tiene color.
  function elegir(px, fondo) {
    var peso = [], suma = [], total = 0, vistos = 0, i, k, c, p, mejor = 0, h, s, l, r, o;
    for (i = 0; i < SECTORES; i++) { peso.push(0); suma.push([0, 0, 0]); }
    for (i = 0; i + 3 < px.length; i += 4) {
      if (px[i + 3] < 128) continue;
      vistos++;
      c = aHsl(px[i], px[i + 1], px[i + 2]);
      if (c[3] < 0.12) continue;   // gris, blanco o negro
      p = c[3] * (0.05 + c[2]);   // cuanto más vivo y más claro, más cuenta: un fondo oscuro no le gana al dibujo
      k = Math.floor(c[0] / 360 * SECTORES) % SECTORES;
      peso[k] += p; total += c[3];
      suma[k][0] += px[i] * p; suma[k][1] += px[i + 1] * p; suma[k][2] += px[i + 2] * p;
    }
    if (!vistos || total / vistos < 0.02) return null;
    // Un color repartido entre dos sectores vecinos no pierde contra uno parejo. Pero la mezcla de los bordes, entre dos que se ven
    // más, no gana: cada uno se compara con sus vecinos.
    function con(j) {
      var a = peso[(j + 1) % SECTORES], b = peso[(j + SECTORES - 1) % SECTORES];
      return peso[j] >= a && peso[j] >= b ? peso[j] + (a + b) / 2 : 0;
    }
    for (i = 1; i < SECTORES; i++) if (con(i) > con(mejor)) mejor = i;
    c = aHsl(suma[mejor][0] / peso[mejor], suma[mejor][1] / peso[mejor], suma[mejor][2] / peso[mejor]);
    h = c[0]; s = Math.min(c[1], 0.9); l = Math.max(0.72, Math.min(c[2], 0.86));
    fondo = deHex(fondo);
    for (r = aRgb(h, s, l); contraste(r, fondo) < CONTRASTE && l < 0.95; r = aRgb(h, s, l)) l += 0.02;
    for (l = 0.17, o = aRgb(h, Math.min(s, 0.75), l); contraste(o, r) < CONTRASTE && l > 0; o = aRgb(h, Math.min(s, 0.75), l)) l = Math.max(0, l - 0.02);
    return { color: hex(r), encima: hex(o) };
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { elegir: elegir, contraste: function (a, b) { return contraste(deHex(a), deHex(b)); } }; return; }

  // Una vez por tapa. url: del mismo origen (/api/img o /api/medios/tapa), así se pueden leer los píxeles. fn recibe el color o null.
  var ultima = null, dato = null;
  window.SK.colorTapa = function (url, fondo, fn) {
    var im;
    if (!url) return fn(null);
    if (ultima === url + fondo) return fn(dato);
    im = new Image();
    im.onload = function () {
      var c = document.createElement('canvas'), x, d = null;
      c.width = c.height = LADO;
      try { x = c.getContext('2d'); x.drawImage(im, 0, 0, LADO, LADO); d = elegir(x.getImageData(0, 0, LADO, LADO).data, fondo); } catch (e) { d = null; }
      ultima = url + fondo; dato = d;
      fn(d);
    };
    im.onerror = function () { fn(null); };
    im.src = url;
  };
})();
