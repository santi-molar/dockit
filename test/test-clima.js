'use strict';
// Pruebas de web/components/clima-datos.js (mapa WMO, frase y barras) y de /api/weather con Open-Meteo simulado.
var fs = require('fs'), os = require('os'), path = require('path');
var C = require('../web/components/clima-datos.js');
var pass = 0, fail = 0;
function t(n, c) { if (c) { pass++; console.log('  OK   ' + n); } else { fail++; console.log('  FALLA ' + n); } }
function es(n, a, b) { t(n + (a === b ? '' : ' (dio "' + a + '", se esperaba "' + b + '")'), a === b); }

// Doce horas desde la siguiente a `hora`: temperatura y código fijos, con cambios por hora del día; noche de 20 a 6.
function datos(o) {
  var hora = o.hora == null ? 14 : o.hora, horas = [], i, h, x;
  for (i = 1; i <= 12; i++) {
    h = (hora + i) % 24; x = (o.en || {})[h] || {};
    horas.push({ h: h, t: x.t == null ? o.temp : x.t, c: x.c == null ? (o.luego == null ? o.codigo : o.luego) : x.c, d: h >= 7 && h < 20 ? 1 : 0 });
  }
  return { temp: o.temp, codigo: o.codigo, dia: hora >= 7 && hora < 20 ? 1 : 0, hora: hora, city: 'Rosario', horas: horas,
    dias: o.dias || [{ max: 24, min: 12, c: 3 }, { max: 27, min: 15, c: 0 }] };
}

console.log('Mapa WMO');
[[[0, 1], 'Despejado', 'sol'], [[2], 'Algo nublado', 'nube'], [[3], 'Nublado', 'nube'], [[45, 48], 'Niebla', 'nube'], [[51, 53, 55, 56, 57], 'Llovizna', 'lluvia'],
  [[61, 63, 65, 66, 67, 80, 81, 82], 'Lluvia', 'lluvia'], [[71, 73, 75, 77, 85, 86], 'Nieve', 'lluvia'], [[95, 96, 99], 'Tormenta', 'lluvia']].forEach(function (f) {
  t(f[1], f[0].every(function (c) { var w = C.wmo(c, 1); return w.texto === f[1] && w.familia === f[2]; }));
});
es('despejado de noche es luna', C.wmo(1, 0).familia, 'luna');

console.log('Las siete frases, en orden');
es('1. para de llover', C.frase(datos({ temp: 17, codigo: 61, en: { 22: { c: 3 }, 23: { c: 3 } } })), 'Para de llover a las 22');
es('1. a la 1, en singular', C.frase(datos({ temp: 17, codigo: 61, hora: 20, en: { 1: { c: 3 } } })), 'Para de llover a la 1');
es('1. nieve', C.frase(datos({ temp: -2, codigo: 73, en: { 18: { c: 2 } } })), 'Para de nevar a las 18');
es('2. sigue la lluvia', C.frase(datos({ temp: 17, codigo: 95, luego: 61 })), 'Sigue la lluvia');
es('2. sigue la nieve', C.frase(datos({ temp: -2, codigo: 71 })), 'Sigue la nieve');
es('3. llueve desde', C.frase(datos({ temp: 21, codigo: 3, en: { 20: { c: 80 } } })), 'Llueve desde las 20');
es('3. nieva desde', C.frase(datos({ temp: 1, codigo: 3, en: { 20: { c: 85 } } })), 'Nieva desde las 20');
es('3. gana a la noche y a la baja', C.frase(datos({ temp: 21, codigo: 0, hora: 21, en: { 22: { t: 10 }, 2: { c: 61 } } })), 'Llueve desde las 2');
es('4. de noche, mañana', C.frase(datos({ temp: 19, codigo: 0, hora: 22 })), 'Mañana, sol y 27°');
es('4. de madrugada, hoy', C.frase(datos({ temp: 19, codigo: 0, hora: 3 })), 'Hoy, nublado y 24°');
es('4. a las 0 ya es hoy', C.frase(datos({ temp: 19, codigo: 0, hora: 0 })), 'Hoy, nublado y 24°');
es('5. refresca a la noche', C.frase(datos({ temp: 29, codigo: 0, en: { 20: { t: 24 }, 22: { t: 21 } } })), 'Refresca a la noche');
es('5. baja de día', C.frase(datos({ temp: 20, codigo: 3, en: { 17: { t: 15 } } })), 'Baja a 15°');
es('5. 4° no alcanzan', C.frase(datos({ temp: 20, codigo: 3, en: { 17: { t: 16 } } })), 'Sin cambios por ahora');
es('6. sube', C.frase(datos({ temp: 18, codigo: 0, hora: 9, en: { 15: { t: 29 } } })), 'Sube hasta 29°');
es('7. sin cambios', C.frase(datos({ temp: 20, codigo: 3 })), 'Sin cambios por ahora');

console.log('Barras');
var b = C.barras(datos({ temp: 29, codigo: 0, hora: 16, en: { 18: { t: 28 }, 20: { t: 24 }, 22: { t: 21 }, 0: { t: 20 }, 2: { t: 19 } } }));
es('las del frame 21', b.map(function (x) { return x.hora + ' ' + Math.round(x.alto * 120); }).join(', '), 'Ahora 120, 18 h 114, 20 h 88, 22 h 69, 00 h 62, 02 h 56, 04 h ' + Math.round(b[6].alto * 120));
es('son 7, hasta 12 horas', b.length, 7);
es('una diferencia de 1° no se exagera', C.barras(datos({ temp: 20, codigo: 0, en: { 16: { t: 21 } } }))[1].alto, 72 / 120);
es('bajo cero', C.barras(datos({ temp: -12, codigo: 71, en: { 16: { t: -4 } } })).map(function (x) { return Math.round(x.alto * 120); }).join(), '56,120,56,56,56,56,56');
es('todo igual: 56', C.barras(datos({ temp: 5, codigo: 3 }))[0].alto, 56 / 120);

console.log('Vista');
var v = C.vista(datos({ temp: -12, codigo: 71 }));
t('temperatura, texto y detalle', v.temp === '-12°' && v.texto === 'Nieve' && v.ciudad === 'Rosario' && v.extremos === 'Máx 24° · Mín 12°');
t('datos de una versión anterior: null', C.vista({ ok: true, temp: 20, hourly: [] }) === null && C.vista(null) === null);
t('con un solo día: null', C.vista(datos({ temp: 5, codigo: 0, hora: 22, dias: [{ max: 9, min: 1, c: 0 }] })) === null);

// /api/weather: se reemplaza fetch, no sale a internet.
// Íconos de Suspensión y del celular (components/clima.js): fill y stroke tienen que ser colores.
(function () {
  var win = { SK: {} }, malos = [];
  require('vm').runInNewContext(require('fs').readFileSync(require('path').join(__dirname, '../web/components/clima.js'), 'utf8'), { window: win });
  ['clear', 'clear-night', 'partly', 'partly-night', 'cloud', 'rain', 'snow', 'storm', 'fog'].forEach(function (c) {
    (win.SK.iconoClima(c, 48).match(/(fill|stroke)="[^"]*"/g) || []).forEach(function (x) { if (!/="(#[0-9a-f]{6}|none|currentColor)"$/.test(x)) malos.push(c + ' ' + x.slice(0, 30)); });
  });
  t('íconos del clima: todos los colores son válidos ' + malos.join(', '), !malos.length);
})();

async function servidor() {
  console.log('Servidor: /api/weather');
  var S = require('../server/modules/sistema/index.js'), real = global.fetch, ahoraReal = Date.now;
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-clima-')), url = '', pedidos = 0, caido = false, salto = 0, donde = { lat: -32.95, lon: -60.64, ciudad: 'Rosario' };
  var times = [], temps = [], codes = [], days = [], i;
  for (i = 0; i < 48; i++) {
    times.push('2026-12-' + (i < 24 ? '15' : '16') + 'T' + ('0' + i % 24).slice(-2) + ':00');
    temps.push(i + 0.4); codes.push(i === 22 ? 61 : 0); days.push(i % 24 > 6 && i % 24 < 20 ? 1 : 0);
  }
  var om = { current: { time: '2026-12-15T16:45', temperature_2m: -0.4, weather_code: 0, is_day: 1 }, hourly: { time: times, temperature_2m: temps, weather_code: codes, is_day: days },
    daily: { temperature_2m_max: [29.4, 26.6], temperature_2m_min: [15.2, 13], weather_code: [0, 3] } };
  function pedir(ruta) {
    return new Promise(function (ok) { var st; ruta({}, { writeHead: function (s) { st = s; }, end: function (x) { ok({ s: st, d: JSON.parse(String(x)) }); }, setHeader: function () { } }); });
  }
  global.fetch = async function (u) { url = u; pedidos++; if (caido) throw new Error('sin red'); return { ok: true, json: async function () { return om; } }; };
  Date.now = function () { return ahoraReal() + salto; };
  try {
    var m = S.crear({ log: function () { }, ajustes: { get: function () { return {}; } }, config: { get: function () { return { clima: donde }; }, version: function () { return 1; } }, spotify: {}, cfg: { DATOS: os.tmpdir(), PUERTO: 0, APPS: dir } }), ruta = m.rutas['GET /api/weather'], r;
    caido = true; r = await pedir(ruta);
    t('Open-Meteo caído y sin datos: 503', r.s === 503);
    caido = false; r = await pedir(ruta);
    t('pide lo necesario con timezone=auto', /forecast_days=2/.test(url) && /timezone=auto/.test(url) && /is_day/.test(url));
    t('las próximas 12 horas, desde la siguiente', r.d.hora === 16 && r.d.horas.length === 12 && r.d.horas[0].h === 17 && r.d.horas[7].h === 0 && r.d.horas[5].c === 61);
    t('hoy y mañana', r.d.dias[0].max === 29 && r.d.dias[1].max === 27 && r.d.dias[1].c === 3);
    t('Suspensión y el celular siguen teniendo lo suyo', r.d.cond === 'clear' && r.d.desc && r.d.max === 29 && r.d.min === 15);
    donde = null; r = await pedir(ruta); t('sin ubicación elegida: 503 weather_not_configured', r.s === 503 && r.d.error === 'weather_not_configured');
    donde = { lat: 1, lon: 2, ciudad: 'Otra' }; i = pedidos; r = await pedir(ruta); t('otra ubicación: se pide de nuevo', pedidos === i + 1 && /latitude=1&longitude=2/.test(url) && r.d.city === 'Otra');
    es('-0,4° se muestra 0°', C.vista(r.d).temp, '0°');
    var bueno = JSON.stringify(om), romper = [['máxima nula', function (o) { o.daily.temperature_2m_max[1] = null; }], ['sin daily', function (o) { delete o.daily; }],
      ['código nulo en una hora', function (o) { o.hourly.weather_code[20] = null; }], ['temperatura nula en una hora', function (o) { o.hourly.temperature_2m[19] = null; }],
      ['sin hourly', function (o) { delete o.hourly; }], ['sin código actual', function (o) { o.current.weather_code = null; }]], n;
    for (n = 0; n < romper.length; n++) {
      om = JSON.parse(bueno); romper[n][1](om); salto += 16 * 60000; r = await pedir(ruta);
      t('respuesta incompleta (' + romper[n][0] + '): queda el último dato bueno', r.s === 200 && r.d.horas.length === 12 && r.d.dias[1].max === 27);
    }
    om = JSON.parse(bueno); salto += 16 * 60000; await pedir(ruta);
    i = pedidos; salto += 14 * 60000; await pedir(ruta);
    t('a los 14 min sale de la caché', pedidos === i);
    salto += 2 * 60000; caido = true; r = await pedir(ruta);
    t('a los 16 min vuelve a pedir y, si falla, queda el último dato bueno', pedidos === i + 1 && r.s === 200 && r.d.horas.length === 12);
  } finally { global.fetch = real; Date.now = ahoraReal; fs.rmSync(dir, { recursive: true, force: true }); }
}
servidor().then(function () { console.log('\n' + pass + ' pasaron, ' + fail + ' fallaron'); process.exit(fail ? 1 : 0); }, function (e) { console.error(e); process.exit(1); });
