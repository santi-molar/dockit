'use strict';
// Pruebas de los idiomas. Primero, sin servidor: todo texto en español de la interfaz pasa por SK.t, tiene su inglés y
// ninguna traducción sobra. Después, con el servidor: el idioma se elige, se guarda y cambia lo que responde.
var fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
var testSrv = require('./test-server'), RAIZ = path.join(__dirname, '..'), ok = 0, mal = 0;
function t(n, c, d) { if (c) { ok++; console.log('  OK   ' + n); } else { mal++; console.log('  FALLA ' + n + (d ? ': ' + d : '')); } }
function leer(f) { return fs.readFileSync(path.join(RAIZ, f), 'utf8'); }
function archivos(dir, re) {
  return fs.readdirSync(path.join(RAIZ, dir)).reduce(function (a, n) {
    var f = dir + '/' + n;
    return a.concat(fs.statSync(path.join(RAIZ, f)).isDirectory() ? archivos(f, re) : re.test(n) && f !== 'web/assets/mate.js' ? [f] : []);   // los dibujos del mate no son texto
  }, []);
}
function tiene(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

// Textos entre comillas de un archivo JS, sin los de comentarios ni expresiones regulares: [{ i, v }].
function textos(s) {
  var r = [], i = 0, prev = '', k, clase;
  while (i < s.length) {
    var c = s[i], d = s[i + 1];
    if (c === '/' && d === '/') { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { i = s.indexOf('*/', i) + 2; continue; }
    if (c === '/' && (!prev || /[(,=:\[!&|?{};+]/.test(prev) || /\breturn\s*$/.test(s.slice(Math.max(0, i - 10), i)))) {
      for (k = i + 1, clase = false; k < s.length; k++) { if (s[k] === '\\') { k++; continue; } if (s[k] === '[') clase = true; else if (s[k] === ']') clase = false; else if (s[k] === '/' && !clase) break; }
      i = k + 1; prev = 'x'; continue;
    }
    if (c === "'" || c === '"') {
      for (k = i + 1; s[k] !== c; k++) if (s[k] === '\\') k++;
      r.push({ i: i, v: vm.runInNewContext(s.slice(i, k + 1)) });
      i = k + 1; prev = 'x'; continue;
    }
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return r;
}
// ¿El texto en la posición i es el primer argumento de una llamada a .t(…)? Vale 'SK.t(si ? 'a' : 'b', x)'.
function envuelto(s, i) {
  var n = 0, k;
  for (k = i - 1; k >= 0 && i - k < 400; k--) {
    if (s[k] === ')') n++;
    else if (s[k] === '(') { if (n === 0) return /\.t$/.test(s.slice(Math.max(0, k - 3), k)); n--; }
    else if (s[k] === ',' && n === 0) return false;
  }
  return false;
}
function linea(s, i) { return s.slice(0, i).split('\n').length; }
function huecos(s) { return (s.match(/\{\d\}/g) || []).sort().join(); }

// Español: tiene tildes, eñe o signos de apertura, o alguna palabra que en inglés no existe.
var ESPANOL = /[áéíóúñ¿¡«»]|(^|[^\w-])(el|la|los|las|de|del|en|con|sin|para|por|que|se|un|una|no se|ya|hay|abrir|cerrar|quitar|agregar|buscar|guardar|cancelar|volver|copiar|cargando|conectad[oa]|activad[oa]|canciones|artistas?|inicio|ajustes|volumen|letra)(?![\w-])/i;
var NO_TEXTO = /^(es-AR|es|en|use strict|Español \(Argentina\))$|^[a-z0-9.-]+$|^\s*<|^[.#\[]/;
// Mensajes para quien programa (consola y ?debug=1): no se traducen.
var SOLO_DEBUG = /skDebug|console\./;

function diccionario(f) { var w = { SK: { IDIOMAS: { en: {} } } }; vm.runInNewContext(leer(f), { window: w }); return w.SK.IDIOMAS.en; }

function web() {
  var disp = diccionario('web/idiomas/en.js'), soloPc = diccionario('web/idiomas/pc-en.js'), usados = {}, sueltos = [], faltan = [];
  archivos('web', /\.(js|html)$/).forEach(function (f) {
    if (/idiomas\/|sw\.js$|reset\.html$/.test(f)) return;
    var s = leer(f), esPc = /^web\/pc[.-]/.test(f), lineas = s.split('\n');
    function hay(k) { return tiene(disp, k) || (esPc && tiene(soloPc, k)); }
    if (/\.html$/.test(f)) {
      s.replace(/data-t>([^<]+)</g, function (x, k) { usados[k] = 1; if (!hay(k)) faltan.push(f + ': ' + k); });
      s.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]*?(data-t)?>([^<]*[A-Za-zÀ-ÿ]{2}[^<]*)</g, function (x, marca, k) { if (!marca && k.trim().toLowerCase() !== 'dockit') sueltos.push(f + ' «' + k.trim() + '»'); });
      s.replace(/aria-label="([^"]+)" data-t-label/g, function (x, k) { usados[k] = 1; if (!hay(k)) faltan.push(f + ': ' + k); });
      return;
    }
    textos(s).forEach(function (x) {
      var env = envuelto(s, x.i), donde = f + ':' + linea(s, x.i) + ' «' + x.v + '»', texto = x.v.replace(/<[^>]*>/g, ' ');
      if (env) { usados[x.v] = 1; if (!hay(x.v)) faltan.push(donde); return; }
      if (hay(x.v) || (!NO_TEXTO.test(x.v) && ESPANOL.test(texto) && !SOLO_DEBUG.test(lineas[linea(s, x.i) - 1]))) sueltos.push(donde);
    });
  });
  t('web: todo texto en español pasa por SK.t', !sueltos.length, '\n    ' + sueltos.join('\n    '));
  t('web: cada texto tiene su inglés', !faltan.length, '\n    ' + faltan.join('\n    '));
  var sobran = Object.keys(disp).concat(Object.keys(soloPc)).filter(function (k) { return !usados[k]; });
  t('web: ninguna traducción sobra', !sobran.length, sobran.join(' | '));
  var dobles = Object.keys(soloPc).filter(function (k) { return tiene(disp, k); });
  t('web: pc-en.js no repite textos de en.js', !dobles.length, dobles.join(' | '));
  var todo = Object.assign({}, disp, soloPc), rotos = Object.keys(todo).filter(function (k) { return !todo[k] || huecos(k) !== huecos(todo[k]) || (k !== 'Supr' && ESPANOL.test(todo[k])); });
  t('web: las traducciones conservan los {0} y no quedó español', !rotos.length, rotos.join(' | '));
}

function servidor() {
  var en = JSON.parse(leer('server/idiomas/en.json')), faltan = [], fuentes = '';
  archivos('server', /\.(js|cs)$/).concat(archivos('linux/src', /\.rs$/)).forEach(function (f) {
    var s = leer(f); fuentes += s;
    if (!/\.js$/.test(f)) return;
    textos(s).forEach(function (x) {
      if (envuelto(s, x.i) ? !tiene(en, x.v) && !NO_TEXTO.test(x.v) : /reason: $/.test(s.slice(Math.max(0, x.i - 8), x.i)) && !NO_TEXTO.test(x.v) && ESPANOL.test(x.v)) faltan.push(f + ':' + linea(s, x.i) + ' «' + x.v + '»');
    });
  });
  t('servidor: cada motivo pasa por TX.t y tiene su inglés', !faltan.length, '\n    ' + faltan.join('\n    '));
  // Con las barras escapadas como en el código. «Proceso {0}» lo arma idioma.js a partir de «Proceso 123».
  var sobran = Object.keys(en).filter(function (k) { return fuentes.indexOf(k.replace(/\\/g, '\\\\')) < 0; });
  t('servidor: ninguna traducción sobra', !sobran.length, sobran.join(' | '));
  // Los que en Linux son otros: siguen existiendo, están en los dos idiomas y ninguno nombra a Windows. pc: los de /pc.
  function linux(nombre, L, todos) {
    var m = ['es', 'en'].reduce(function (a, id) { return a.concat(Object.keys(L[id]).filter(function (k) { return !tiene(todos, k) || !tiene(L.es, k) || !tiene(L.en, k) || huecos(k) !== huecos(L[id][k]) || /Windows|\bWin\b|\.exe\b/.test(L[id][k]) || (id === 'en' && ESPANOL.test(L.en[k])); })); }, []);
    t(nombre + ': los textos de Linux están en los dos idiomas', !m.length, m.join(' | '));
  }
  linux('servidor', JSON.parse(leer('server/idiomas/linux.json')), en);
  var w = { SK: {} }; vm.runInNewContext(leer('web/idiomas/pc-linux.js'), { window: w, navigator: { userAgent: 'X11; Linux x86_64' } }); linux('/pc', w.SK.enLinux, diccionario('web/idiomas/pc-en.js'));
  t('/pc: en Linux dice que es una beta', w.SK.beta === true);
  w = { SK: {} }; vm.runInNewContext(leer('web/idiomas/pc-linux.js'), { window: w, navigator: { userAgent: 'Windows NT 10.0' } }); t('/pc: en Windows, los de siempre', !w.SK.enLinux);
  t('/pc: en Windows no dice «beta»', !w.SK.beta);
  var rotos = Object.keys(en).filter(function (k) { return huecos(k) !== huecos(en[k]) || ESPANOL.test(en[k]); });
  t('servidor: las traducciones conservan los {0} y no quedó español', !rotos.length, rotos.join(' | '));
}

// conexion.html (APK) trae sus traducciones adentro; los mensajes de Principal.java también salen de ahí.
function apk() {
  var s = leer('launcher/assets/conexion.html'), m = /EN = (\{[\s\S]*?\n  \});/.exec(s), en = vm.runInNewContext('(' + m[1] + ')'), faltan = [], resto = s.replace(m[1], '');
  s.replace(/data-t>([^<]+)</g, function (x, k) { if (!tiene(en, k)) faltan.push(k); });
  textos(/<script>([\s\S]*)<\/script>/.exec(resto)[1]).forEach(function (x) { if (/[a-z] [a-zé]/.test(x.v) && ESPANOL.test(x.v) && !tiene(en, x.v)) faltan.push(x.v); });
  leer('launcher/src/app/dockit/launcher/Principal.java').replace(/Modo\.VINCULAR, "([^"]+)"/g, function (x, k) { if (!tiene(en, k)) faltan.push(k); });
  t('APK: cada texto de conexion.html tiene su inglés', !faltan.length, faltan.join(' | '));
}

async function conServidor() {
  var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dockit-idioma-')), base = '', s;
  async function call(m, p, b) {
    var r = await fetch(base + p, { method: m, headers: Object.assign({ 'X-Dockit': '1' }, b ? { 'Content-Type': 'application/json' } : {}), body: b ? JSON.stringify(b) : undefined }), x = await r.text(), j = null;
    try { j = JSON.parse(x); } catch (e) { /* no es JSON */ }
    return { s: r.status, j: j, txt: x, idioma: r.headers.get('x-idioma') };
  }
  async function abrir(env) {
    s = await testSrv.start(Object.assign({ DOCKIT_DATA_DIR: tmp, DOCKIT_MIXER_HELPER: path.join(__dirname, 'mocks', 'mock-mixer.js') }, env));
    base = 'http://127.0.0.1:' + testSrv.guard(s.port);
  }
  try {
    await abrir({ DOCKIT_LANG: '' });
    var r = await call('GET', '/api/config');
    t('de fábrica: automático, el del sistema', r.j.idioma === 'auto' && /^(es|en)$/.test(r.j.idiomaEnUso));
    r = await call('POST', '/api/config', { idioma: 'fr' }); t('un idioma que no existe → 400', r.s === 400 && r.j.error === 'bad_language');
    r = await call('POST', '/api/config', { idioma: 'es' }); t('elegir español', r.s === 200 && r.j.idioma === 'es' && r.j.idiomaEnUso === 'es');
    r = await call('POST', '/api/config', { idioma: 'en' }); t('elegir inglés', r.s === 200 && r.j.idiomaEnUso === 'en');
    r = await call('GET', '/api/meta'); t('toda respuesta de la API lleva el idioma (X-Idioma)', r.idioma === 'en');
    r = await call('GET', '/api/mixer');
    t('en inglés: lo que manda el ayudante del mezclador', r.j.sessions[3].name === 'Process 99' && r.j.sessions[3].note === 'Couldn’t read the process name' && r.j.warnings[0] === '1 audio session(s) couldn’t be read', JSON.stringify(r.j.warnings));
    await call('POST', '/api/config', { mezclador: false });
    r = await call('GET', '/api/mixer'); t('en inglés: los motivos del servidor', r.j.reason === 'The mixer is turned off on the PC.');
    r = await call('GET', '/callback?state=x'); t('en inglés: la página del inicio de sesión de Spotify', /<html lang="en">/.test(r.txt) && /Invalid request/.test(r.txt));
    await call('POST', '/api/config', { idioma: 'es' });
    r = await call('GET', '/api/mixer'); t('volver a español no necesita reiniciar', r.j.reason === 'El mezclador está desactivado en la PC.');
    r = await call('GET', '/sw.js'); t('el dispositivo guarda en.js y no el de la página de la PC', r.txt.indexOf('"/antes.js"') > 0 && r.txt.indexOf('pc-en.js') < 0 && (await call('GET', '/antes.js')).txt.indexOf('SK.IDIOMAS') > 0);
    s.kill();
    fs.writeFileSync(path.join(tmp, 'config.json'), '{"idioma":"klingon"}');
    await abrir({ DOCKIT_LANG: '' }); r = await call('GET', '/api/config'); t('config.json con un idioma inválido: automático', r.j.idioma === 'auto');
    s.kill();
    await abrir({ DOCKIT_LANG: 'en' }); r = await call('GET', '/api/config'); t('DOCKIT_LANG gana y deja el idioma fijo', r.j.idiomaEnUso === 'en' && r.j.fijos.indexOf('idioma') >= 0);
  } finally { if (s) s.kill(); setTimeout(function () { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* lo borra Windows */ } }, 300); }
}

function modulos() {
  var TX = require('../server/idioma'), LANG = process.env.DOCKIT_LANG;
  t('un nombre puesto por Dockit se reconoce en los dos idiomas', TX.esAlguno('Screenshot', 'Captura') && TX.esAlguno('Captura', 'Captura') && !TX.esAlguno('Mi captura', 'Captura'));
  function win(o) { return TX.deWindows(function (k, v) { return o[v] ? '    ' + v + '    REG_' + (v === 'InstallLanguage' ? 'SZ' : 'MULTI_SZ') + '    ' + o[v] + '\r\n' : ''; }); }
  t('automático: manda el idioma de Windows, no el de instalación ni la región', win({ PreferredUILanguages: 'en-US\\0es-AR', InstallLanguage: '0C0A' }) === 'en' && win({ PreferredUILanguages: 'es-ES', InstallLanguage: '0409' }) === 'es');
  t('automático: sin idioma elegido, el de instalación', win({ InstallLanguage: '0C0A' }) === 'es' && win({ InstallLanguage: '0409' }) === 'en');
  // Todo lo que escribe el ayudante del mezclador, y lo que el servidor traduce por variable (no hay un TX.t('…') que mirar).
  process.env.DOCKIT_LANG = 'en';
  var faltan = [], hoja = leer('server/modules/audio/mixer.cs');
  hoja.replace(/(?:warnings\.Add|Exception)\((?:bad \+ )?" ?([^"]+)"|(?:name|note) = "([^"]+)"|\?\? "([^"]+)"/g, function (x, a, b, c) {
    var s = (a || b || c).replace(/: $/, '').replace(/ \(HRESULT 0x$/, '').trim();
    if (s === 'Proceso') s = 'Proceso 12';
    if (ESPANOL.test(TX.deAyudante(s)) || TX.deAyudante(s) === s) faltan.push(s);
  });
  t('servidor: los textos de mixer.cs tienen su inglés', !faltan.length, faltan.join(' | '));
  t('servidor: un motivo con detalle traduce el motivo', TX.deAyudante('Windows rechazó el cambio (HRESULT 0x80070005)') === 'Windows rejected the change (HRESULT 0x80070005)');
  faltan = [];
  function ver(s) { if (TX.t(s) === s) faltan.push(s); }
  leer('server/modules/sistema/index.js').replace(/function wxTexto[\s\S]*?\n}/, function (x) { x.replace(/return '([^']+)'/g, function (y, s) { ver(s); }); });
  leer('server/modules/sistema/apps.js').replace(/\{ name: '([^']+)', glifo/g, function (x, s) { ver(s); });
  leer('server/modules/sistema/thermals.js').replace(/(?:_HINT = |fail\()'((?:[^'\\]|\\.)+)'/g, function (x, s) { ver(s.replace(/\\\\/g, '\\')); });
  leer('server/modules/wifi/index.js').replace(/\['([^']+\{0\}[^']*)', /g, function (x, s) { ver(s); });
  var M = require('../server/modules/wifi/permisos').MOTIVO; Object.keys(M).forEach(function (k) { ver(M[k]); });
  t('servidor: clima, acciones, sensores, WiFi y permisos tienen su inglés', !faltan.length, faltan.join(' | '));
  if (LANG === undefined) delete process.env.DOCKIT_LANG; else process.env.DOCKIT_LANG = LANG;
  // Las teclas con nombre en español tienen que estar en SK.atajo.
  var sk = leer('web/components/sk.js').match(/TECLA_TXT = \{[\s\S]*?\}/)[0], teclas = leer('server/teclas.js').match(/var TECLAS = \{([\s\S]*?)\};/)[1];
  faltan = (teclas.match(/[a-z]+(?=: 0x)/g) || []).filter(function (k) { return !/^(enter|esc|tab|insert)$/.test(k) && sk.indexOf(k + ': ') < 0; });
  t('web: cada tecla con nombre se traduce', !faltan.length, faltan.join(' | '));
}

// SK.idiomaPC en una página simulada: cuándo recarga y cuándo espera.
function recarga() {
  function pagina(o) {
    var r = { n: 0, guardado: { 'sk.idioma': 'es', 'sk.clima': '{}' } }, w = { SK: o.SK || {} };
    vm.runInNewContext(leer('web/nucleo/idioma.js'), { window: w, navigator: { language: 'es-AR' }, location: { reload: function () { r.n++; } },
      document: { documentElement: {}, activeElement: o.campo || null, querySelector: function () { return o.dialogo || null; } },
      localStorage: { getItem: function (k) { return o.sinDisco ? null : r.guardado[k] || null; }, setItem: function (k, v) { if (!o.sinDisco) r.guardado[k] = v; }, removeItem: function (k) { delete r.guardado[k]; } } });
    w.SK.idiomaPC(o.dice || 'en');
    return r;
  }
  var r = pagina({}); t('recarga: guarda el idioma nuevo y borra el clima guardado', r.n === 1 && r.guardado['sk.idioma'] === 'en' && !r.guardado['sk.clima']);
  t('recarga: con el mismo idioma o uno inválido, nada', pagina({ dice: 'es' }).n === 0 && pagina({ dice: 'fr' }).n === 0);
  t('recarga: espera con una ventana o un diálogo abierto, en Letra o con un campo a medio escribir',
    pagina({ SK: { ventana: { abierta: function () { return true; } } } }).n === 0 && pagina({ dialogo: {} }).n === 0 &&
    pagina({ SK: { pantallaActual: function () { return 'letra'; } } }).n === 0 && pagina({ campo: { tagName: 'INPUT', value: 'a' } }).n === 0);
  t('recarga: sin almacenamiento no entra en bucle', pagina({ sinDisco: true }).n === 0);
}

// Lo que una parte de la web le pide a otra (SK.pc.leer()) tiene que seguir en el archivo que define SK.pc: ninguna otra prueba abre la vista previa de /pc.
// La página de la PC queda afuera: su SK es otro.
function llamadas() {
  var fuentes = archivos('web', /\.(js|html)$/).filter(function (f) { return f.indexOf('web/idiomas/') < 0 && (f === 'web/pc-muestra.js' || !/^web\/pc/.test(f)); }).map(function (f) { return { f: f, s: leer(f) }; }), faltan = [], n = 0;
  fuentes.forEach(function (x) {
    x.s.replace(/\bSK\.(\w+)\.(\w+)\(/g, function (todo, a, b) {
      var define = fuentes.filter(function (y) { return new RegExp('\\bSK\\.' + a + '\\s*=[^=]').test(y.s); });
      n++;
      if (tiene(Array.prototype, b) || typeof [][b] === 'function' || typeof ''[b] === 'function' || typeof todo[b] === 'function') return;
      if (new RegExp('\\b(SK\\.' + a + '|' + a.toUpperCase() + ')\\.' + b + '\\s*=[^=]').test(fuentes.map(function (y) { return y.s; }).join('\n'))) return;
      if (!define.some(function (y) { return new RegExp('(^|[^.\\w])' + b + '\\b(?!\\()|function ' + b + '\\(|\\w\\.' + b + '\\s*=[^=]').test(y.s); })) faltan.push(x.f + ': SK.' + a + '.' + b);
    });
  });
  t('la web no llama a nada que ya no exista', n > 100 && !faltan.length, n + ' llamadas; ' + faltan.join(' | '));
}

(async function () {
  console.log('Idiomas');
  llamadas();
  web(); servidor(); apk(); modulos(); recarga();
  await conServidor();
  console.log('\n' + ok + ' OK, ' + mal + ' fallas');
  process.exitCode = mal ? 1 : 0;
})().catch(function (e) { console.error(e); process.exit(1); });
