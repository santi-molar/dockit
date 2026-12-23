// Los estilos del reloj que se eligen en la PC (/pc, Personalización): Gordo, Píldora y Galleta, en SVG. El Clásico es el de siempre
// (components/barra-lateral.js y screens/suspension) y no pasa por acá. Tres formas: H, el grande de Inicio (618 × 132);
// V, el de la barra lateral (80 × 130); S, el de la suspensión (1280 × 800). Los colores salen del tema. La página de la PC usa los mismos.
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

  var H = {
    gordo: function (d) {
      return gordas(2, 121, 158, 'var(--bg)', [[d.h, 'var(--primary)', 'var(--reloj-2)'], [':', 'var(--text-3)'], [d.m, 'var(--text)', 'var(--text-2)']], '', 434) +
        texto(580, d.clima ? 56 : 82, 26, 600, 'var(--primary)', d.dia + ' ' + d.n, 'end', 126) +
        (d.clima ? texto(580, 99, 26, 500, 'var(--text-3)', grados(d.clima), 'end') + icono(d.clima, 493, 74, 32) : '');
    },
    pildora: function (d) {
      var c = 'var(--on-primary-container)';
      return pildora(0, 0, 618, 132, 'var(--primary-container)') + finas(46, 103, 104, -4, 8, d, 'var(--reloj-2)', 'var(--text)') + texto(570, 62, 26, 600, c, d.dia, 'end') + texto(570, 92, 18, 400, c, d.fecha, 'end');
    },
    galleta: function (d) {
      var c = 'var(--on-primary-container)', izq, corta = d.clima && (d.clima.desc || '').length < 13;
      if (!d.clima) izq = texto(40, 75, 24, 600, c, d.dia, '', 200);   // sin clima, el día de un lado y la fecha del otro
      else izq = icono(d.clima, 31, 49, 34) + (corta ? texto(78, 75, 27, 600, c, grados(d.clima)) + texto(136, 73, 17, 400, c, d.clima.desc || '', '', 104) :
        texto(78, 63, 27, 600, c, grados(d.clima)) + texto(78, 88, 17, 400, c, d.clima.desc, '', 160));
      return conGalleta(309, 66, 66, c, [[0, 22, 272, 88], [346, 22, 272, 88]], 'var(--primary-container)', 'var(--reloj-lente)') + cifrasGalleta(309, 64, 114, 62, d) + izq +
        (d.clima ? texto(392, 61, 24, 600, c, d.dia) + texto(392, 87, 17, 400, c, d.fecha, '', 196) : texto(392, 73, 20, 500, c, d.fecha, '', 196));
    }
  };
  // En el celular va sin la fecha y más chico: se recorta el dibujo.
  var V = {
    gordo: function (d, chico) {
      return gordas(40, 47.8, 38, 'var(--bg)', [[d.h, 'var(--primary)', 'var(--reloj-2)']], 'middle') + gordas(40, 87.8, 38, 'var(--bg)', [[d.m, 'var(--text)', 'var(--text-2)']], 'middle') + (chico ? '' : dia(d, 'var(--text-3)'));
    },
    pildora: function (d, chico) {
      function n(y, t, c) { return '<text x="40" y="' + y + '" font-size="38" font-weight="500" letter-spacing="-1" text-anchor="middle" fill="' + c + '">' + t + '</text>'; }
      return pildora(6, 0, 68, chico ? 108 : 130, 'var(--primary-container)') + n(47.8, d.h, 'var(--primary)') + n(87.8, d.m, 'var(--text)') + (chico ? '' : dia(d, 'var(--on-primary-container)'));
    },
    galleta: function (d, chico) {
      return conGalleta(40, 50, 40, 'var(--on-primary-container)', chico ? [] : [[6, 76, 68, 50]], 'var(--primary-container)', 'var(--reloj-lente)') + cifrasGalleta(40, 47.2, 77, 34, d) + (chico ? '' : dia(d, 'var(--on-primary-container)'));
    }
  };
  var RECORTE = { gordo: '6 12 68 84', pildora: '0 0 80 108', galleta: '0 10 80 80' };
  function dia(d, color) { return '<text x="40" y="113.4" font-size="12" font-weight="600" letter-spacing="1" text-anchor="middle" fill="' + color + '">' + d.corto + '</text>'; }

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
    datos: datos, clima: clima, ajustar: ajustar, svg: svg, texto: texto, tramo: tramo, gordas: gordas, finas: finas, pildora: pildora, conGalleta: conGalleta, cifrasGalleta: cifrasGalleta, climaS: climaS,
    H: function (k, d) { return svg('0 0 618 132', '100%', '100%', H[k](d)); },
    V: function (k, d, chico) { return svg(chico ? RECORTE[k] : '0 0 80 130', '100%', '100%', V[k](d, chico)); },
    S: function (k, d, chico) { return svg(chico ? RECORTE_S[k] : '0 0 1280 800', '100%', '100%', S[k](d, chico)); }
  };
})();
