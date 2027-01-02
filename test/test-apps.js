'use strict';
// Pruebas de server/modules/sistema/apps.js (accesos rápidos configurables). spawn, tasklist y PowerShell van SIMULADOS:
// no abre programas ni extrae íconos reales. El favicon se pide a un servidor local de prueba.
// La silueta simulada: modo exe → PNG; modo img → PNG si la fuente es PNG, fallo (código 3, opaca) si es JPEG.
var fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto');
var appsLib = require('../server/modules/sistema/apps');
var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sdapps-')), pass = 0, fail = 0;
var PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a1c30000000049454e44ae426082', 'hex');
var GRANDE = Buffer.from(PNG); GRANDE.writeUInt32BE(180, 16);   // dice medir 180: no se dibuja nunca

function sha(s) { return crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 20); }
function t(n, c, x) { if (c) { pass++; console.log('  OK   ' + n); } else { fail++; console.log('  FALLA ' + n + (x === undefined ? '' : ': ' + x)); } }
function write(f, o) { fs.writeFileSync(f, typeof o === 'string' ? o : JSON.stringify(o)); var d = new Date(Date.now() + (++write.n) * 2000); fs.utimesSync(f, d, d); }
write.n = 0;

async function main() {
  console.log('Validación de apps.json');
  var w = [], v = appsLib.validate({ apps: [
    { id: 'discord', name: 'Discord', type: 'builtin' },
    { id: 'obs', name: 'OBS', type: 'exe', path: 'C:/Program Files/obs-studio/bin/64bit/obs64.exe', process: 'obs64.exe', args: ['--minimize-to-tray'], color: '#123' },
    { id: 'web', name: 'Web', type: 'url', url: 'https://example.com/a?x=1&y=2', icon: 'web.png' },
    { id: 'cs', name: 'CS2', type: 'steam', appid: 730 },
    { id: 'Malo', name: 'x', type: 'url', url: 'https://a.com' },
    { id: 'otro', name: 'Otro', type: 'builtin' },
    { id: 'js', name: 'JS', type: 'url', url: 'javascript:alert(1)' },
    { id: 'rel', name: 'Rel', type: 'exe', path: 'obs64.exe' },
    { id: 'lnka', name: 'Lnk', type: 'exe', path: 'C:\\x\\a.lnk', args: ['-a'] },
    { id: 'obs', name: 'Duplicado', type: 'url', url: 'https://b.com' },
    { id: 'col', name: 'Color', type: 'steam', appid: '440', color: 'red', icon: '../secreto.png' },
    { id: 'largo', name: 'Un nombre que tiene más de 24 letras', type: 'steam', appid: 1 },
    { id: 'sinid', name: 'Sin tipo' },
    { id: 'a5', name: 'A5', type: 'steam', appid: 5 }, { id: 'a6', name: 'A6', type: 'steam', appid: 6 },
    { id: 'a7', name: 'A7', type: 'steam', appid: 7 }, { id: 'a8', name: 'A8', type: 'steam', appid: 8 },
    { id: 'a9', name: 'A9', type: 'steam', appid: 9 }
  ] }, function (m) { w.push(m); });
  t('las entradas válidas se conservan en orden', v.length > 0 && v[v.length - 1].id === 'a9');
  (function () { // Dockit: hasta 20 accesos (GUIA-ESTILO.md, Inicio)
    var muchos = [], w2 = [], i; for (i = 0; i < 22; i++) muchos.push({ id: 'm' + i, name: 'M' + i, type: 'steam', appid: i + 1 });
    var v2 = appsLib.validate({ apps: muchos }, function (m) { w2.push(m); });
    t('el máximo es 20 accesos', appsLib.MAX === 20 && v2.length === 20 && v2[19].id === 'm19');
    t('el 21.º válido se ignora con aviso', w2.some(function (m) { return /m20/.test(m) && /máximo/.test(m); }) && w2.some(function (m) { return /m21/.test(m) && /máximo/.test(m); }));
  })();
  t('exe normaliza la ruta y guarda args/process', v[1].path === 'C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe' && v[1].process === 'obs64.exe' && v[1].args.length === 1 && v[1].color === '#123');
  t('url válida conserva la query con &', v[2].url === 'https://example.com/a?x=1&y=2' && v[2].icon === 'web.png');
  t('steam acepta appid numérico', v[3].appid === '730');
  t('id con mayúsculas se descarta', !v.some(function (x) { return x.id === 'Malo'; }) && w.some(function (m) { return /Malo/.test(m); }));
  t('builtin desconocido se descarta', !v.some(function (x) { return x.id === 'otro'; }));
  t('url javascript: se descarta', !v.some(function (x) { return x.id === 'js'; }));
  t('exe con ruta relativa se descarta', !v.some(function (x) { return x.id === 'rel'; }));
  t('args en .lnk se descarta', !v.some(function (x) { return x.id === 'lnka'; }));
  t('id repetido se descarta', v.filter(function (x) { return x.id === 'obs'; }).length === 1 && w.some(function (m) { return /repetido/.test(m); }));
  var col = v.filter(function (x) { return x.id === 'col'; })[0];
  t('color e icon inválidos se ignoran con aviso (la entrada queda)', col && !col.color && !col.icon && w.some(function (m) { return /color/.test(m); }) && w.some(function (m) { return /icon/.test(m); }));
  t('nombre de más de 24 caracteres se descarta', !v.some(function (x) { return x.id === 'largo'; }));
  t('sin type se descarta', !v.some(function (x) { return x.id === 'sinid'; }));
  t('sin lista "apps" devuelve null', appsLib.validate({ foo: 1 }, function () { }) === null);

  // Lo que sigue usa rutas de Windows; los accesos de Linux están en test-linux.js.
  if (process.platform !== 'win32') { console.log('\n' + pass + ' OK, ' + fail + ' fallas (solo la validación: lo demás es de Windows)'); process.exit(fail ? 1 : 0); }
  console.log('Lectura del archivo, relectura y lista pública');
  var file = path.join(tmp, 'apps.json'), dir = path.join(tmp, 'img'), logs = [], spawned = [], execs = [], running = {}, psCalls = [], frentes = [], ventana = {};
  fs.mkdirSync(dir);
  function execFile(cmd, args, opts, cb) {
    execs.push(cmd);
    if (cmd === 'tasklist') { var n = args[1].replace('IMAGENAME eq ', ''); return cb(null, running[n] ? n + '  1234 Console' : 'INFO: No tasks'); }
    if (cmd === 'powershell.exe' && opts.env && opts.env.SK_PROC) { frentes.push(opts.env.SK_PROC); return cb(null, ventana[opts.env.SK_PROC] ? 'ok\r\n' : ''); }
    if (cmd === 'powershell.exe') {
      var src = opts.env.SD_ICON_SRC, modo = opts.env.SD_ICON_MODO;
      psCalls.push({ args: args, timeout: opts.timeout, modo: modo, src: src, existe: fs.existsSync(src) });
      if (/roto/.test(src)) return cb(new Error('falló'));
      if (modo === 'img' && fs.readFileSync(src)[0] !== 0x89) { var er = new Error('opaca'); er.code = 3; return cb(er); }
      fs.writeFileSync(opts.env.SD_ICON_DST, PNG);
      // Color dominante simulado: amarillo claro (se tiene que oscurecer) para OBS, verde oscuro para el resto.
      fs.writeFileSync(opts.env.SD_ICON_DST + '.color', /obs/.test(src) ? '#ffee00' : '#106030');
      return cb(null, '');
    }
    cb(new Error('no simulado'));
  }
  var steamDir = path.join(tmp, 'steam');
  fs.mkdirSync(path.join(steamDir, 'appcache', 'librarycache', '730'), { recursive: true });
  fs.writeFileSync(path.join(steamDir, 'appcache', 'librarycache', '730', 'a'.repeat(40) + '.jpg'), Buffer.from('ffd8ffe000104a464946', 'hex'));
  var fav = http.createServer(function (req, res) {
    if (req.headers.host.indexOf('bien') === 0 || req.url === '/bien/favicon.ico' || req.url === '/grande/apple-touch-icon.png') { res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(/apple/.test(req.url) ? GRANDE : PNG); }
    if (req.url === '/grande/favicon.ico') { res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(PNG); }
    if (req.url === '/svg/favicon.ico') { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); return res.end('<svg xmlns="http://www.w3.org/2000/svg"></svg>'); }
    if (req.url === '/redir/favicon.ico') { res.writeHead(302, { Location: '/bien/favicon.ico' }); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<html></html>');
  });
  await new Promise(function (r) { fav.listen(4031, '127.0.0.1', r); });
  var A = appsLib.create({
    file: file, dir: dir, platform: 'win32', log: function (m) { logs.push(m); }, execFile: execFile, steamPath: steamDir,
    spawn: function (c, a, o) { spawned.push({ c: c, a: a, o: o }); return { on: function () { }, unref: function () { } }; },
    sitio: function (host) { return 'http://127.0.0.1:4031/' + host.split('.')[0]; }
  });
  t('sin apps.json usa los 4 builtin y lo avisa', A.list().map(function (x) { return x.id; }).join() === 'discord,steam,valorant,spotify' && logs.some(function (m) { return /no existe/.test(m); }));
  write(file, '{ roto');
  t('JSON roto usa los 4 builtin y lo avisa', A.list().length === 4 && logs.some(function (m) { return /no es JSON válido/.test(m); }));
  // Contenido inicial de los 4 de siempre (no se copia el apps.json real: el usuario puede haberle agregado accesos).
  write(file, { apps: appsLib.DEFAULTS });
  var pl = A.publicList();
  t('apps.json inicial = 4 builtin en orden con logo SVG y su color de marca', pl.map(function (x) { return x.id; }).join() === 'discord,steam,valorant,spotify' &&
    pl[0].icon === 'assets/logos/discord.svg' && pl[0].color === '#5863d4' && pl[0].type === 'builtin' && pl[0].name === 'Discord');

  var exe = path.join(tmp, 'Prog', 'obs64.exe'), lnk = path.join(tmp, 'Prog', 'Juego.lnk'), roto = path.join(tmp, 'Prog', 'roto.exe');
  fs.mkdirSync(path.dirname(exe)); fs.writeFileSync(exe, 'MZ'); fs.writeFileSync(lnk, 'L'); fs.writeFileSync(roto, 'MZ');
  fs.writeFileSync(path.join(dir, 'propio.png'), PNG);
  write(file, { apps: [
    { id: 'discord', name: 'Discord', type: 'builtin' },
    { id: 'obs', name: 'OBS', type: 'exe', path: exe, process: 'obs64.exe', args: ['--a'] },
    { id: 'libre', name: 'Libre', type: 'exe', path: exe },
    { id: 'juego', name: 'Juego', type: 'exe', path: lnk },
    { id: 'falta', name: 'Falta', type: 'exe', path: 'C:\\no\\existe\\nada.exe' },
    { id: 'web', name: 'Web', type: 'url', url: 'https://bien.example.com/buscar?q=a&b=c' },
    { id: 'cs', name: 'CS2', type: 'steam', appid: 730, icon: 'propio.png' },
    { id: 'roto', name: 'Roto', type: 'exe', path: roto, color: '#abcdef' }
  ] });
  pl = A.publicList();
  t('relee apps.json al cambiar la fecha de modificación', pl.length === 8 && pl[1].id === 'obs');
  var txt = JSON.stringify(pl);
  t('la lista pública no expone rutas, args ni URLs', txt.indexOf('Prog') < 0 && txt.indexOf('--a') < 0 && txt.indexOf('buscar') < 0 && txt.indexOf('example') < 0 && pl.every(function (x) { return Object.keys(x).join() === 'id,name,type,color,icon,propio,favorito' + (x.falta ? ',falta' : ''); }) && pl[1].falta && !pl[0].falta);
  t('color por defecto gris y color propio', pl[1].color === '#2a2a2e' && pl[7].color === '#abcdef');
  t('íconos automáticos van por /api/apps/icon con versión', /^\/api\/apps\/icon\?id=obs&v=[0-9a-f]+$/.test(pl[1].icon));

  console.log('Íconos');
  // Ícono a color cacheado con la clave vieja (sin estilo): no se tiene que servir más.
  fs.mkdirSync(path.join(dir, '.cache'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.cache', sha('exe|' + exe.toLowerCase())), Buffer.from('ffd8ffe000104a464946', 'hex'));
  var ic = await A.icon('obs');
  t('exe: silueta generada con PowerShell (PNG)', ic && ic.mime === 'image/png' && ic.buf.length === PNG.length);
  t('exe: modo exe, silueta.ps1 y timeout de 15 s', psCalls.length === 1 && psCalls[0].modo === 'exe' && psCalls[0].src === exe &&
    /silueta\.ps1$/.test(psCalls[0].args.slice(-1)[0]) && psCalls[0].timeout === 15000);
  t('clave de caché nueva (con estilo) distinta de la vieja', sha('dibujo1|exe|' + exe.toLowerCase()) !== sha('exe|' + exe.toLowerCase()) &&
    fs.existsSync(path.join(dir, '.cache', sha('dibujo1|exe|' + exe.toLowerCase()))));
  t('no quedan temporales de PowerShell en la caché', fs.readdirSync(path.join(dir, '.cache')).every(function (n) { return !/\.(ps\.png|src\.tmp)$/.test(n) && !/\.ps\.png\.color$/.test(n); }));
  var obs = A.publicList().filter(function (x) { return x.id === 'obs'; })[0], libre = A.publicList().filter(function (x) { return x.id === 'libre'; })[0];
  t('sin color: usa el dominante del ícono, oscurecido si es muy claro', /^#[0-9a-f]{6}$/.test(obs.color) && obs.color !== '#2a2a2e' && obs.color !== '#ffee00' && libre.color === obs.color);
  t('ya con su ícono no falta nada, y en blanco no va entero', !obs.falta && !obs.entero);
  t('PNG propio: se marca para mostrarlo entero; los automáticos no', A.publicList().filter(function (x) { return x.id === 'cs'; })[0].propio === true && obs.propio === false);
  var nps = execs.filter(function (c) { return c === 'powershell.exe'; }).length;
  ic = await A.icon('libre');
  t('exe con la misma ruta reutiliza la caché en disco', ic && execs.filter(function (c) { return c === 'powershell.exe'; }).length === nps);
  t('la caché queda en la carpeta .cache de los íconos', fs.readdirSync(path.join(dir, '.cache')).length >= 1);
  t('fallo de extracción → null', (await A.icon('roto')) === null);
  nps = execs.filter(function (c) { return c === 'powershell.exe'; }).length;
  await A.icon('roto');
  t('el fallo queda cacheado (no reintenta)', execs.filter(function (c) { return c === 'powershell.exe'; }).length === nps && A.publicList()[7].icon === null);
  nps = psCalls.length;
  ic = await A.icon('cs');
  t('icon propio de apps/iconos reemplaza al automático (sin pasar por la silueta)', ic && ic.mime === 'image/png' && ic.buf.equals(PNG) && psCalls.length === nps &&
    /^\/api\/apps\/icon\?id=cs&v=/.test(A.publicList()[6].icon));
  t('builtin sigue con su logo SVG', A.publicList()[0].icon === 'assets/logos/discord.svg' && A.publicList()[0].color === '#5863d4');
  ic = await A.icon('web');
  var pw = psCalls[psCalls.length - 1];
  t('url: favicon con alfa → silueta PNG (modo img, temporal borrado)', ic && ic.mime === 'image/png' && pw.modo === 'img' && pw.existe && !fs.existsSync(pw.src));
  t('id desconocido → sin ícono', (await A.icon('nada')) === null);

  console.log('Lanzamiento');
  var r = await A.launch(A.get('web'));
  var last = spawned[spawned.length - 1];
  t('url abre con rundll32 sin cmd y con la URL completa (&)', r.status === 200 && last.c === 'rundll32.exe' && last.a[0] === 'url.dll,FileProtocolHandler' && last.a[1] === 'https://bien.example.com/buscar?q=a&b=c');
  r = await A.launch(A.get('cs'));
  t('steam abre steam://rungameid/<appid>', r.status === 200 && spawned[spawned.length - 1].a[1] === 'steam://rungameid/730');
  running['obs64.exe'] = 1; var ns = spawned.length;
  r = await A.launch(A.get('obs'));
  t('exe con process corriendo → already y no abre otra', r.status === 200 && r.body.already === true && spawned.length === ns);
  ventana.obs64 = 1; ns = spawned.length;
  r = await A.launch(A.get('obs'), true);
  t('frente: con ventana la trae al frente (sin .exe) y no abre otra', r.body.already === true && r.body.frente === true && frentes[frentes.length - 1] === 'obs64' && spawned.length === ns);
  ventana.obs64 = 0;
  r = await A.launch(A.get('obs'), true);
  t('frente: sin ventana (en la bandeja) lo vuelve a abrir', r.body.already === true && spawned.length === ns + 1);
  running['obs64.exe'] = 0;
  r = await A.launch(A.get('obs'));
  last = spawned[spawned.length - 1];
  t('exe sin correr se abre con spawn directo y sus args', r.status === 200 && !r.body.already && last.c === exe && last.a.join() === '--a' && last.o.detached === true && last.o.stdio === 'ignore');
  var ST = { type: 'appx', name: 'Spotify', aumid: 'SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify' }, CALC = { type: 'appx', name: 'Calculadora', aumid: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' };
  ns = spawned.length; r = await A.launch(ST);
  t('Spotify de la Store cerrado: se abre', r.status === 200 && !r.body.already && spawned.length === ns + 1 && spawned[ns].a[0] === 'shell:AppsFolder\\' + ST.aumid);
  running['Spotify.exe'] = 1; ns = spawned.length; r = await A.launch(ST);
  t('Spotify de la Store abierto → already, sin tocar la PC', r.status === 200 && r.body.already === true && spawned.length === ns);
  r = await A.launch(ST, true);
  t('el mismo, desde «Probar» en la PC: Windows muestra el que hay', r.status === 200 && spawned.length === ns + 1);
  var spx = path.join(tmp, 'Spotify.lnk'); fs.writeFileSync(spx, 'x'); ns = spawned.length;
  r = await A.launch({ type: 'exe', name: 'Spotify', path: spx });
  t('acceso .lnk de Spotify sin process guardado y abierto → already', r.body.already === true && spawned.length === ns);
  running['Spotify.exe'] = 0; ns = spawned.length; r = await A.launch(CALC);
  t('las demás apps de la Store se abren siempre, como antes', !r.body.already && spawned.length === ns + 1);
  r = await A.launch(A.get('juego'));
  t('.lnk se abre con explorer.exe', r.status === 200 && spawned[spawned.length - 1].c === 'explorer.exe' && spawned[spawned.length - 1].a[0] === lnk);
  r = await A.launch(A.get('falta'));
  t('exe inexistente → 404 con el nombre', r.status === 404 && r.body.reason === 'No se encontró Falta en la PC');
  var B = appsLib.create({ file: file, dir: dir, platform: 'darwin', spawn: function () { throw new Error('no'); } });
  r = await B.launch(B.get('web'));
  t('fuera de Windows → 503', r.status === 503);
  t('fuera de Windows no hay ícono automático (no hay PowerShell para la silueta)', B.publicList()[1].icon === null && B.publicList()[5].icon === null &&
    B.publicList()[0].icon === 'assets/logos/discord.svg');

  write(file, { apps: [{ id: 'discord', name: 'Discord', type: 'builtin' }, { id: 'web2', name: 'Web2', type: 'url', url: 'https://mal.example.com/' }, { id: 'cs', name: 'CS2', type: 'steam', appid: 730 }, { id: 'web3', name: 'Web3', type: 'url', url: 'https://svg.example.com/' }] });
  nps = psCalls.length;
  ic = await A.icon('cs');
  t('steam: portada opaca (jpg) → fallo, la tablet muestra la inicial', ic === null && psCalls.length === nps + 1 && psCalls[nps].modo === 'img' &&
    A.publicList()[2].icon === null);
  nps = psCalls.length;
  t('favicon que no es imagen → null (sin PowerShell)', (await A.icon('web2')) === null && psCalls.length === nps);
  nps = psCalls.length;
  t('favicon SVG → null (sin PowerShell; la tablet muestra la inicial)', (await A.icon('web3')) === null && psCalls.length === nps);
  write(file, { apps: [{ id: 'g', name: 'Grande', type: 'url', url: 'https://grande.example.com/' }] });
  ic = null; var leido = null, tomar = execFile;
  execFile = function (c, a, o2, cb) { leido = fs.readFileSync(o2.env.SD_ICON_SRC); tomar(c, a, o2, cb); };
  var G2 = appsLib.create({ file: file, dir: path.join(tmp, 'g2'), platform: 'win32', execFile: execFile, sitio: function (h) { return 'http://127.0.0.1:4031/' + h.split('.')[0]; } });
  ic = await G2.icon('g');
  t('sitio: se queda con el ícono más grande de los dos', ic && leido && appsLib.lado(leido) === 180);
  t('el lado de cada formato', appsLib.lado(Buffer.from('000001000200' + '1010000000000000' + '0000000000000000' + '0000000000000000' + '0000000000000000', 'hex')) === 256 && appsLib.lado(Buffer.from('ffd8ffe00004abcdffc0000b080030004003', 'hex')) === 64 && appsLib.lado(Buffer.from('<svg></svg>')) === 0 && appsLib.lado(null) === 0);
  // La marca de los que ya estaban, una sola vez
  write(file, { apps: [{ id: 'a', name: 'EA Updater', type: 'exe', path: 'C:\\a.exe' }, { id: 'b', name: 'Blender 4.5', type: 'exe', path: 'C:\\b.exe', auto: true }, { id: 'c', name: 'Spotify', type: 'exe', path: 'C:\\c.exe', icon: 'x.png', color: '#123456' }, { id: 'd', name: 'Photoshop 2026', type: 'exe', path: 'C:\\d.exe', color: '#123456' }, { id: 'e', name: 'Captura', type: 'accion', accion: 'captura' }] });
  await G2.ponerMarcas();
  g = JSON.parse(fs.readFileSync(file, 'utf8'));
  t('a los que ya estaban se les busca la marca, menos a los que tienen otro ícono o van en automático a mano', g.marcas === true && g.apps.map(function (x) { return x.si || ''; }).join() === 'ea,,,tabler:brand-adobe-photoshop,' && g.apps[3].color === '#123456');
  delete g.apps[0].si; write(file, g); await G2.ponerMarcas();
  t('una sola vez', JSON.parse(fs.readFileSync(file, 'utf8')).apps[0].si === undefined);
  t('get de un id que ya no está → null', A.get('obs') === null);

  console.log('Edición desde la PC');
  var sm = path.join(tmp, 'menu'), sm2 = path.join(tmp, 'menu2');
  fs.mkdirSync(path.join(sm, 'OBS Studio'), { recursive: true }); fs.mkdirSync(sm2, { recursive: true });
  fs.writeFileSync(path.join(sm, 'OBS Studio', 'OBS Studio.lnk'), 'L'); fs.writeFileSync(path.join(sm, 'OBS Studio', 'Uninstall OBS.lnk'), 'L');
  fs.writeFileSync(path.join(sm, 'Árbol de Ñandú.lnk'), 'L'); fs.writeFileSync(path.join(sm2, 'obs studio.lnk'), 'L'); fs.writeFileSync(path.join(sm2, 'nota.txt'), 'x');
  fs.writeFileSync(path.join(sm2, 'Hades.url'), '[InternetShortcut]\r\nURL=steam://rungameid/1145360\r\n'); fs.writeFileSync(path.join(sm2, 'Sitio.url'), '[InternetShortcut]\r\nURL=https://example.com/\r\n');
  var file3 = path.join(tmp, 'ed', 'apps.json');
  var C = appsLib.create({ file: file3, dir: path.join(tmp, 'ed', 'iconos'), platform: 'darwin', startMenus: [sm, sm2] });
  var inst = C.installed();
  function clave(n) { return inst.filter(function (x) { return x.name === n; })[0].key; }
  t('instaladas: .lnk y juegos de Steam del menú Inicio, sin desinstaladores, enlaces web ni repetidos', inst.map(function (x) { return x.name; }).join() === 'Árbol de Ñandú,Hades,OBS Studio');
  t('instaladas: clave opaca, sin rutas', inst.every(function (x) { return Object.keys(x).join() === 'key,name,added' && /^[0-9a-f]{16}$/.test(x.key) && x.added === false; }));
  r = await C.save(['spotify', 'discord'], [clave('OBS Studio'), clave('Árbol de Ñandú'), clave('Hades'), clave('Hades')], ['steam', 'valorant']);
  var g = JSON.parse(fs.readFileSync(file3, 'utf8'));
  t('guardar sin apps.json: orden, quitar y agregar (sin repetir la misma clave)', r.status === 200 && g.apps.map(function (x) { return x.id; }).join() === 'spotify,discord,obs-studio,arbol-de-nandu,hades');
  t('lo agregado: exe con la ruta del .lnk y juego de Steam con su appid', g.apps[2].type === 'exe' && g.apps[2].path === path.join(sm, 'OBS Studio', 'OBS Studio.lnk') && g.apps[4].type === 'steam' && g.apps[4].appid === '1145360');
  t('la respuesta trae la lista pública nueva', r.body.apps.length === 5 && r.body.apps[3].name === 'Árbol de Ñandú');
  t('instaladas: marca las que ya están agregadas', C.installed().filter(function (x) { return x.added; }).length === 3);
  g.apps[0].color = '#123456'; g.extra = 1;
  g.apps.push({ id: 'larga', name: 'Un nombre que supera los veinticuatro', type: 'exe', path: 'C:\\x.exe' }, { id: 'spotify', name: 'Spoti 2', type: 'builtin' });
  fs.writeFileSync(file3, JSON.stringify(g));
  r = await C.save(['obs-studio', 'spotify'], [clave('OBS Studio')], ['discord']);
  g = JSON.parse(fs.readFileSync(file3, 'utf8'));
  t('conserva campos, entradas que la tablet no conoce y el primero de un id repetido', r.status === 200 && g.extra === 1 &&
    g.apps.map(function (x) { return x.id; }).join() === 'obs-studio,spotify,arbol-de-nandu,hades,larga,spotify,obs-studio-2' && g.apps[1].color === '#123456' && g.apps[1].name === 'Spotify');
  t('id desconocido → 400', (await C.save(['nada'], [], [])).status === 400);
  t('clave de instalada desconocida → 404', (await C.save([], ['ffffffffffffffff'], [])).status === 404);
  t('cuerpo inválido → 400', (await C.save('a', [], [])).status === 400 && (await C.save([], 'b', [])).status === 400 && (await C.save([], [], 'c')).status === 400);
  var antes = fs.readFileSync(file3, 'utf8');
  fs.writeFileSync(file3, antes.replace(/\]\s*,/, '],,'));
  r = await C.save([], [], ['spotify']);
  t('apps.json con error de sintaxis → 409 y no se escribe', r.status === 409 && fs.readFileSync(file3, 'utf8') === antes.replace(/\]\s*,/, '],,'));
  fs.writeFileSync(file3, JSON.stringify({ apps: Array(20).join('x,').split(',').map(function (x, i) { return { id: 'a' + i, name: 'A' + i, type: 'url', url: 'https://e.com/' }; }) }));
  t('con 20 guardados no se agrega → 400', (await C.save([], [clave('Hades')], [])).status === 400);
  // Inicio muestra 16, pero los guardados de más nunca se pierden.
  r = await C.save(['a19', 'a3'], [], [], ['a19', 'a18']);
  t('ordenar y marcar favoritos con 20 guardados conserva los 20', r.status === 200 && r.body.apps.length === 20 && JSON.parse(fs.readFileSync(file3, 'utf8')).apps.length === 20 && r.body.apps[0].id === 'a19');
  r = await C.save([], [], ['a0', 'a1', 'a2', 'a4']);
  t('con 16 no se agrega; con 15, sí', r.body.apps.length === 16 && (await C.save([], [clave('Hades')], [])).status === 400 && (await C.save([], [clave('Hades')], ['a6'])).body.apps.length === 16);
  // Favoritos
  fs.writeFileSync(file3, JSON.stringify({ apps: ['a', 'b', 'c', 'd', 'e', 'f'].map(function (x) { return { id: x, name: x.toUpperCase(), type: 'url', url: 'https://e.com/' }; }) }));
  function favs() { return C.list().filter(function (x) { return x.favorito; }).map(function (x) { return x.id; }).join(); }
  t('favoritos: sin la lista, los 4 primeros', favs() === 'a,b,c,d' && C.publicList()[0].favorito === true && C.publicList()[4].favorito === false);
  r = await C.save([], [], [], ['e', 'b']);
  t('favoritos: se guardan aparte del orden', r.status === 200 && JSON.parse(fs.readFileSync(file3, 'utf8')).favoritos.join() === 'e,b' && favs() === 'b,e');
  r = await C.save([], [], [], []);
  t('favoritos: se pueden desmarcar todos', r.status === 200 && favs() === '');
  t('favoritos: más de 4 o id desconocido → 400', (await C.save([], [], [], ['a', 'b', 'c', 'd', 'e'])).status === 400 && (await C.save([], [], [], ['zz'])).status === 400 && (await C.save([], [], ['a'], ['a'])).status === 400);
  await C.save([], [], [], ['a', 'c']);
  r = await C.save([], [], ['a']);
  t('favoritos: quitar un acceso lo saca de favoritos; sin fav se conservan', r.status === 200 && JSON.parse(fs.readFileSync(file3, 'utf8')).favoritos.join() === 'c' && favs() === 'c');
  t('no quedan temporales', !fs.existsSync(file3 + '.tmp'));

  console.log('\nTipos nuevos: Store, acciones, atajos, Escritorio; agregar y editar desde la tablet');
  var file4 = path.join(tmp, 'nu', 'apps.json'), esc = path.join(tmp, 'escritorio'), sp4 = [], ps4 = [];
  fs.mkdirSync(path.join(esc, 'Carpeta'), { recursive: true }); fs.mkdirSync(path.join(tmp, 'nu'));
  fs.writeFileSync(path.join(esc, 'Portable.lnk'), 'x'); fs.writeFileSync(path.join(esc, 'Carpeta', 'Adentro.lnk'), 'x');
  var D = appsLib.create({ file: file4, dir: path.join(tmp, 'nu', 'iconos'), platform: 'win32', startMenus: [sm], escritorios: [esc],
    startApps: function () { return Promise.resolve([{ Name: 'Calculadora', AppID: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' }, { Name: 'Raro', AppID: 'C:\\x.exe' }, { Name: 'OBS Studio', AppID: 'Obs.Studio_abcdefghijklm!App' }]); },
    spawn: function (c, a2) { sp4.push(c + ' ' + a2.join(' ')); return { on: function () { }, unref: function () { } }; },
    execFile: function (cmd, args, opts, cb) { ps4.push(opts.env && opts.env.SK_TECLAS); cb(null, 'ok\r\n'); } });
  fs.writeFileSync(file4, JSON.stringify({ apps: [
    { id: 'calc', name: 'Calculadora', type: 'appx', aumid: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' },
    { id: 'cap', name: 'Captura', type: 'accion', accion: 'captura' },
    { id: 'obsrec', name: 'Grabar', type: 'teclas', teclas: ['F9', 'Shift', 'ctrl'] },
    { id: 'mal1', name: 'X', type: 'accion', accion: 'formatear' },
    { id: 'mal2', name: 'X', type: 'teclas', teclas: ['ctrl', 'shift'] },
    { id: 'mal3', name: 'X', type: 'teclas', teclas: ['a', 'b'] },
    { id: 'mal4', name: 'X', type: 'appx', aumid: 'C:\\x.exe' }] }));
  var p4 = D.publicList();
  t('valida appx, accion y teclas; descarta los inválidos', p4.map(function (x) { return x.id; }).join() === 'calc,cap,obsrec');
  t('teclas ordenadas: modificadores en orden fijo y la tecla al final', D.get('obsrec').teclas.join() === 'ctrl,shift,f9' && p4[2].teclas.join() === 'ctrl,shift,f9');
  t('acción y atajo: glifo y color propio, sin imagen', p4[1].glifo === 'captura' && p4[1].accion === 'captura' && p4[1].color === '#4f5bd5' && p4[1].icon === null && p4[2].glifo === 'teclado');
  t('Store: ícono automático (no glifo)', /^\/api\/apps\/icon\?id=calc/.test(p4[0].icon) && p4[0].glifo === undefined);
  r = await D.launch(D.get('calc'));
  t('abrir una app de Store: explorer shell:AppsFolder', r.status === 200 && sp4.pop() === 'explorer.exe shell:AppsFolder\\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App');
  r = await D.launch(D.get('obsrec'));
  t('atajo: aprieta los códigos de tecla virtual en orden', r.status === 200 && ps4.pop() === '17,16,120');
  r = await D.launch(D.get('cap'));
  t('captura: Shift+Win+S', r.status === 200 && ps4.pop() === '16,91,83');
  r = await D.launch({ type: 'accion', accion: 'bloquear' });
  t('bloquear: LockWorkStation (no se puede simular Win+L)', r.status === 200 && sp4.pop() === 'rundll32.exe user32.dll,LockWorkStation');
  var antes4 = sp4.length + ps4.length;
  r = await D.launch({ type: 'accion', accion: 'control' });
  t('Control remoto: lo abre el dispositivo, en la PC no corre nada', r.status === 200 && sp4.length + ps4.length === antes4 && (await D.launch({ type: 'accion', accion: 'nada' })).status === 400);
  await D.tienda();
  var in4 = D.installed().map(function (x) { return x.name + (x.added ? '*' : ''); }).join();
  t('instaladas: suma el Escritorio (sin subcarpetas) y las de Store sin repetir nombres ni ids raros', in4 === 'Árbol de Ñandú,Calculadora*,OBS Studio,Portable');
  r = await D.save([], [], [], null, [{ type: 'url', name: 'Correo', url: 'https://mail.example.com/x' }, { type: 'accion', accion: 'descargas' }, { type: 'teclas', name: 'Mute OBS', teclas: ['alt', 'm', 'ctrl'] }]);
  var g4 = JSON.parse(fs.readFileSync(file4, 'utf8')).apps;
  t('nuevos desde la tablet: web, acción (nombre por defecto) y atajo ordenado', r.status === 200 && g4.slice(-3).map(function (x) { return x.id + ':' + x.type; }).join() === 'correo:url,descargas:accion,mute-obs:teclas' &&
    g4[g4.length - 2].name === 'Descargas' && g4[g4.length - 1].teclas.join() === 'ctrl,alt,m');
  t('nuevos inválidos → 400 con motivo', (await D.save([], [], [], null, [{ type: 'url', name: 'X', url: 'file:///c:/' }])).status === 400 &&
    (await D.save([], [], [], null, [{ type: 'exe', name: 'X', path: 'C:\\a.exe' }])).status === 400 && (await D.save([], [], [], null, [{ type: 'teclas', name: 'X', teclas: ['win'] }])).body.reason.length > 0);
  r = await D.save([], [], [], null, [], [{ id: 'calc', name: ' Calcu ', color: '#ABCDEF' }, { id: 'cap', color: '#123456' }]);
  g4 = JSON.parse(fs.readFileSync(file4, 'utf8')).apps;
  t('editar: nombre y color', r.status === 200 && g4[0].name === 'Calcu' && g4[0].color === '#abcdef' && g4[1].color === '#123456');
  r = await D.save([], [], [], null, [], [{ id: 'cap', color: null }]);
  t('editar: color null vuelve al automático', r.status === 200 && JSON.parse(fs.readFileSync(file4, 'utf8')).apps[1].color === undefined && D.publicList()[1].color === '#4f5bd5');
  t('editar inválido → 400', (await D.save([], [], [], null, [], [{ id: 'nada', name: 'x' }])).status === 400 && (await D.save([], [], [], null, [], [{ id: 'calc', name: '' }])).status === 400 &&
    (await D.save([], [], [], null, [], [{ id: 'calc', color: 'rojo' }])).status === 400);
  fs.mkdirSync(path.join(tmp, 'nu', 'iconos'), { recursive: true }); fs.writeFileSync(path.join(tmp, 'nu', 'iconos', 'sus.png'), PNG);
  fs.writeFileSync(file4, JSON.stringify({ apps: [{ id: 'sus', name: 'Suspender', type: 'accion', accion: 'suspender', icon: 'sus.png' }] }));
  p4 = D.publicList()[0];
  t('acción con ícono propio: sigue mandando accion (Suspender se confirma) y no manda glifo', p4.accion === 'suspender' && p4.glifo === undefined && p4.propio);
  var anda = false, F = appsLib.create({ file: file4, dir: path.join(tmp, 'nu', 'iconos'), platform: 'win32', startMenus: [], escritorios: [], startApps: function () { return anda ? Promise.resolve([{ Name: 'Calculadora', AppID: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' }]) : Promise.reject(new Error('x')); } });
  var f1 = await F.tienda(); anda = true; var f2 = await F.tienda();
  t('Store: si falla la lectura no queda en caché y se reintenta', f1.length === 0 && f2.length === 1);
  console.log('\nPágina de la PC: Simple Icons, ícono propio, detalle y Examinar');
  var marcas = require('../server/modules/sistema/marcas'), elegido = '', dirI = path.join(tmp, 'pc', 'iconos'), file5 = path.join(tmp, 'pc', 'apps.json');
  fs.mkdirSync(dirI, { recursive: true }); fs.writeFileSync(path.join(dirI, 'mio.png'), PNG); fs.writeFileSync(path.join(tmp, 'pc', 'OBS Studio.exe'), 'x');
  fs.writeFileSync(file5, JSON.stringify({ apps: [{ id: 'cl', name: 'Claude', type: 'url', url: 'https://claude.ai/nuevo?x=1', icon: 'mio.png' }, { id: 'st', name: 'S', type: 'accion', accion: 'captura', si: 'nohay' }] }));
  var P = appsLib.create({ file: file5, dir: dirI, platform: 'win32', startMenus: [], escritorios: [], startApps: function () { return Promise.resolve([]); }, execFile: function (c, a5, o5, cb) { cb(null, /examinar/.test(a5.join()) ? elegido : ''); } });
  t('marcas: busca por nombre u otro nombre y la igual va primera', marcas.buscar('claude', 5).marcas[0].slug === 'claude' && marcas.buscar('', 5).marcas.length === 0 && marcas.porNombre('google CHROME').slug === 'googlechrome' && marcas.porNombre('No Existe') === null && marcas.get('constructor') === null);
  function primeros(q) { return marcas.buscar(q, 8).marcas.map(function (x) { return x.slug; }); }
  t('símbolos: se buscan en español, a medio escribir y con varias palabras', primeros('calculadora')[0] === 'tabler:calculator' && primeros('calcul').indexOf('tabler:calculator') >= 0 && primeros('Captura')[0] === 'tabler:screenshot' && primeros('cámara')[0] === 'tabler:camera' && primeros('bloc de notas').indexOf('tabler:notes') >= 0 && primeros('carpeta').indexOf('tabler:folder') >= 0);
  t('símbolos: la marca exacta va antes, y las que Simple Icons no tiene salen de Tabler', primeros('spotify')[0] === 'spotify' && primeros('minecraft')[0] === 'tabler:brand-minecraft' && marcas.porNombre('Slack').slug === 'tabler:brand-slack' && marcas.porNombre('Calculator') === null);
  t('símbolos: SVG de línea blanca', /fill="none" stroke="#fff"/.test(marcas.svg('tabler:calculator')) && marcas.svg('tabler:nohay') === null);
  var d5 = P.detalle(), v5 = P.version();
  t('detalle: de dónde sale el ícono y qué abre, sin la dirección completa', d5[0].fuente === 'archivo' && d5[0].propio && d5[0].abre === 'claude.ai' && JSON.stringify(d5).indexOf('nuevo?x') < 0 && d5[1].fuente === 'auto');
  r = await P.save([], [], [], null, [], [{ id: 'cl', fuente: 'si', si: 'claude' }]);
  ic = await P.icon('cl'); d5 = P.detalle()[0];
  t('Simple Icons: SVG blanco y color de la marca oscurecido; el archivo propio no se pierde', r.status === 200 && ic.mime === 'image/svg+xml' && /fill="#fff"/.test(ic.buf) && d5.fuente === 'si' && !d5.propio && d5.conArchivo && /^#[0-9a-f]{6}$/.test(d5.color) && d5.color !== '#2a2a2e' && P.version() !== v5);
  await P.save([], [], [], null, [], [{ id: 'cl', fuente: 'auto' }]); var d6 = P.detalle()[0];
  await P.save([], [], [], null, [], [{ id: 'cl', fuente: 'archivo' }]); var d7 = P.detalle()[0];
  t('automático y archivo propio: se va y se vuelve', d6.fuente === 'auto' && d6.conArchivo && d7.fuente === 'archivo' && d7.propio);
  await P.save([], [], [], null, [], [{ id: 'st', fuente: 'si', si: 'tabler:screenshot' }]); d5 = P.detalle()[1];
  t('símbolo en una acción: conserva el color del acceso', d5.si === 'tabler:screenshot' && d5.color === '#4f5bd5' && !d5.deMarca && d5.glifo === undefined && d5.accion === 'captura');
  t('ícono inválido → 400', (await P.save([], [], [], null, [], [{ id: 'cl', fuente: 'si', si: 'nohay' }])).status === 400 && (await P.save([], [], [], null, [], [{ id: 'st', fuente: 'archivo' }])).status === 400);
  r = await P.subirIcono('st', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')); d5 = P.detalle()[1];
  t('subir ícono: queda en apps/iconos y la entrada lo usa', r.status === 200 && d5.fuente === 'archivo' && !d5.propio && d5.accion === 'captura' && fs.existsSync(path.join(dirI, 'st-propio.svg')));
  fs.writeFileSync(path.join(tmp, 'pc', 'lento.lnk'), 'x');
  var lento = appsLib.create({ file: file5, dir: dirI, platform: 'win32', startMenus: [path.join(tmp, 'pc')], escritorios: [], startApps: function () { return Promise.resolve([]); }, execFile: function (c, a5, o5, cb) { setTimeout(function () { cb(null, 'C:\\x\\lento.exe'); }, 60); } });
  var base5 = lento.version(), dos = await Promise.all([lento.save([], [lento.installed()[0].key], []), lento.save([], [], [], null, [], [{ id: 'cl', name: 'Nuevo' }])]);
  var f5 = JSON.parse(fs.readFileSync(file5, 'utf8')).apps;
  t('dos guardados a la vez: no se pisan', dos[0].status === 200 && dos[1].status === 200 && f5[0].name === 'Nuevo' && f5.some(function (x) { return x.name === 'lento'; }));
  t('versión vieja → 409 sin tocar nada; con la actual guarda', (await lento.save(['st', 'cl'], [], [], null, [], [], base5)).status === 409 && JSON.parse(fs.readFileSync(file5, 'utf8')).apps[0].id === 'cl' && (await lento.save([], [], [], null, [], [], dos[1].body.v)).status === 200);
  t('icon inválido por la API → 400', (await P.save([], [], [], null, [], [{ id: 'st', archivo: { x: 1 } }])).status === 400);
  t('subir ícono inválido → 400', (await P.subirIcono('st', Buffer.from('hola mundo'))).status === 400 && (await P.subirIcono('../x', PNG)).status === 400);
  r = await P.examinar(); elegido = path.join(tmp, 'pc', 'OBS Studio.exe') + '\r\n'; var r6 = await P.examinar();
  t('Examinar: cancelar no agrega; elegir devuelve clave y nombre, sin la ruta', r.body.cancelado === true && r6.body.name === 'OBS Studio' && !!r6.body.key && JSON.stringify(r6.body).indexOf('pc') < 0);
  r = await P.save([], [r6.body.key], []); g4 = JSON.parse(fs.readFileSync(file5, 'utf8')).apps.pop();
  t('agregar lo elegido: ruta, proceso e ícono de la marca con el mismo nombre', r.status === 200 && g4.path === elegido.trim() && g4.process === 'OBS Studio.exe' && g4.si === 'obsstudio');

  t('no quedan temporales (nuevos)', !fs.existsSync(file4 + '.tmp'));

  if (process.platform === 'win32') await dibujos(tmp);
  fav.close();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* temporal */ }
  console.log('\n' + pass + ' OK, ' + fail + ' fallas');
  process.exit(fail ? 1 : 0);
}
// Cómo decide silueta.cs, con imágenes inventadas y el PowerShell de verdad.
async function dibujos(tmp) {
  console.log('El dibujo de cada ícono (silueta.cs)');
  var zlib = require('zlib'), dir = path.join(tmp, 'dib');
  fs.mkdirSync(dir);
  function crc(b) { var c = -1, i, k; for (i = 0; i < b.length; i++) { c ^= b[i]; for (k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; }
  function parte(n, d) { var b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(n, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(crc(b.slice(4, 8 + d.length)), 8 + d.length); return b; }
  function png(n, f) {   // f(x, y) → [r, g, b, a]
    var d = Buffer.alloc(n * (n * 4 + 1)), h = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 6, 0, 0, 0]), x, y;
    h.writeUInt32BE(n, 0); h.writeUInt32BE(n, 4);
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) Buffer.from(f(x, y)).copy(d, y * (n * 4 + 1) + 1 + x * 4);
    return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), parte('IHDR', h), parte('IDAT', zlib.deflateSync(d)), parte('IEND', Buffer.alloc(0))]);
  }
  function r(x, y) { return Math.sqrt((x - 128) * (x - 128) + (y - 128) * (y - 128)); }
  var NADA = [0, 0, 0, 0];
  function correr(nombre, f) {
    var src = path.join(dir, nombre + '.png'), dst = path.join(dir, nombre + '.out.png');
    fs.writeFileSync(src, png(256, f));
    return new Promise(function (ok) {
      require('child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, '../server/modules/sistema/silueta.ps1')],
        { windowsHide: true, timeout: 30000, env: Object.assign({}, process.env, { SD_ICON_MODO: 'img', SD_ICON_SRC: src, SD_ICON_DST: dst }) }, function (e) {
          ok(e ? 'sale con ' + e.code : fs.existsSync(dst) && fs.readFileSync(dst + '.color', 'utf8'));
        });
    });
  }
  function azul(c) { return /^#(1[a-f]|2[0-3])5[6-9a-f][9a][0-9a-f]$/.test(c); }   // al achicar, el borde lo mueve apenas
  var h = await Promise.all([
    correr('disco', function (x, y) { return r(x, y) > 120 ? NADA : r(x, y) < 50 ? [255, 255, 255, 255] : [208, 0, 32, 255]; }),
    correr('suelto', function (x, y) { return r(x, y) < 110 && r(x, y) > 88 ? [30, 90, 160, 255] : NADA; }),
    correr('colores', function (x, y) { return x < 128 ? (y < 128 ? [240, 60, 40, 255] : [40, 160, 80, 255]) : y < 128 ? [250, 190, 20, 255] : [50, 110, 230, 255]; }),
    correr('negro', function (x, y) { return r(x, y) < 50 ? [40, 200, 120, 255] : [8, 8, 10, 255]; }),
    correr('vacio', function () { return NADA; }),
    correr('marco', function (x, y) { return x < 2 || y < 2 || x > 253 || y > 253 ? [150, 150, 150, 255] : r(x, y) < 24 && r(x, y) > 16 ? [30, 90, 160, 255] : NADA; })
  ]);
  t('un disco con un dibujo blanco: el fondo es el del disco', h[0] === '#d00020', h[0]);
  t('un solo color sobre transparente: la silueta', azul(h[1]), h[1]);
  t('varios colores: el original, con el color que manda', /^#26252b color #[0-9a-f]{6}$/.test(h[2]), h[2]);
  t('casi negro con un dibujo de color: va el del dibujo, oscurecido', /^#[0-9a-f]{6}$/.test(h[3]) && parseInt(h[3].slice(3, 5), 16) > parseInt(h[3].slice(1, 3), 16) + 60, h[3]);
  t('vacío: sin ícono', h[4] === 'sale con 4', h[4]);
  t('el marco gris de los chicos no cuenta', azul(h[5]), h[5]);

  // Suspender, con el PowerShell de verdad y por el mismo camino, pero con una orden inofensiva: nunca la suspensión.
  async function suspende(orden, listo) {
    var l = [], fin = Date.now() + 20000;
    await appsLib.create({ file: path.join(tmp, 'sin.json'), dir: tmp, platform: 'win32', log: function (m) { l.push(m); }, ordenSuspender: orden }).launch({ type: 'accion', accion: 'suspender' });
    while (!listo(l) && Date.now() < fin) await new Promise(function (ok) { setTimeout(ok, 100); });
    return l.join(' | ');
  }
  var simulador = process.env.DOCKIT_SUSPENDER_HELPER, marca = path.join(tmp, 'suspendida');
  delete process.env.DOCKIT_SUSPENDER_HELPER;
  await suspende("Add-Type -AssemblyName System.Windows.Forms; [IO.File]::WriteAllText('" + marca.replace(/'/g, "''") + "', [string][System.Windows.Forms.PowerState]::Suspend)", function () { return fs.existsSync(marca) && fs.statSync(marca).size; });
  t('suspender: PowerShell ejecuta la orden', fs.existsSync(marca) && fs.readFileSync(marca, 'utf8') === 'Suspend');
  h = await suspende("throw 'no se pudo'", function (l) { return l.length; });
  t('suspender: si falla, queda en el registro', /^No se pudo suspender la PC: .*no se pudo/.test(h), h);
  if (simulador) process.env.DOCKIT_SUSPENDER_HELPER = simulador;
}
main().catch(function (e) { console.error(e); process.exit(1); });
