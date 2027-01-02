// Los estilos del reloj que se eligen en la PC (/pc, Personalización), en SVG: Clásico, Gordo, Píldora y Galleta. Tres formas: widget, el de
// Inicio en la tablet; celular, el de Inicio en el celular; S, el de la suspensión (1280 × 800), donde el Clásico no pasa por acá
// (screens/suspension). Los colores salen del tema. La página de la PC usa los mismos.
(function () {
  'use strict';
  var SK = window.SK, N = 0;
  var DIAS = SK.t('Domingo Lunes Martes Miércoles Jueves Viernes Sábado').split(' ');
  var CORTOS = SK.t('DOM LUN MAR MIÉ JUE VIE SÁB').split(' ');
  var MESES = SK.t('enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre').split(' ');
  var CLIMA_VIEJO = 2 * 3600 * 1000;

  // Lo que muestra un reloj, ya escrito. clima: { cond, temp, desc } o null.
  function datos(d, clima) {
    var dia = DIAS[d.getDay()], n = d.getDate(), mes = MESES[d.getMonth()];
    return {
      h: String(d.getHours()), m: ('0' + d.getMinutes()).slice(-2), n: n, dia: SK.idioma === 'es' ? dia.toLowerCase() : dia, corto: CORTOS[d.getDay()] + ' ' + n,
      fecha: SK.t('{0} de {1}', n, mes), larga: SK.t('{0}, {1} de {2}', dia, n, mes), clima: clima || null
    };
  }
  // El último clima que se vio; uno de hace horas no se muestra.
  function clima() {
    var c = null;
    try { c = JSON.parse(localStorage.getItem('sk.clima')); } catch (e) { c = null; }
    return c && c.ok && c.at && Date.now() - c.at < CLIMA_VIEJO ? c : null;
  }

  function svg(caja, w, h, dentro) { return '<svg viewBox="' + caja + '" width="' + w + '" height="' + h + '" aria-hidden="true" font-family="Inter, sans-serif">' + dentro + '</svg>'; }
  // max: lo que entra de ancho; si no entra, ajustar() le baja la letra.
  function texto(x, y, tam, peso, color, t, fin, max) {
    return '<text x="' + x + '" y="' + y + '" font-size="' + tam + '" font-weight="' + peso + '" fill="' + color + '"' + (fin ? ' text-anchor="' + fin + '"' : '') + (max ? ' data-max="' + max + '"' : '') + '>' + SK.esc(t) + '</text>';
  }
  function tramo(t, color, dx, dy) { return '<tspan fill="' + color + '"' + (dx ? ' dx="' + dx.toFixed(1) + '"' : '') + (dy ? ' dy="' + dy + '"' : '') + '>' + t + '</tspan>'; }
  function pildora(x, y, w, h, color) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + Math.min(w, h) / 2 + '" fill="' + color + '"/>'; }
  function icono(c, x, y, tam) { return SK.iconoClima(c.cond, tam).replace('<svg', '<svg x="' + x + '" y="' + y + '"'); }
  function grados(c) { return Math.round(c.temp) + '°'; }

  // Cifras gordas que se pisan: cada una lleva un borde del color del fondo. partes: [texto, color de la primera, color de la segunda].
  function gordas(x, y, tam, fondo, partes, fin, max) {
    var t = '';
    partes.forEach(function (p) {
      p[0].split('').forEach(function (c, i) { t += tramo(c, p[i + 1], t ? (c === ':' || t.slice(-9) === ':</tspan>' ? -.0335 : -.0905) * tam : 0); });
    });
    return '<text x="' + x + '" y="' + y + '" font-size="' + tam + '" font-family="Inter Reloj, Inter, sans-serif" font-weight="900" stroke="' + fondo + '" stroke-width="' + (tam * .075).toFixed(1) + '" stroke-linejoin="round" paint-order="stroke"' + (fin ? ' text-anchor="' + fin + '"' : '') + (max ? ' data-max="' + max + '"' : '') + '>' + t + '</text>';
  }
  function finas(x, y, tam, sep, sube, d, dos, min, fin) {
    return '<text x="' + x + '" y="' + y + '" font-size="' + tam + '" font-weight="500" letter-spacing="' + sep + '"' + (fin ? ' text-anchor="' + fin + '"' : '') + '>' +
      tramo(d.h, 'var(--primary)') + tramo(':', dos, 0, -sube) + tramo(d.m, min, 0, sube) + '</text>';
  }
  // La galleta: un círculo de 12 ondas.
  function galleta(cx, cy, r) {
    var p = [], i, a, q;
    for (i = 0; i < 180; i++) { a = i * Math.PI / 90; q = r * (.955 + .045 * Math.cos(12 * a)); p.push((cx + q * Math.sin(a)).toFixed(1) + ' ' + (cy - q * Math.cos(a)).toFixed(1)); }
    return 'M' + p.join('L') + 'z';
  }
  // Lo que queda debajo de la galleta se ve a través, en otro tono. bajo: [[x, y, w, h]].
  function conGalleta(cx, cy, r, color, bajo, fuera, lente) {
    var id = 'rg' + (++N), g = galleta(cx, cy, r);
    function todas(c) { return bajo.map(function (b) { return pildora(b[0], b[1], b[2], b[3], c); }).join(''); }
    return '<defs><clipPath id="' + id + '"><path d="' + g + '"/></clipPath></defs>' + todas(fuera) + '<path d="' + g + '" fill="' + color + '"/><g clip-path="url(#' + id + ')">' + todas(lente) + '</g>';
  }
  // La hora arriba y los minutos abajo, sobre la galleta.
  function cifrasGalleta(cx, y1, y2, tam, d) {
    var f = 'var(--on-primary-container)', a = 'var(--on-primary)', b = 'var(--reloj-tinta)';
    return gordas(cx, y1, tam, f, [[d.h, a, b]], 'middle') + gordas(cx, y2, tam, f, [[d.m, b, a]], 'middle');
  }

  // Los del widget de Inicio de la tablet (screens/inicio/reloj.js). a: 1 × 4, con 165 de alto y w de ancho; m: 2 × 2, 258 × 300; v: 2 × 1,
  // 123 × 300. El clima, si hay, va con la fecha: la hora no cambia de tamaño ni de lugar.
  function claro(x, y, tam, sep, color, t) { return '<text x="' + x + '" y="' + y + '" font-size="' + tam + '" font-weight="' + (tam > 110 || tam === 84 ? 400 : 500) + '" letter-spacing="' + sep + '" text-anchor="middle" fill="' + color + '">' + t + '</text>'; }
  function gordos(x, y1, y2, tam, d) {
    return gordas(x, y1, tam, 'var(--bg)', [[d.h, 'var(--primary)', 'var(--reloj-2)']], 'middle') + gordas(x, y2, tam, 'var(--bg)', [[d.m, 'var(--text)', 'var(--text-2)']], 'middle');
  }
  // Día, fecha y clima a la derecha, en 1 × 4.
  function alLado(x, d, color, gris) {
    return (d.clima ? texto(x, 66, 24, 600, color, d.dia, 'end') + texto(x, 91, 16, 400, gris, d.fecha, 'end') + texto(x, 125, 20, 500, gris, grados(d.clima), 'end') + icono(d.clima, x - 68, 107, 24) :
      texto(x, 80, 26, 600, color, d.dia, 'end') + texto(x, 107, 16, 400, gris, d.fecha, 'end'));
  }
  // Día y clima abajo, en 2 × 2.
  function abajo(i, f, y, d, color, gris) {
    return d.clima ? texto(i, y, 18, 600, color, d.dia + ' ' + d.n, '', f - i - 72) + icono(d.clima, f - 62, y - 19, 24) + texto(f, y, 19, 500, gris, grados(d.clima), 'end') : texto(129, y, 18, 600, color, d.dia + ' ' + d.n, 'middle');
  }
  // Lo mismo en 2 × 1. con y sin: las alturas de cada renglón.
  function angosto(d, con, sin, color, gris) {
    return d.clima ? texto(61.5, con, 17, 600, color, d.dia.slice(0, 3) + ' ' + d.n, 'middle') + icono(d.clima, 29, con + 20, 24) + texto(60, con + 39, 19, 500, gris, grados(d.clima)) :
      texto(61.5, sin, 17, 600, color, d.dia, 'middle', 100) + texto(61.5, sin + 40, 38, 600, gris, d.n, 'middle');
  }
  var P = 'var(--primary)', T = 'var(--text)', T3 = 'var(--text-3)', PC = 'var(--primary-container)', OPC = 'var(--on-primary-container)', OP = 'var(--on-primary)';
  var A = {
    clasico: {
      a: function (d, w) { return finas(12, 141, 132, -4.4, 9.8, d, T3, T).replace('font-weight="500"', 'font-weight="400"') + alLado(w - 18, d, P, T3); },
      m: function (d) { return claro(129, 127, 136, -4.1, P, d.h) + claro(129, 241, 136, -4.1, T, d.m) + abajo(22, 236, 286, d, P, T3); },
      v: function (d) { return claro(61.5, 88, 84, -2.5, P, d.h) + claro(61.5, 162, 84, -2.5, T, d.m) + angosto(d, 238, 232, P, T3); }
    },
    gordo: {
      a: function (d, w) { return gordas(16, 139, 126, 'var(--bg)', [[d.h, P, 'var(--reloj-2)'], [':', T3], [d.m, T, 'var(--text-2)']]) + alLado(w - 18, d, P, T3); },
      m: function (d) { return gordos(129, 136, 248, 148, d) + abajo(24, 234, 292, d, P, T3); },
      v: function (d) { return gordos(61.5, 94, 164, 92, d) + angosto(d, 238, 232, P, T3); }
    },
    pildora: {
      a: function (d, w) { return pildora(0, 0, w, 165, PC) + finas(44, 119, 106, -4, 8, d, 'var(--reloj-2)', T) + alLado(w - 50, d, OPC, OPC); },
      m: function (d) {
        var dia = d.dia.slice(0, 3), c = d.clima;
        return pildora(0, 0, 258, 144, PC) + pildora(0, 156, 258, 144, P) + claro(96, 109, 104, -3.1, P, d.h) + claro(96, 265, 104, -3.1, OP, d.m) +
          (c ? icono(c, 181, 42, 30) + texto(196, 102, 22, 600, OPC, grados(c), 'middle') + texto(196, 220, 20, 600, OP, dia, 'middle') + texto(196, 254, 32, 600, OP, d.n, 'middle') :
            texto(200, 82, 24, 600, OPC, dia, 'middle') + texto(200, 242, 38, 600, OP, d.n, 'middle'));
      },
      v: function (d) { return pildora(0, 0, 123, 300, PC) + claro(61.5, 96, 66, -2, P, d.h) + claro(61.5, 160, 66, -2, T, d.m) + angosto(d, 212, 216, OPC, OPC); }
    },
    galleta: {
      a: function (d, w) {
        var m = w / 2, lado = m - 38, c = d.clima;
        return conGalleta(m, 82.5, 82.5, OPC, [[0, 28, lado, 109], [w - lado, 28, lado, 109]], PC, 'var(--reloj-lente)') + cifrasGalleta(m, 80, 143, 78, d) +
          (c ? icono(c, 30, 61, 38) + texto(80, 78, 28, 600, OPC, grados(c)) + texto(80, 104, 15, 400, OPC, c.desc || '', '', m - 168) + texto(m + 100, 78, 26, 600, OPC, d.dia) + texto(m + 100, 104, 16, 400, OPC, d.fecha, '', m - 116) :
            texto(m / 2 - 37, 92, 28, 600, OPC, d.dia, 'middle', m - 130) + texto(m + 100, 89, 17, 500, OPC, d.fecha, '', m - 116));
      },
      m: function (d) { return conGalleta(129, 118, 118, OPC, [[14, 204, 230, 96]], PC, 'var(--reloj-lente)') + cifrasGalleta(129, 114, 204, 112, d) + abajo(44, 216, 276, d, OPC, OPC); },
      v: function (d) {
        var c = d.clima;
        return conGalleta(61.5, 61.5, 61.5, OPC, [[7, 76, 109, 224]], PC, 'var(--reloj-lente)') + cifrasGalleta(61.5, 59, 107, 58, d) +
          (c ? texto(61.5, 168, 17, 600, OPC, d.dia, 'middle', 90) + texto(61.5, 208, 38, 600, OPC, d.n, 'middle') + icono(c, 29, 236, 24) + texto(60, 255, 19, 500, OPC, grados(c)) :
            texto(61.5, 186, 19, 600, OPC, d.dia, 'middle', 90) + texto(61.5, 240, 52, 600, OPC, d.n, 'middle'));
      }
    }
  };
  var CAJA = { m: '258 300', v: '123 300' };

  // Los del celular, con sus propias proporciones para que el día y la fecha se lean: a, 1 × 4, con 87 de alto y w de ancho; m, 2 × 2,
  // 174 × 182. En uno angosto, el día va corto y sin la fecha.
  function corto(d) { return d.dia.slice(0, 3) + ' ' + d.n; }
  function alLadoC(x, w, d, color, gris) {
    var c = d.clima, chico = w < 345;
    return texto(x, chico ? (c ? 38 : 50) : c ? 29 : 40, 16, 600, color, chico ? corto(d) : d.dia, 'end') + (chico ? '' : texto(x, c ? 48 : 60, 13, 400, gris, d.fecha, 'end', w - 244)) +
      (c ? icono(c, x - 52, chico ? 48 : 56, 18) + texto(x, chico ? 63 : 71, 15, 400, gris, grados(c), 'end') : '');
  }
  function abajoC(d, color, gris) {
    return d.clima ? texto(80, 172, 14, 600, color, corto(d), 'end') + icono(d.clima, 88, 158, 18) + texto(111, 172, 14, 400, gris, grados(d.clima)) : texto(87, 172, 14, 600, color, corto(d), 'middle');
  }
  var ANGOSTO = { gordo: 300, clasico: 288, pildora: 262, galleta: 262 };   // con menos ancho que este, se achica entero
  var B = {
    clasico: {
      a: function (d, w) { return finas(4, 69, 72, -2.4, 5.4, d, T3, T).replace('font-weight="500"', 'font-weight="400"') + alLadoC(w - 12, w, d, P, T3); },
      m: function (d) { return claro(87, 68, 84, -2.5, P, d.h) + claro(87, 142, 84, -2.5, T, d.m) + abajoC(d, P, T3); }
    },
    gordo: {
      a: function (d, w) { return gordas(6, 70, 76, 'var(--bg)', [[d.h, P, 'var(--reloj-2)'], [':', T3], [d.m, T, 'var(--text-2)']]) + alLadoC(w - 12, w, d, P, T3); },
      m: function (d) { return gordos(87, 72, 142, 88, d) + abajoC(d, P, T3); }
    },
    pildora: {
      a: function (d, w) { return pildora(0, 0, w, 87, PC) + finas(26, 62, 54, -2, 4, d, 'var(--reloj-2)', T) + alLadoC(w - 28, w, d, OPC, OPC); },
      m: function (d) {
        var dia = d.dia.slice(0, 3), c = d.clima;
        return pildora(0, 0, 174, 87, PC) + pildora(0, 95, 174, 87, P) + claro(66, 66, 62, -1.8, P, d.h) + claro(66, 161, 62, -1.8, OP, d.m) +
          (c ? icono(c, 122, 20, 24) + texto(134, 66, 15, 600, OPC, grados(c), 'middle') : '') + texto(132, 132, 14, 600, OP, dia, 'middle') + texto(132, 156, 22, 600, OP, d.n, 'middle');
      }
    },
    galleta: {
      a: function (d, w) {
        var m = w / 2, lado = m - 20, c = d.clima, chico = w < 320;
        return conGalleta(m, 43.5, 43.5, OPC, [[0, 14, lado, 59], [w - lado, 14, lado, 59]], PC, 'var(--reloj-lente)') + cifrasGalleta(m, 42, 75, 41, d) +
          (c ? icono(c, 16, 31, 24) + texto(46, 50, 17, 600, OPC, grados(c)) : texto((m - 43) / 2, 50, 16, 600, OPC, chico ? d.dia.slice(0, 3) : d.dia, 'middle', m - 70)) +
          (chico ? texto(m + 52, 49, 16, 600, OPC, c ? corto(d) : d.n) : c ? texto(m + 54, 41, 16, 600, OPC, d.dia, '', m - 70) + texto(m + 54, 59, 13, 400, OPC, d.fecha, '', m - 70) : texto(m + 54, 48, 14, 500, OPC, d.fecha, '', m - 70));
      },
      m: function (d) { return conGalleta(87, 76, 76, OPC, [[8, 132, 158, 50]], PC, 'var(--reloj-lente)') + cifrasGalleta(87, 73.5, 131, 72, d) + abajoC(d, OPC, OPC); }
    }
  };

  // 1 × 2, en la tablet y en el celular (c): 165 u 87 de alto y w de ancho. Con clima, el día va corto.
  function debajo(d, m, y, c) {
    var t = c ? 14 : 20;
    return d.clima ? texto(m - (c ? 13.4 : 19), y, t, 600, P, corto(d), 'end') + icono(d.clima, m + (c ? 3.2 : 5.5), y - (c ? 14.4 : 19.2), c ? 18 : 24) + texto(m + (c ? 25.5 : 35.5), y, t, 500, T3, grados(d.clima)) :
      texto(m, y, t, 600, P, d.dia + ' ' + d.n, 'middle');
  }
  function hasta(max, w) { return +Math.min(max, w).toFixed(1); }
  var DOS = {
    clasico: function (d, w, c) {
      var t = hasta(c ? 60 : 102, w * .36);
      return finas(w / 2, c ? 52 : 99, t, (-t / 30).toFixed(1), +(t * .075).toFixed(1), d, T3, T, 'middle').replace('font-weight="500"', 'font-weight="400"') + debajo(d, w / 2, c ? 77 : 144, c);
    },
    gordo: function (d, w, c) {
      return gordas(w / 2, c ? 54 : 103, hasta(c ? 60 : 106, w * .345), 'var(--bg)', [[d.h, P, 'var(--reloj-2)'], [':', T3], [d.m, T, 'var(--text-2)']], 'middle') + debajo(d, w / 2, c ? 78 : 146, c);
    },
    pildora: function (d, w, c) {
      var s = c ? 4 : 8, a = (w - s) / 2, h = c ? 87 : 165, x = a / 2, x2 = w - a / 2, t = c ? 46 : 86, y = c ? 52 : 101, t2 = c ? 13 : 18, y2 = c ? 71 : 134;
      function cifra(x, color, n) { return claro(x, y, t, c ? -1.4 : -2.6, color, n); }
      return pildora(0, 0, a, h, PC) + pildora(w - a, 0, a, h, P) + cifra(x, P, d.h) + cifra(x2, OP, d.m) +
        (d.clima ? icono(d.clima, x - (c ? 22 : 30), y2 - (c ? 13 : 18), c ? 16 : 22) + texto(x - (c ? 2 : 3), y2, t2, 600, OPC, grados(d.clima)) : texto(x, y2, t2, 600, OPC, d.dia.slice(0, 3), 'middle')) +
        texto(x2, y2, t2, 600, OP, d.clima ? corto(d) : d.n, 'middle');
    },
    galleta: function (d, w, c) {
      var r = c ? 43.5 : 82.5, x = (w + (c ? 88 : 164)) / 2, t = c ? 15 : hasta(23, (w - 196) / 3.05), libre = w - (c ? 104 : 196);   // libre: lo que entra en la franja, al lado de la galleta
      return conGalleta(r, r, r, OPC, [[r, c ? 14 : 28, w - r, c ? 59 : 109]], PC, 'var(--reloj-lente)') + (c ? cifrasGalleta(r, 42, 75, 41, d) : cifrasGalleta(r, 80, 143, 78, d)) +
        (d.clima ? texto(x, c ? 39 : 77, t, 600, OPC, corto(d), 'middle', libre) + icono(d.clima, +(x - t * 1.45).toFixed(1), c ? 46 : 89, +(t * 1.2).toFixed(1)) + texto(x, c ? 60.5 : 110, t, 500, OPC, grados(d.clima)) :
          texto(x, c ? 40 : 78, t, 600, OPC, d.dia.slice(0, 3), 'middle', libre) + texto(x, c ? 63 : 116, c ? 22 : 36, 600, OPC, d.n, 'middle'));
    }
  };

  function climaS(d, y) {
    var c = d.clima;
    return c ? '<g data-centro="640">' + icono(c, 543, y - 21, 26) + texto(580, y, 24, 400, 'var(--text-3)', grados(c) + (c.desc ? ' · ' + c.desc : '')) + '</g>' : '';
  }
  var S = {
    gordo: function (d, chico) {
      return texto(640, 161, 26, 400, 'var(--text-3)', d.larga, 'middle') +
        gordas(640, 531, 440, 'var(--bg-suspension)', [[d.h, 'var(--primary)', 'var(--reloj-2)'], [':', 'var(--primary-tenue)'], [d.m, 'var(--text-ico)', 'var(--reloj-gris)']], 'middle', chico ? 1050 : 1160) + climaS(d, 618);
    },
    pildora: function (d) {
      return texto(640, 198, 26, 400, 'var(--text-3)', d.larga, 'middle') + finas(634, 486, 340, -14, 26, d, 'var(--primary-tenue)', 'var(--text-ico)', 'middle') + climaS(d, 570);
    },
    galleta: function (d, chico) {
      var c = 'var(--text-ico)', g = 'var(--text-3)', n = 'var(--reloj-noche)', t = chico ? 30 : 24;
      return conGalleta(640, 352, 322, n, [[40, 252, 360, 200], [880, 252, 360, 200]], 'var(--reloj-noche-2)', 'var(--primary-container)') +
        gordas(640, 339, 275, n, [[d.h, 'var(--primary)', 'var(--reloj-2)']], 'middle') + gordas(640, 565, 275, n, [[d.m, c, 'var(--reloj-gris)']], 'middle') +
        (d.clima ? icono(d.clima, 80, 310, 52) + texto(144, 354, 54, 600, c, grados(d.clima)) + texto(82, 400, t, 400, g, d.clima.desc || '', '', 236) + texto(1204, 354, 44, 600, c, d.dia, 'end') + texto(1204, 400, t, 400, g, d.fecha, 'end', 236) :
          texto(82, 367, 44, 600, c, d.dia, '', 236) + texto(1204, 362, t + 2, 400, g, d.fecha, 'end', 236));
    }
  };
  var RECORTE_S = { gordo: '100 130 1080 500', pildora: '200 165 880 420', galleta: '30 25 1220 655' };

  // Con el SVG ya en la página: lo que no entra se achica, y el clima de la suspensión queda centrado. Oculto mide 0 y no se toca.
  // La fuente de las cifras gordas se pide recién al dibujarlas: cuando llega, se mide de nuevo.
  var CIFRAS = '900 10px "Inter Reloj"';
  function ajustar(caja) {
    if (document.fonts && caja.querySelector('[font-weight="900"]') && !document.fonts.check(CIFRAS, '0')) document.fonts.load(CIFRAS, '0').then(function (l) { if (l.length) medir(caja); }, function () { /* queda con la de siempre */ });
    medir(caja);
  }
  function medir(caja) {
    [].forEach.call(caja.querySelectorAll('[data-max]'), function (t) {
      var tam = t.getAttribute('data-tam') || t.getAttribute('font-size'), max = +t.getAttribute('data-max'), w;
      t.setAttribute('data-tam', tam);
      t.setAttribute('font-size', tam);
      w = t.getBBox().width;
      if (w > max) t.setAttribute('font-size', (tam * max / w).toFixed(1));
    });
    [].forEach.call(caja.querySelectorAll('[data-centro]'), function (g) {
      var w = g.lastChild.getComputedTextLength();
      if (w) g.setAttribute('transform', 'translate(' + (g.getAttribute('data-centro') - 543 - (37 + w) / 2).toFixed(1) + ' 0)');
    });
  }
  SK.relojes = {
    datos: datos, clima: clima, ajustar: ajustar, svg: svg, texto: texto, tramo: tramo, gordas: gordas, finas: finas, pildora: pildora, conGalleta: conGalleta, cifrasGalleta: cifrasGalleta,
    galleta: galleta,   // el contorno, también para las fotos
    // En 1 × 2, con menos de 255 de ancho (164 en el celular) se achica entero.
    widget: function (k, z, d, w) { if (z === 'h') { w = Math.max(w, 255); return svg('0 0 ' + w + ' 165', '100%', '100%', DOS[k](d, w, false)); } return svg('0 0 ' + (CAJA[z] || w + ' 165'), '100%', '100%', A[k][z](d, w)); },
    celular: function (k, z, d, w) { w = Math.max(w, z === 'h' ? 164 : ANGOSTO[k]); if (z === 'h') return svg('0 0 ' + w + ' 87', '100%', '100%', DOS[k](d, w, true)); return svg('0 0 ' + (z === 'm' ? '174 182' : w + ' 87'), '100%', '100%', B[k][z](d, w)); },
    S: function (k, d, chico) { return svg(chico ? RECORTE_S[k] : '0 0 1280 800', '100%', '100%', S[k](d, chico)); }
  };
})();
