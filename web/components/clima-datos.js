// Clima de Inicio: de los datos de /api/weather a lo que se muestra (familia, texto, frase y barras).
// Son funciones puras, sin DOM: las prueba test/test-clima.js. El dibujo está en screens/inicio/inicio.js.
// d = { temp, codigo, dia, hora, city, horas: [{ h, t, c, d }] (las próximas 12), dias: [{ max, min, c }] (hoy y mañana) }.
(function () {
  'use strict';
  var SK = typeof window !== 'undefined' ? window.SK : { t: function (s) { var a = arguments; return s.replace(/\{(\d)\}/g, function (x, n) { return String(a[+n + 1]); }); } };   // en las pruebas, español
  var NIEVE = { 71: 1, 73: 1, 75: 1, 77: 1, 85: 1, 86: 1 };

  // Código WMO → { familia, texto }. Hay cuatro dibujos: nieve y tormenta usan el de lluvia.
  function wmo(c, dia) {
    if (c === 0 || c === 1) return { familia: dia ? 'sol' : 'luna', texto: SK.t('Despejado') };
    if (c === 2) return { familia: 'nube', texto: SK.t('Algo nublado') };
    if (c === 45 || c === 48) return { familia: 'nube', texto: SK.t('Niebla') };
    if (c >= 51 && c <= 57) return { familia: 'lluvia', texto: SK.t('Llovizna') };
    if (NIEVE[c]) return { familia: 'lluvia', texto: SK.t('Nieve') };
    if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return { familia: 'lluvia', texto: SK.t('Lluvia') };
    if (c >= 95) return { familia: 'lluvia', texto: SK.t('Tormenta') };
    return { familia: 'nube', texto: SK.t('Nublado') };
  }
  function llueve(c) { return wmo(c, 1).familia === 'lluvia'; }
  function aLas(h) { return h === 1 ? SK.t('la 1') : SK.t('las {0}', SK.idioma === 'en' ? ('0' + h).slice(-2) : h); }

  // La primera regla que se cumple, con las próximas 10 horas.
  function frase(d) {
    var l = d.horas.slice(0, 10), ahora = llueve(d.codigo), i, dia, est, min = d.temp, max = d.temp, baja = null;
    for (i = 0; i < l.length; i++) {
      if (llueve(l[i].c) !== ahora) {
        if (ahora) return SK.t(NIEVE[d.codigo] ? 'Para de nevar a {0}' : 'Para de llover a {0}', aLas(l[i].h));
        return SK.t(NIEVE[l[i].c] ? 'Nieva desde {0}' : 'Llueve desde {0}', aLas(l[i].h));
      }
      if (!baja && d.temp - l[i].t >= 5) baja = l[i];
      min = Math.min(min, l[i].t);
      max = Math.max(max, l[i].t);
    }
    if (ahora) return NIEVE[d.codigo] ? SK.t('Sigue la nieve') : SK.t('Sigue la lluvia');
    if (!d.dia) {
      // De madrugada, el próximo día es el que ya empezó.
      dia = d.dias[d.hora < 12 ? 0 : 1];
      est = wmo(dia.c, 1);
      if (est.familia === 'sol') return d.hora < 12 ? SK.t('Hoy, sol y {0}°', dia.max) : SK.t('Mañana, sol y {0}°', dia.max);
      return d.hora < 12 ? SK.t('Hoy, {0} y {1}°', est.texto.toLowerCase(), dia.max) : SK.t('Mañana, {0} y {1}°', est.texto.toLowerCase(), dia.max);
    }
    if (baja) return baja.d ? SK.t('Baja a {0}°', min) : SK.t('Refresca a la noche');
    if (max - d.temp >= 5) return SK.t('Sube hasta {0}°', max);
    return SK.t('Sin cambios por ahora');
  }

  // Siete barras: "Ahora" y seis más, cada 2 horas. alto: de .47 a 1, la más alta.
  function barras(d) {
    var l = [{ hora: SK.t('Ahora'), t: d.temp, familia: wmo(d.codigo, d.dia).familia }], i, x, ts, min, max;
    for (i = 1; i < d.horas.length && i < 12; i += 2) {
      x = d.horas[i];
      l.push({ hora: SK.t('{0} h', ('0' + x.h).slice(-2)), t: x.t, familia: wmo(x.c, x.d).familia });
    }
    ts = l.map(function (b) { return b.t; });
    min = Math.min.apply(null, ts); max = Math.max.apply(null, ts);
    l.forEach(function (b) { b.alto = Math.round(56 + (b.t - min) / Math.max(max - min, 4) * 64) / 120; });
    return l;
  }

  // Todo lo que se ve. null si faltan datos (respuesta guardada por una versión anterior).
  function vista(d) {
    var a;
    if (!d || !d.horas || !d.dias || d.dias.length < 2 || typeof d.codigo !== 'number') return null;
    a = wmo(d.codigo, d.dia);
    return { temp: d.temp + '°', familia: a.familia, texto: a.texto, frase: frase(d), corto: a.texto + ' · ' + d.dias[0].max + '° / ' + d.dias[0].min + '°',
      ciudad: d.city || '', extremos: SK.t('Máx {0}° · Mín {1}°', d.dias[0].max, d.dias[0].min), barras: barras(d) };
  }

  var D = { wmo: wmo, frase: frase, barras: barras, vista: vista };
  if (typeof module !== 'undefined' && module.exports) module.exports = D;
  else SK.climaDatos = D;
})();
