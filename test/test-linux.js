'use strict';
// Lo propio de Linux en el servidor (server/plataforma/linux.js), con carpetas de mentira en lugar de /sys y /proc. Corre también en Windows.
var fs = require('fs'), http = require('http'), os = require('os'), path = require('path'), L = require('../server/plataforma/linux'), ok = 0, mal = 0;
function t(n, c, d) { if (c) { ok++; console.log('  OK   ' + n); } else { mal++; console.log('  FALLA ' + n + (d ? ': ' + d : '')); } }
var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dockit-linux-'));
function pc(nombre, archivos) {
  var d = path.join(tmp, nombre);
  Object.keys(archivos).forEach(function (f) { var a = path.join(d, f); fs.mkdirSync(path.dirname(a), { recursive: true }); fs.writeFileSync(a, archivos[f] + '\n'); });
  return { sys: path.join(d, 'sys'), proc: path.join(d, 'proc') };
}
var H = 'sys/class/hwmon/hwmon';

(async function () {
  try {
    t('idioma: el que eligió la persona', L.idioma({ LANG: 'es_AR.UTF-8' }) === 'es' && L.idioma({ LANG: 'en_US.UTF-8' }) === 'en' && L.idioma({}) === 'en' && L.idioma({ LANG: 'et_EE.UTF-8' }) === 'en');
    t('idioma: LC_ALL y LANGUAGE mandan, salvo con C', L.idioma({ LANG: 'en_US.UTF-8', LC_ALL: 'es_ES.UTF-8' }) === 'es' && L.idioma({ LANG: 'en_US.UTF-8', LANGUAGE: 'es:en' }) === 'es' && L.idioma({ LANG: 'C.UTF-8', LANGUAGE: 'es' }) === 'en');

    // Intel con una AMD aparte, como una PC de escritorio.
    var a = {}; a[H + '0/name'] = 'acpitz'; a[H + '0/temp1_input'] = '27800';
    a[H + '1/name'] = 'coretemp'; a[H + '1/temp1_input'] = '51000'; a[H + '1/temp1_label'] = 'Package id 0'; a[H + '1/temp2_input'] = '55000'; a[H + '1/temp2_label'] = 'Core 0';
    a[H + '2/name'] = 'amdgpu'; a[H + '2/temp1_input'] = '43000'; a[H + '2/temp1_label'] = 'edge'; a[H + '2/temp2_input'] = '49000'; a[H + '2/temp2_label'] = 'junction'; a[H + '2/freq1_input'] = '1850000000'; a[H + '2/power1_average'] = '31000000'; a[H + '2/fan1_input'] = '1200'; a[H + '2/device/gpu_busy_percent'] = '17'; a[H + '2/device/mem_info_vram_total'] = '8573157376';
    a[H + '3/name'] = 'amdgpu'; a[H + '3/temp1_input'] = '39000'; a[H + '3/temp1_label'] = 'edge'; a[H + '3/device/gpu_busy_percent'] = '2'; a[H + '3/device/mem_info_vram_total'] = '536870912';
    a['proc/cpuinfo'] = 'model name\t: Intel(R) Core(TM) i5\ncpu MHz\t\t: 2600.0\ncpu MHz\t\t: 4200.0'; a['proc/stat'] = 'cpu  100 0 100 800 0 0 0 0 0 0';
    a['proc/meminfo'] = 'MemTotal:       16000000 kB\nMemFree:         1000000 kB\nMemAvailable:    8000000 kB';
    var p = pc('intel', a), r = await L.sensores(p.sys, p.proc);
    t('sensores: la temperatura es la del paquete, no la de un núcleo ni la de la placa', r.available && r.cpu.temp === 51 && r.cpu.name === 'Intel(R) Core(TM) i5' && r.cpu.clock === 3.4, JSON.stringify(r.cpu));
    t('sensores: la primera vez todavía no hay uso', r.cpu.load === null);
    fs.writeFileSync(path.join(p.proc, 'stat'), 'cpu  175 0 100 825 0 0 0 0 0 0\n'); r = await L.sensores(p.sys, p.proc);
    t('sensores: el uso sale de comparar dos lecturas', r.cpu.load === 75, r.cpu.load);
    fs.writeFileSync(path.join(p.proc, 'stat'), 'cpu  176 0 100 826 0 0 0 0 0 0\n'); r = await L.sensores(p.sys, p.proc);
    t('sensores: dos lecturas casi juntas no inventan un salto', r.cpu.load === 75, r.cpu.load);
    t('sensores: de dos placas AMD, la de más memoria', r.gpu.edge === 43 && r.gpu.hotspot === 49 && r.gpu.load === 17 && r.gpu.clock === 1.9 && r.gpu.power === 31, JSON.stringify(r.gpu));
    t('sensores: ventiladores', r.fans.length === 1 && r.fans[0].value === 1200);
    r = L.memoria(p.proc); t('memoria: cuenta como libre la de la caché de disco', r.total === 16000000 * 1024 && r.libre === 8000000 * 1024);

    // La netbook: coretemp sin paquete y sin placa aparte.
    a = {}; a[H + '0/name'] = 'coretemp'; a[H + '0/temp2_input'] = '58000'; a[H + '0/temp2_label'] = 'Core 0'; a[H + '0/temp3_input'] = '61000'; a[H + '0/temp3_label'] = 'Core 1';
    p = pc('netbook', a); r = await L.sensores(p.sys, p.proc);
    t('sensores: sin la del paquete, el núcleo más caliente; sin placa, nada', r.cpu.temp === 61 && r.gpu.edge === null && r.gpu.load === null, JSON.stringify(r));
    a = {}; a[H + '0/name'] = 'k10temp'; a[H + '0/temp1_input'] = '64250'; a[H + '0/temp1_label'] = 'Tctl'; a[H + '0/temp3_input'] = '70000'; a[H + '0/temp3_label'] = 'Tccd1';
    p = pc('ryzen', a); r = await L.sensores(p.sys, p.proc); t('sensores: AMD Ryzen', r.cpu.temp === 64, r.cpu.temp);
    p = pc('zona', { 'sys/class/thermal/thermal_zone0/type': 'acpitz', 'sys/class/thermal/thermal_zone0/temp': '20000', 'sys/class/thermal/thermal_zone1/type': 'x86_pkg_temp', 'sys/class/thermal/thermal_zone1/temp': '47000' });
    r = await L.sensores(p.sys, p.proc); t('sensores: sin chip conocido, la zona del procesador', r.cpu.temp === 47, r.cpu.temp);
    p = pc('nada', { 'proc/x': '' }); r = await L.sensores(p.sys, p.proc); t('sensores: sin nada, vacío y sin fallar', r.available && r.cpu.temp === null && r.gpu.edge === null);
    r = L.deNvidia('NVIDIA GeForce RTX 3060, 47, 12, 1807, 38.52\n'); t('sensores: NVIDIA', r.edge === 47 && r.load === 12 && r.clock === 1.8 && r.power === 39 && L.deNvidia('NVIDIA T500, 47, [N/A], 300, [N/A]').load === null && L.deNvidia('') === null, JSON.stringify(r));

    // ---------- Qué archivo publicado le toca a cada paquete (también en Windows) ----------
    var act = require('../server/modules/instalacion/actualizaciones'), D = 'https://github.com/x/y/releases/download/', pub = { tag_name: 'v2.0.0', body: '', assets: ['Dockit-Setup-2.0.0.exe', 'dockit_2.0.0_amd64.deb', 'dockit-2.0.0-1.x86_64.rpm', 'dockit-2.0.0-linux-x86_64.tar.xz'].map(function (n) { return { name: n, size: 9, digest: 'sha256:' + Array(65).join('a'), browser_download_url: D + n }; }) };
    var toca = function (p) { var x = act.elegir(pub, '1.0.0', 'Dockit', D, p); return x && (x.manual ? 'a mano' : x.archivo); };
    t('actualizaciones: a cada paquete, el suyo', [toca(), toca('deb'), toca('rpm'), toca('tar'), toca('aur')].join() === 'Dockit-Setup-2.0.0.exe,dockit_2.0.0_amd64.deb,dockit-2.0.0-1.x86_64.rpm,dockit-2.0.0-linux-x86_64.tar.xz,a mano', [toca(), toca('deb'), toca('rpm'), toca('tar'), toca('aur')].join());
    var D2 = 'https://github.com/x/y/releases/download/', A2 = require('../server/modules/instalacion/actualizaciones').elegir;
    function solo(n, p) { return A2({ tag_name: 'v2.0.0', assets: [{ name: n, browser_download_url: D2 + n, digest: 'sha256:' + 'a'.repeat(64), size: 9 }] }, '1.0.0', 'Dockit', D2, p); }
    t('actualizaciones: una versión solo de Windows no le avisa a nadie en Linux', !['deb', 'rpm', 'tar', 'aur'].some(function (p) { return solo('Dockit-Setup-2.0.0.exe', p); }));
    // Un GitHub de mentira: la beta de Linux mira también las preliminares; Windows, solo la última normal.
    var PQ = require('../server/modules/instalacion/paquete'), web = {}; require('vm').runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'idiomas', 'pc-linux.js'), 'utf8'), { window: { SK: web }, navigator: { userAgent: 'X11; Linux x86_64' } });
    t('beta: el actualizador y /pc dicen lo mismo', PQ.BETA === !!web.beta);
    var publicadas = [], codigo = 200, rutas = [], dichos = [], gh = http.createServer(function (q, s) {
      var n = publicadas.filter(function (x) { return x && !x.prerelease; })[0], ultima = /latest$/.test(q.url);
      rutas.push(q.url); s.statusCode = codigo !== 200 ? codigo : ultima && !n ? 404 : 200; s.end(codigo === 200 ? JSON.stringify(ultima ? n || {} : publicadas) : '{"message":"rate limit"}');
    });
    await new Promise(function (si) { gh.listen(0, '127.0.0.1', si); });
    process.env.DOCKIT_GITHUB_BASE = 'http://127.0.0.1:' + gh.address().port;
    var DG = process.env.DOCKIT_GITHUB_BASE + '/x/y/releases/download/', WIN_ = ['Dockit-Setup-V.exe'], LIN_ = ['dockit_V_amd64.deb', 'dockit-V-linux-x86_64.tar.xz'];
    function sale(v, l, mas) { return Object.assign({ tag_name: 'v' + v, prerelease: false, draft: false, body: '- x', assets: l.map(function (n) { n = n.replace('V', v); return { name: n, size: 9, digest: 'sha256:' + Array(65).join('a'), browser_download_url: DG + n }; }) }, mas); }
    function buscador(v, p) { return act.crear({ version: v, log: function () {}, cfg: { DATOS: path.join(tmp, 'act'), PRODUCTO: { nombre: 'Dockit', repositorio: 'x/y' } }, config: {} }, true, function (m) { dichos.push(m.nueva); }, p); }
    async function ve(v, p, a_mano) { var b = buscador(v, p), e; dichos = []; await b.buscar(a_mano); e = b.estado(); return [e.fase, e.nueva || '', dichos.join('+'), e.error ? 'error' : ''].join('|'); }
    var PRE = { prerelease: true }, NADA = 'aldia|||', hay = function (v) { return 'hay|' + v + '|' + v + '|'; };
    publicadas = [sale('0.9.1', LIN_, PRE), sale('0.9.0', WIN_)]; rutas = [];
    r = [await ve('0.8.1'), await ve('0.9.0'), await ve('0.9.1', 'deb')].join();
    t('beta: con la 0.9.1 preliminar, Windows sigue viendo la 0.9.0', r === [hay('0.9.0'), NADA, NADA].join(), r);
    t('beta: Windows pide solo la última; Linux, la lista', /latest$/.test(rutas[0]) && /latest$/.test(rutas[1]) && /releases\?per_page=30$/.test(rutas[2]), rutas.join());
    publicadas.unshift(sale('0.9.3', LIN_, PRE)); r = [await ve('0.9.0'), await ve('0.9.1', 'deb'), await ve('0.9.1', 'tar'), await ve('0.9.1', 'rpm'), await ve('0.9.1', 'aur')].join();
    t('beta: un arreglo preliminar le llega a cada paquete que lo tenga, y a Windows no', r === [NADA, hay('0.9.3'), hay('0.9.3'), NADA, hay('0.9.3')].join(), r);
    publicadas = [sale('0.9.2', WIN_), sale('0.9.1', LIN_, PRE)]; r = [await ve('0.9.0'), await ve('0.9.1', 'deb'), await ve('0.9.1', 'aur')].join();
    t('beta: una solo de Windows en el medio no avisa en Linux', r === [hay('0.9.2'), NADA, NADA].join(), r);
    publicadas = [sale('0.9.4', WIN_), sale('0.9.1', LIN_, PRE), sale('0.9.3', LIN_, PRE)]; r = [await ve('0.9.1', 'deb'), await ve('0.9.3', 'deb')].join();
    t('beta: ni tapa el arreglo que sí hay, en cualquier orden', r === [hay('0.9.3'), NADA].join(), r);
    publicadas = [sale('1.0.0', WIN_.concat(LIN_)), sale('0.9.3', LIN_, PRE)]; r = [await ve('0.9.0'), await ve('0.9.1', 'deb'), await ve('0.9.3', 'tar')].join();
    t('beta: la 1.0 les llega a todos', r === [hay('1.0.0'), hay('1.0.0'), hay('1.0.0')].join(), r);
    var roto = sale('0.9.9', LIN_, PRE), ajeno = sale('0.9.8', LIN_, PRE); roto.assets.forEach(function (a) { a.digest = null; }); ajeno.assets.forEach(function (a) { a.browser_download_url = 'http://otro/' + a.name; });
    publicadas = [roto, ajeno, sale('0.9.7', LIN_, { prerelease: true, draft: true }), sale('0.9.5-beta', LIN_, PRE), null, sale('0.9.3', LIN_, PRE)]; r = await ve('0.9.1', 'deb');
    t('beta: sin SHA-256, de otra dirección, borrador o con otro número no cuenta; la válida, sí', r === hay('0.9.3'), r);
    publicadas = []; r = await ve('0.9.1', 'deb'); t('beta: sin nada publicado', r === NADA, r);
    PQ.BETA = false; publicadas = [sale('1.0.1', LIN_, PRE), sale('1.0.0', WIN_.concat(LIN_))]; rutas = []; r = await ve('1.0.0', 'deb'); PQ.BETA = true;
    t('en la 1.0 Linux deja de mirar las preliminares', r === NADA && /latest$/.test(rutas[0]), r);
    codigo = 403; r = [await ve('0.9.1', 'deb'), await ve('0.9.1', 'deb', true)].join(); codigo = 200;
    t('beta: con el límite de GitHub no molesta; si se pidió a mano, lo dice', r === 'nada|||,nada|||error', r);
    await new Promise(function (si) { gh.close(si); gh.closeAllConnections(); }); r = [await ve('0.9.1', 'deb'), await ve('0.9.1', 'deb', true)].join();
    t('beta: sin conexión, igual', r === 'nada|||,nada|||error', r);
    delete process.env.DOCKIT_GITHUB_BASE;
    t('actualizaciones: una solo de Linux no le avisa a Windows', !solo('dockit_2.0.0_amd64.deb') && !!solo('dockit_2.0.0_amd64.deb', 'aur'));

    if (process.platform === 'linux') {
      process.env.XDG_DATA_HOME = path.join(tmp, 'xdg'); r = L.datos('Dockit');
      t('datos: en ~/.local/share/dockit, solo para el usuario', r === path.join(tmp, 'xdg', 'dockit') && (fs.statSync(r).mode & 511) === 448);
      t('programa: el proceso de esta prueba', /node/.test(L.ejecutable(process.pid)) && /test-linux/.test(L.orden(process.pid)) && L.orden(999999999) === '');
      var f = path.join(tmp, 'systemctl'); fs.writeFileSync(f, '#!/bin/sh\necho "$@" > "' + tmp + '/orden"\n[ "$1" = suspend ] && { echo "no se puede" >&2; exit 1; }\nexit 0\n', { mode: 493 }); process.env.DOCKIT_SYSTEMCTL = f;
      r = await L.energia('restart'); t('energía: reiniciar', r === '' && fs.readFileSync(path.join(tmp, 'orden'), 'utf8') === 'reboot\n', r);
      r = await L.energia('suspend'); t('energía: si falla, dice por qué', r === 'no se puede', r);

      // ---------- Inicio con la sesión y versión publicada para cada paquete ----------
      process.env.XDG_CONFIG_HOME = path.join(tmp, 'conf'); var ini = require('../server/modules/instalacion/inicio-linux').crear('Dockit', '/opt/con "raro" $x/dockit'), des = path.join(tmp, 'conf/autostart/app.dockit.Dockit.desktop'), txt;
      t('inicio: apagado de entrada', await ini.leer() === false);
      await ini.poner(true); txt = fs.readFileSync(des, 'utf8'); t('inicio: se prende, en la bandeja y con la ruta entre comillas', await ini.leer() && /^Exec="\/opt\/con .+\/dockit" --bandeja$/m.test(txt) && txt.indexOf('\\\\"raro') > 0 && txt.indexOf('\\\\$x') > 0, txt);
      fs.writeFileSync(des, txt.replace('enabled=true', 'enabled=false')); t('inicio: apagado desde los ajustes del escritorio', await ini.leer() === false);
      await ini.poner(false); t('inicio: se apaga', !fs.existsSync(des));

      // ---------- Accesos ----------
      var esc = require('../server/plataforma/escritorio'), dd = path.join(tmp, 'apps'), sis = path.join(dd, 'sistema'), mia = path.join(dd, 'mia'), casa = path.join(dd, 'casa'), bin = path.join(dd, 'bin');
      var pon = function (f, t, m) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t, { mode: m || 420 }); return f; }, de = function (l) { return '[Desktop Entry]\nType=Application\n' + l.join('\n') + '\n\n[Desktop Action nuevo]\nName=Otra\nExec=otra\n'; };
      fs.mkdirSync(casa, { recursive: true }); var prog = pon(path.join(bin, 'editor'), '#!/bin/sh\nfor a in "$@"; do echo "$a"; done > "' + dd + '/llego"\necho "$PWD|$DOCKIT_PRUEBA" >> "' + dd + '/llego"\n', 493); process.env.DOCKIT_PRUEBA = 'x';
      pon(path.join(sis, 'applications/org.x.Editor.desktop'), de(['Name=Text Editor', 'Name[es]=Editor de texto', 'Name[es_AR]=Editor che', 'Icon=org.x.Editor', 'Path=' + bin, 'Exec=' + prog + ' --nuevo "con espacio" %U 100%% "a\\\\$b"']));
      pon(path.join(sis, 'applications/kde/visor.desktop'), de(['Name=Visor', 'Exec=' + prog, 'OnlyShowIn=KDE;']));
      pon(path.join(sis, 'applications/oculta.desktop'), de(['Name=Oculta', 'NoDisplay=true', 'Exec=' + prog]));
      pon(path.join(sis, 'applications/sacada.desktop'), de(['Name=Sacada', 'Exec=' + prog])); pon(path.join(mia, 'applications/sacada.desktop'), de(['Name=Sacada', 'Hidden=true', 'Exec=' + prog]));
      pon(path.join(sis, 'applications/falta.desktop'), de(['Name=Falta', 'TryExec=no-existe-esto', 'Exec=no-existe-esto']));
      pon(path.join(sis, 'applications/spotify.desktop'), de(['Name=Spotify', 'Icon=spotify-client', 'Exec=' + prog + ' %U']));
      pon(path.join(mia, 'applications/Juego.desktop'), de(['Name=Un Juego', 'Exec=steam steam://rungameid/4000']));
      pon(path.join(sis, 'applications/roto.desktop'), 'cualquier cosa');
      var svg = pon(path.join(sis, 'icons/hicolor/scalable/apps/org.x.Editor.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1c71d8"/><path d="M16 28h32v8H16z" fill="#fff"/></svg>');
      pon(path.join(sis, 'icons/hicolor/48x48/apps/org.x.Editor.png'), 'x'); pon(path.join(sis, 'icons/hicolor/32x32/apps/chico.png'), 'x'); var gr = pon(path.join(sis, 'icons/hicolor/256x256/apps/chico.png'), 'x'), px = pon(path.join(sis, 'pixmaps/viejo.png'), 'x'); pon(path.join(sis, 'icons/breeze/apps/48/tema.svg'), 'x');
      var env = { XDG_DATA_HOME: mia, XDG_DATA_DIRS: sis, XDG_CURRENT_DESKTOP: 'GNOME', LANG: 'es_AR.UTF-8', PATH: process.env.PATH }, id = 'es', M = esc.crear({ env: env, casa: casa, solo: true, idioma: function () { return id; } });
      var ids = function (m) { return m.todas().map(function (x) { return x.id; }).sort().join(); };
      t('apps: las del menú, sin las ocultas, las sacadas ni las de otro escritorio', ids(M) === 'Juego,org.x.Editor,spotify', ids(M));
      t('apps: en KDE, también la suya', ids(esc.crear({ env: Object.assign({}, env, { XDG_CURRENT_DESKTOP: 'KDE' }), casa: casa, solo: true })) === 'Juego,kde-visor,org.x.Editor,spotify');
      r = M.uno('org.x.Editor'); id = 'en'; t('apps: el nombre en el idioma elegido', r.name === 'Editor che' && M.uno('org.x.Editor').name === 'Text Editor'); id = 'es';
      t('apps: la orden, con comillas y sin los lugares para archivos', JSON.stringify(M.orden(r)) === JSON.stringify({ exe: prog, args: ['--nuevo', 'con espacio', '100%', 'a$b'], cwd: bin }), JSON.stringify(M.orden(r)));
      t('apps: un id que no es un nombre no sale de la carpeta', M.uno('../../x') === null && M.uno('/etc/x') === null && M.uno('kde-visor').name === 'Visor');
      t('apps: por id, por nombre o por programa', M.buscar('org.x.Editor.desktop').id === 'org.x.Editor' && M.buscar('Text Editor').id === 'org.x.Editor' && M.buscar('spotify').id === 'spotify' && M.buscar('nada') === null);
      t('íconos: el dibujo antes que uno chico, el más grande, los de un tema y los sueltos', M.icono('org.x.Editor') === svg && M.icono('chico') === gr && M.icono('viejo') === px && /breeze/.test(M.icono('tema')) && M.icono('no-hay') === null && M.icono(svg) === svg, [M.icono('org.x.Editor'), M.icono('chico'), M.icono('viejo')].join());
      var appsLib = require('../server/modules/sistema/apps'), archivo = path.join(dd, 'apps.json'), abiertas = [], apretadas = [], A = appsLib.create({ pulsar: function (c) { apretadas.push(c.join()); return Promise.resolve(true); }, file: archivo, dir: path.join(dd, 'iconos'), menu: M, startMenus: [], escritorios: [], abrir: function (x) { abiertas.push(x); return Promise.resolve(true); } });
      t('accesos: los de fábrica, sin Valorant', A.publicList().map(function (x) { return x.id; }).join() === 'discord,steam,spotify');
      var inst = A.installed(), clave = function (n) { return inst.filter(function (x) { return x.name === n; })[0].key; };
      t('accesos: la lista para agregar', inst.map(function (x) { return x.name; }).join() === 'Editor che,Spotify,Un Juego' && !inst.some(function (x) { return x.added; }), JSON.stringify(inst));
      r = await A.save([], [clave('Editor che'), clave('Un Juego'), clave('Spotify')], [], null, [{ type: 'accion', accion: 'descargas', name: '' }]);
      var g = JSON.parse(fs.readFileSync(archivo, 'utf8')).apps, por = {}; g.forEach(function (x) { por[x.id] = x; });
      t('accesos: agregar una app, un juego de Steam y una con ícono de marca', r.status === 200 && por['editor-che'].type === 'desktop' && por['editor-che'].desktop === 'org.x.Editor' && por['un-juego'].appid === '4000' && por['spotify-2'].si === 'spotify', JSON.stringify(g));
      t('accesos: la tablet no recibe el archivo ni la orden', !/org\.x\.Editor|bin\/editor/.test(JSON.stringify(A.publicList())) && A.installed().every(function (x) { return x.added; }));
      r = await A.launch(A.get('editor-che')); for (var k = 0; k < 40 && !/\|/.test(fs.existsSync(dd + '/llego') ? fs.readFileSync(dd + '/llego', 'utf8') : ''); k++) await new Promise(function (o) { setTimeout(o, 50); });
      t('accesos: se abre, en su carpeta y sin lo de Dockit', r.status === 200 && fs.readFileSync(dd + '/llego', 'utf8') === '--nuevo\ncon espacio\n100%\na$b\n' + bin + '|\n', fs.readFileSync(dd + '/llego', 'utf8'));
      t('accesos: el de fábrica busca su app; si no está, lo dice', (await A.launch(A.get('spotify'))).status === 200 && (await A.launch(A.get('steam'))).status === 404, JSON.stringify([await A.launch(A.get('spotify')), await A.launch(A.get('steam'))]));
      await A.launch({ id: 'd', name: 'x', type: 'accion', accion: 'explorador' }); t('accesos: la carpeta personal', abiertas[0] === os.homedir());
      t('accesos: un programa suelto', (await A.launch({ id: 'z', name: 'x', type: 'exe', path: prog })).status === 200 && (await A.launch({ id: 'z', name: 'x', type: 'exe', path: '/no/esta' })).status === 404);
      t('accesos: un atajo de teclado', (await A.launch({ id: 't', name: 'x', type: 'teclas', teclas: ['ctrl', 'shift', 'm'] })).status === 200 && apretadas.join() === '17,16,77', apretadas);
      pon(path.join(sis, 'applications/org.gnome.SystemMonitor.desktop'), de(['Name=Monitor', 'Exec=' + prog])); t('accesos: el monitor del sistema', (await A.launch({ id: 'm', name: 'x', type: 'accion', accion: 'tareas' })).status === 200);

      // ---------- Control remoto: lo que cuenta el ayudante ----------
      var dicho = [], ord = dd + '/ordenes', leer = function () { var x = fs.existsSync(ord) ? fs.readFileSync(ord, 'utf8').trim().replace(/\n/g, '|') : ''; if (x) fs.unlinkSync(ord); return x; }, espera = function (ms) { return new Promise(function (o) { setTimeout(o, ms); }); };
      var guion = function (t) { dicho = []; process.env.DOCKIT_AYUDANTE = pon(path.join(bin, 'ayuda'), '#!/bin/sh\n' + t + '\nwhile read l; do echo "$l" >> "' + ord + '"; done\n', 493); };
      var nuevo = function () {
        var c = { cfg: { DATOS: dd }, log: function () {} }, m = require('../server/modules/control').crear(c);
        return { pulsar: c.control.pulsar, cerrar: m.cerrar, abre: function () { var w = { mandar: function (x) { dicho.push(x); }, cerrar: function (n) { dicho.push(n); if (w.alCerrar) w.alCerrar(); } }; m.canales['/api/control'](w, { socket: {}, url: '/' }); return w; } };
      }, C, w;
      guion('echo espera; sleep 0.3; echo listo'); C = nuevo(); w = C.abre(); await espera(150); w.alRecibir('m,1,1'); await espera(400); w.alRecibir('m,2,2'); await espera(100); r = leer();
      t('control: avisa que falta aceptar, y antes de eso no pasa nada', dicho.join() === 'a,l' && r === 'm 2 2', dicho + ' ' + r);
      w.cerrar(1000); var va = await C.pulsar([17, 67]); await espera(100); r = leer(); t('control: un atajo usa el que ya está abierto', va && r === 'x|t 17 67', r); C.cerrar();
      C = nuevo(); va = await Promise.all([C.pulsar([91, 68]), C.pulsar([65])]); await espera(100); r = leer(); t('control: y si no, lo abre y espera a que esté listo', va.join() === 'true,true' && r === 't 91 68|t 65', r); C.cerrar();
      guion('echo espera; echo negado; exit 3'); C = nuevo(); C.abre(); await espera(200); t('control: si dicen que no, se corta sin insistir, y el atajo lo dice', dicho.join() === 'a,4002' && !(await C.pulsar([65])), dicho);
      guion('echo espera; sleep 2.2; echo listo'); C = nuevo(); va = await C.pulsar([65]); await espera(1200); r = leer(); t('control: un atajo que espera el permiso se descarta, y se dice', va === 'permiso' && r === '', va + ' ' + r); va = await C.pulsar([66]); await espera(100); r = leer(); t('control: y el siguiente ya va', va === true && r === 't 66', r); C.cerrar();
      guion('echo listo; sleep 0.2; echo cortado; exit 0'); C = nuevo(); C.abre(); await espera(400); t('control: cortado desde el escritorio', dicho.join() === 'l,4002', dicho);
      guion('echo no se puede >&2; exit 1'); C = nuevo(); C.abre(); await espera(200); t('control: si no se puede, el dispositivo se entera', dicho.join() === '4005', dicho); delete process.env.DOCKIT_AYUDANTE;
      if (L.programa()) {
        r = await A.icon('editor-che'); t('íconos: el dibujo en blanco sobre su color', r && r.mime === 'image/png' && A.publicList().filter(function (x) { return x.id === 'editor-che'; })[0].color === '#1c71d8', JSON.stringify(A.publicList()));
        r = await A.figura('Editor raro', 'org.x.Editor'); t('íconos: el de un aviso', r && r.silueta && r.color === '#1c71d8' && r.b.length > 100);
        r = await A.figura('Nadie', 'org.nadie'); t('íconos: un aviso de una app sin ícono', r === null);
      } else console.log('  (sin el programa de Linux: no se prueban los íconos)');
    }
  } catch (e) { mal++; console.log('  FALLA ' + e.stack); }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(ok + ' OK, ' + mal + ' fallas');
  process.exit(mal ? 1 : 0);
})();
