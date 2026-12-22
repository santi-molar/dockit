// Código QR de una dirección corta (la descarga de la app, pc-wifi.js). Siempre versión 3 (29 × 29) con corrección M: entran
// 42 letras, y la dirección más larga posible tiene 32. SK.qr(texto) → SVG, o '' si no entra. SK.qr.matriz es para la prueba.
(function () {
  'use strict';
  var SK = window.SK, N = 29, DATOS = 44, CORR = 26;

  // Reed-Solomon en GF(256), polinomio 0x11D.
  function por(a, b) { var r = 0, i; for (i = 7; i >= 0; i--) { r = (r << 1) ^ ((r >> 7) * 0x11D); r ^= ((b >> i) & 1) * a; } return r; }
  function correccion(d) {
    var g = [], r = [], i, j, raiz = 1, f;
    for (i = 0; i < CORR; i++) { g.push(i === CORR - 1 ? 1 : 0); r.push(0); }
    for (i = 0; i < CORR; i++) {
      for (j = 0; j < CORR; j++) { g[j] = por(g[j], raiz); if (j + 1 < CORR) g[j] ^= g[j + 1]; }
      raiz = por(raiz, 2);
    }
    d.forEach(function (b) { f = b ^ r.shift(); r.push(0); for (j = 0; j < CORR; j++) r[j] ^= por(g[j], f); });
    return r;
  }
  function bytes(t) {
    var bits = '0100', d = [], i;
    function sumar(v, n) { for (n--; n >= 0; n--) bits += (v >> n) & 1; }
    sumar(t.length, 8);
    for (i = 0; i < t.length; i++) sumar(t.charCodeAt(i), 8);
    bits += '0000';
    while (bits.length % 8) bits += '0';
    for (i = 0; i < bits.length; i += 8) d.push(parseInt(bits.slice(i, i + 8), 2));
    for (i = 0; d.length < DATOS; i++) d.push(i % 2 ? 0x11 : 0xEC);
    return d.concat(correccion(d));
  }
  var MASCARAS = [
    function (x, y) { return (x + y) % 2; }, function (x, y) { return y % 2; }, function (x) { return x % 3; }, function (x, y) { return (x + y) % 3; },
    function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2; }, function (x, y) { return x * y % 2 + x * y % 3; },
    function (x, y) { return (x * y % 2 + x * y % 3) % 2; }, function (x, y) { return ((x + y) % 2 + x * y % 3) % 2; }
  ];
  // m[y][x]: 1 oscuro. fijo: lo que no lleva datos.
  function armar(d, mascara) {
    var m = [], fijo = [], x, y, i, k, f, r;
    for (y = 0; y < N; y++) { m.push([]); fijo.push([]); for (x = 0; x < N; x++) { m[y].push(0); fijo[y].push(0); } }
    function poner(a, b, v) { if (a >= 0 && b >= 0 && a < N && b < N) { m[b][a] = v ? 1 : 0; fijo[b][a] = 1; } }
    function cuadro(cx, cy, radio) { var a, b, c; for (a = -radio; a <= radio; a++) for (b = -radio; b <= radio; b++) { c = Math.max(Math.abs(a), Math.abs(b)); poner(cx + a, cy + b, radio === 4 ? c !== 2 && c !== 4 : c !== 1); } }
    for (i = 0; i < N; i++) { poner(6, i, i % 2 === 0); poner(i, 6, i % 2 === 0); }
    cuadro(3, 3, 4); cuadro(N - 4, 3, 4); cuadro(3, N - 4, 4); cuadro(22, 22, 2);
    // Formato: corrección M (00) y máscara, con su BCH.
    for (r = mascara, i = 0; i < 10; i++) r = (r << 1) ^ ((r >> 9) * 0x537);
    f = (mascara << 10 | r) ^ 0x5412;
    function bit(n) { return (f >> n) & 1; }
    for (i = 0; i < 6; i++) poner(8, i, bit(i));
    poner(8, 7, bit(6)); poner(8, 8, bit(7)); poner(7, 8, bit(8));
    for (i = 9; i < 15; i++) poner(14 - i, 8, bit(i));
    for (i = 0; i < 8; i++) poner(N - 1 - i, 8, bit(i));
    for (i = 8; i < 15; i++) poner(8, N - 15 + i, bit(i));
    poner(8, N - 8, 1);
    // Datos: de a dos columnas, de derecha a izquierda, subiendo y bajando.
    for (i = 0, k = N - 1; k >= 1; k -= 2) {
      if (k === 6) k = 5;
      for (r = 0; r < N; r++) for (f = 0; f < 2; f++) {
        x = k - f; y = (k + 1) & 2 ? r : N - 1 - r;
        if (fijo[y][x]) continue;
        m[y][x] = (i < d.length * 8 ? (d[i >> 3] >> (7 - (i & 7))) & 1 : 0) ^ (MASCARAS[mascara](x, y) === 0 ? 1 : 0);
        i++;
      }
    }
    return m;
  }
  // Penalización de la norma: la máscara con menos se lee mejor.
  function costo(m) {
    var c = 0, oscuros = 0, x, y, l, i;
    function linea(s) { (s.match(/0{5,}|1{5,}/g) || []).forEach(function (g) { c += g.length - 2; }); for (i = 0; i + 11 <= s.length; i++) { l = s.substr(i, 11); if (l === '10111010000' || l === '00001011101') c += 40; } }
    for (y = 0; y < N; y++) {
      linea(m[y].join('')); linea(m.map(function (f) { return f[y]; }).join(''));
      for (x = 0; x < N; x++) { oscuros += m[y][x]; if (x && y && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x] && m[y][x] === m[y - 1][x - 1]) c += 3; }
    }
    return c + Math.floor(Math.abs(oscuros * 20 / (N * N) - 10)) * 10;
  }
  function matriz(t) {
    var mejor = null, menos = Infinity, d, i, m, c;
    if (!/^[\x20-\x7e]{1,42}$/.test(t)) return null;
    d = bytes(t);
    for (i = 0; i < 8; i++) { m = armar(d, i); c = costo(m); if (c < menos) { menos = c; mejor = m; } }
    return mejor;
  }
  SK.qr = function (t) {
    var m = matriz(t), d = '';
    if (!m) return '';
    m.forEach(function (f, y) { f.forEach(function (v, x) { if (v) d += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z'; }); });
    return '<svg viewBox="0 0 ' + (N + 8) + ' ' + (N + 8) + '" shape-rendering="crispEdges" aria-hidden="true"><path d="' + d + '"/></svg>';
  };
  SK.qr.matriz = matriz;
})();
