'use strict';
// Novedades de cada versión: los textos, cuándo se abre la ventana sola, lo que se lee de GitHub y el texto para publicar.
var fs = require('fs'), path = require('path'), os = require('os'), testSrv = require('./test-server');
var N = require('../server/modules/instalacion/novedades'), A = require('../server/modules/instalacion/actualizaciones'), D = require('../web/novedades.json');
var VERSION = require('../package.json').version, P = require('../producto.json'), WEB = path.join(__dirname, '..', 'web'), ok = 0, mal = 0;
function t(n, si, x) { if (si) ok++; else mal++; console.log('  ' + (si ? 'OK  ' : 'FALLA') + ' ' + n + (si || !x ? '' : ' → ' + x)); }
function leer(f) { return fs.readFileSync(path.join(WEB, f), 'utf8'); }

(async function () {
  // ---------- Los textos ----------
  var js = leer('pc-novedades.js'), W = require('../web/nucleo/cuadricula').TABLET.W, V = D.versiones, todas = [], errores = [];
  var secciones = (leer('pc-nav.js').match(/^ {4}\['([a-z]+)'/gm) || []).map(function (x) { return x.slice(6, -1); });
  function dos(x, donde) {
    if (!x || !Array.isArray(x.es) || !Array.isArray(x.en) || !x.es.length || x.es.length !== x.en.length || !x.es.concat(x.en).every(function (s) { return typeof s === 'string' && s.trim() && s.length <= 140; })) errores.push(donde);
  }
  V.forEach(function (v) {
    todas = todas.concat((v.arreglos || []).map(function (a) { dos(a, a.v); return a.v; }), v.v);
    if (!v.novedades && !v.otros) errores.push(v.v + ' vacía');
    if (v.otros) dos(v.otros, v.v + ' otros');
    (v.novedades || []).forEach(function (n) {
      dos(n, v.v + ' novedad');
      if ([n.es, n.en].some(function (x) { return x.length !== 2 || x[0].length > 40 || x[1].length > 60 || /[.]$/.test(x[0]); })) errores.push(n.es[0] + ': largo');
      if (n.dibujo && !new RegExp('^    ' + n.dibujo + ': ', 'm').test(js)) errores.push(n.es[0] + ': dibujo');
      var p = (n.probar || '').split(':');
      if (n.probar && !(p[0] === 'w' ? !!W[p[1]] : p[0] === 's' && secciones.indexOf(p[1]) >= 0)) errores.push(n.es[0] + ': «Probarlo» va a ' + n.probar);
    });
    if (v.novedades && v.novedades.length > 5) errores.push(v.v + ': más de cinco');
  });
  t('los textos: completos, en los dos idiomas, con su largo y con «Probarlo» a algo que existe', !errores.length, errores.join(' | '));
  t('la versión de package.json tiene sus novedades, y es la primera', todas[0] === VERSION, todas[0] + ' ' + VERSION);
  t('van de la más nueva a la más vieja', todas.every(function (v, i) { return !i || A.masNueva(todas[i - 1], v); }), todas.join(' '));
  t('el enlace es el del repositorio', js.indexOf("'https://github.com/" + P.repositorio + "/releases'") > 0);

  // ---------- Cuándo se abre sola ----------
  var L = ['0.9.0', '0.8.0', '0.7.0', '0.6.0'];
  function f(vista, actual) { return N.pendientes(L, vista, actual).join(); }
  t('desde la anterior: la nueva', f('0.8.0', '0.9.0') === '0.9.0');
  t('salteando versiones: todas las que no vio, la más nueva primero', f('0.7.0', '0.9.0') === '0.9.0,0.8.0' && f('0.6.2', '0.9.0') === '0.9.0,0.8.0,0.7.0');
  t('una de solo arreglos no la abre', f('0.9.0', '0.9.1') === '');
  t('salteando hasta una de arreglos: la que arregla', f('0.8.0', '0.9.1') === '0.9.0');
  t('sin el dato, solo la última', f('', '0.9.0') === '0.9.0' && f('', '0.9.2') === '0.9.0');
  t('ya vista, o vuelta a una anterior: nada', f('0.9.0', '0.9.0') === '' && f('0.9.0', '0.8.0') === '');

  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dockit-novedades-')), n = 0, s;
  function datos(o) { var d = path.join(dir, String(n++)); fs.mkdirSync(d); Object.keys(o).forEach(function (k) { fs.writeFileSync(path.join(d, k), o[k]); }); return d; }
  function abrir(d, v) { return N.crear(d, WEB, v, function () {}); }
  function vista(d) { try { return fs.readFileSync(path.join(d, 'novedades-vistas'), 'utf8'); } catch (e) { return ''; } }
  var d = path.join(dir, 'nueva', 'Dockit');
  t('instalación nueva: se anota como vista y no se abre', !abrir(d, '0.8.0').pendientes().length && vista(d) === '0.8.0');
  d = datos({ 'dockit.log': 'x' }); t('el registro de la app no cuenta como usada', !abrir(d, '0.8.0').pendientes().length);
  t('ya se usaba, con config.json o sin él: la instalada', ['config.json', 'tokens.json', 'aviso-version'].every(function (k) { var o = {}; o[k] = '{}'; return abrir(datos(o), '0.8.0').pendientes().join() === '0.8.0'; }));
  d = datos({ 'config.json': '{}' }); abrir(d, '0.8.0');
  t('si no se cerró, vuelve a salir', abrir(d, '0.8.0').pendientes().join() === '0.8.0');
  s = abrir(d, '0.8.0'); s.anotar();
  t('cerrada, no sale más', !s.pendientes().length && !abrir(d, '0.8.0').pendientes().length);
  t('una actualización que falla deja todo igual', !abrir(d, '0.8.0').pendientes().length && vista(d) === '0.8.0');
  abrir(d, '0.7.0').anotar(); t('volver a una anterior no borra lo visto', vista(d) === '0.8.0');
  d = datos({ 'novedades-vistas': 'cualquier cosa' }); t('un dato roto es como no tenerlo', vista(d) && abrir(d, '0.8.0').pendientes().length < 2);

  // ---------- GitHub ----------
  var texto = require('../scripts/novedades').texto(D, VERSION, 'Dockit-Setup-' + VERSION + '.exe', 'abc'), r = N.notas(texto.replace(/\n/g, '\r\n'));
  t('lo que se publica se vuelve a leer entero, en los dos idiomas', r && r.es.length === (V[0].v === VERSION ? (V[0].novedades || []).length + V[0].otros.es.length : V[0].arreglos[0].es.length) && r.en.length === r.es.length && r.es.concat(r.en).every(function (x) { return !/Setup|SHA/.test(x); }), JSON.stringify(r));
  t('el texto para publicar lleva cómo instalar y el SHA-256', /Si ya tenés/.test(texto) && /If you already/.test(texto) && /SHA-256: `abc`\n$/.test(texto));
  t('una de arreglos también se publica', /^- El acceso de Spotify/.test(require('../scripts/novedades').texto(D, '0.6.2', 'x.exe')));
  r = N.notas('- uno\n- dos\n\ntexto\n- tres\n\n---\n\n- one\n');
  t('se leen los renglones del principio, hasta el primero que no', r.es.join() === 'uno,dos' && r.en.join() === 'one');
  t('lo que no se entiende no se muestra', N.notas('') === null && N.notas(null) === null && N.notas('## Hola\n- uno') === null && N.notas(5) === null);
  r = N.notas(new Array(60).join('- ' + new Array(900).join('x') + '\n')); t('con tope de renglones y de largo', r.es.length === 20 && r.es[0].length === 400);

  // ---------- El servidor ----------
  d = datos({ 'settings.json': '{}' });
  s = await testSrv.start({ DOCKIT_DATA_DIR: d });
  async function api(m, p) { return (await fetch('http://127.0.0.1:' + testSrv.guard(s.port) + p, { method: m, headers: { 'X-Dockit': '1' } })).json(); }
  try {
    r = await api('GET', '/api/instalacion'); t('/pc recibe qué falta contar', r.novedades.join() === V[0].v, JSON.stringify(r));
    r = await api('POST', '/api/instalacion/vistas'); t('al cerrarla queda anotada', !r.novedades.length && vista(d) === VERSION);
    r = await (await fetch('http://127.0.0.1:' + s.port + '/sw.js')).text(); t('el dispositivo no baja las novedades', r.indexOf('/antes.js') > 0 && r.indexOf('novedades') < 0);
    t('no se manejan por WiFi', !!require('../server/modules/wifi/permisos').negar('POST', '/api/instalacion/vistas', { notificaciones: true, energia: true }));
  } catch (e) { t('sin errores', false, e.stack); }
  s.kill();
  await new Promise(function (si) { setTimeout(si, 200); });
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  console.log('\n' + ok + ' OK, ' + mal + ' fallas');
  process.exit(mal ? 1 : 0);
})();
