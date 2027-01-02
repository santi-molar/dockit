'use strict';
// Prueba el instalador de verdad (npm run test:instalador): instala una versión, la actualiza desde /pc contra un GitHub
// simulado y la desinstala. Tarda cerca de un minuto y necesita Inno Setup y los paquetes de app\paquetes. Arma los dos
// instaladores con -Prueba: otro nombre, otro identificador y otra clave de inicio, así no toca un Dockit instalado.
var fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), http = require('http'), crypto = require('crypto');
var testSrv = require('./test-server'), RAIZ = path.join(__dirname, '..'), ok = 0, mal = 0, CLAVE = 'HKCU\\Software\\DockitPrueba';
var P = JSON.parse(fs.readFileSync(path.join(RAIZ, 'producto.json'), 'utf8')), N = require('../web/novedades.json'), VIEJA = N.versiones[1].v, NUEVA = require('../package.json').version;
function t(n, c, d) { if (c) { ok++; console.log('  OK   ' + n); } else { mal++; console.log('  FALLA ' + n + (d ? ': ' + d : '')); } }
function espera(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
async function hasta(fn, ms) { var fin = Date.now() + ms, v; while (!(v = await fn()) && Date.now() < fin) await espera(200); return v; }
function correr(exe, args, env) { return new Promise(function (si) { var h = cp.spawn(exe, args, { env: env || process.env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }), s = ''; h.stdout.on('data', function (c) { s += c; }); h.stderr.on('data', function (c) { s += c; }); h.on('error', function (e) { si({ codigo: -1, salida: e.message }); }); h.on('exit', function (c) { si({ codigo: c, salida: s }); }); }); }
function ps(script, args) { return correr('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(RAIZ, script)].concat(args || [])); }
// Lo que tiene que ofrecer según el servicio de temperaturas que ya tenga esta PC (el de verdad: la prueba no lo toca).
function sensores(inst) {
  function leer(d) { try { return fs.readFileSync(path.join(d, 'version.txt'), 'utf8').trim(); } catch (e) { return ''; } }
  var trae = leer(path.join(inst, 'sensores')), hay = leer(path.join(process.env.ProgramW6432 || process.env.ProgramFiles, P.nombre + ' Sensores'));
  return !trae ? 'falta en el paquete' : !hay ? 'instalar' : hay === trae ? null : 'actualizar';
}
function enInicio() { return cp.spawnSync('reg.exe', ['query', CLAVE + '\\Run', '/v', P.nombre]).status === 0; }

(async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dockit-inst-')), inst = path.join(dir, 'Dockit ñandú'), datos = path.join(dir, 'datos'), exe = path.join(inst, P.nombre + '.exe'), sil = ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'];
  var puerto = testSrv.guard(await testSrv.freePort()), env = {}, k, r, j, gh, falso, sha = '', setup = path.join(dir, P.nombre + '-Setup-' + NUEVA + '.exe'), base = 'http://127.0.0.1:' + puerto;
  function api(m, u, b) { return fetch(base + '/api/instalacion' + u, { method: m, headers: { 'X-Dockit': '1' }, body: b ? JSON.stringify(b) : undefined }).then(function (x) { return x.json(); }, function () { return null; }); }
  // Lo de la persona, para ver que la actualización lo deja igual: configuración, accesos, notas, fotos y WiFi (con su certificado).
  function pedir(u, b) { return fetch(base + u, { method: b ? 'POST' : 'GET', headers: { 'X-Dockit': '1' }, body: Buffer.isBuffer(b) ? b : b && JSON.stringify(b) }).then(function (x) { return x.json(); }); }
  async function suyo() { var w = ['wifi.json', 'wifi-certificado.json'].map(function (f) { return fs.readFileSync(path.join(datos, f), 'utf8'); }), l = []; for (var u of ['/api/config', '/api/interfaz', '/api/apps', '/api/notas']) l.push(await pedir(u)); delete l[0].version; return JSON.stringify([l, w, fs.readdirSync(path.join(datos, 'fotos'))]); }
  function fase(f, ms) { return hasta(async function () { var x = await api('GET', ''); return x && x.actualizaciones && x.actualizaciones.fase === f && x; }, ms); }
  try {
    r = await ps('app/compilar.ps1');
    if (r.codigo) throw new Error(r.salida);
    r = await Promise.all([VIEJA, NUEVA].map(function (v) { return ps('instalador/armar.ps1', ['-Prueba', '-Rapido', '-SinCompilar', '-Version', v, '-Salida', dir]); }));
    if (r[0].codigo || r[1].codigo) throw new Error(r[0].salida + r[1].salida);
    sha = crypto.createHash('sha256').update(fs.readFileSync(setup)).digest('hex');
    gh = http.createServer(function (q, s) {
      if (q.url === '/repos/' + P.repositorio + '/releases/latest') return s.end(JSON.stringify({ tag_name: 'v' + NUEVA, body: require('../scripts/novedades').texto(N, NUEVA, path.basename(setup), sha), assets: [{ name: path.basename(setup), size: fs.statSync(setup).size, digest: 'sha256:' + sha, browser_download_url: 'http://127.0.0.1:' + gh.address().port + '/' + P.repositorio + '/releases/download/v' + NUEVA + '/' + path.basename(setup) }] }));
      if (/\/releases\/download\//.test(q.url)) return fs.createReadStream(setup).pipe(s);
      s.statusCode = 404; s.end();
    });
    await new Promise(function (si) { gh.listen(0, '127.0.0.1', si); });
    for (k in process.env) if (k.indexOf('DOCKIT_') !== 0 && k.indexOf('SPOTIFY_') !== 0) env[k] = process.env[k];
    Object.assign(env, { DOCKIT_PORT: String(puerto), DOCKIT_DATA_DIR: datos, DOCKIT_CLAUDE_DIR: path.join(dir, 'claude'), DOCKIT_LANG: 'es', DOCKIT_WARM: '0', DOCKIT_ADB: '0', DOCKIT_THERMALS: 'off', DOCKIT_MEDIA: 'off', DOCKIT_NOTIFICATIONS: 'off', DOCKIT_RUN_BASE: CLAVE,
      DOCKIT_GITHUB_BASE: 'http://127.0.0.1:' + gh.address().port, DOCKIT_GITHUB_ESPERA: '1000', DOCKIT_WIFI_HOST: '127.0.0.1', DOCKIT_WIFI_PORT: String(testSrv.guard(await testSrv.freePort())) });

    r = await correr(path.join(dir, P.nombre + '-Setup-' + VIEJA + '.exe'), sil.concat('/TASKS=inicio', '/DIR=' + inst), env);
    t('instala sin administrador', r.codigo === 0 && fs.existsSync(exe) && fs.existsSync(path.join(inst, 'node', 'node.exe')) && fs.existsSync(path.join(inst, 'adb', 'adb.exe')), String(r.codigo));
    t('deja solo lo necesario', !['.env', 'test', 'docs', 'launcher', 'app'].some(function (x) { return fs.existsSync(path.join(inst, x)); }) && ['LICENSE', 'WebView2-LICENSE.txt', 'WebView2-NOTICE.txt'].every(function (x) { return fs.existsSync(path.join(inst, x)); }) && ['Node.js', 'MPL-2.0', 'PawnIO', 'dotnet'].every(function (x) { return fs.existsSync(path.join(inst, 'licencias', x + '.txt')); }) && JSON.parse(fs.readFileSync(path.join(inst, 'apk', 'dockit-launcher.json'), 'utf8')).codigo > 0 && fs.existsSync(path.join(inst, 'apk', 'dockit-launcher.apk')));
    t('lo pone a iniciar con Windows', enInicio());
    cp.spawn(exe, ['--bandeja'], { env: env, stdio: 'ignore', detached: true }).unref();
    j = await fase('hay', 20000);
    t('arranca con su propio Node y encuentra la versión nueva', j && j.version === VIEJA && j.actualizaciones.nueva === NUEVA && j.sensores === sensores(inst), JSON.stringify(j));
    t('instalación nueva: sin novedades que contar, pero con lo que trae la nueva', j && !j.novedades.length && j.actualizaciones.notas.es.length && j.actualizaciones.notas.en.length, JSON.stringify(j));
    t('sabe que inicia con Windows', j && j.inicio === true);
    j = await api('POST', '/inicio', { activo: false });
    t('se apaga desde la página', j && j.inicio === false && !enInicio());
    j = await api('POST', '/inicio', { activo: true });
    t('y se vuelve a prender, con acentos en la ruta', j && j.inicio === true && enInicio());
    cp.spawnSync('reg.exe', ['add', CLAVE + '\\Explorer\\StartupApproved\\Run', '/v', P.nombre, '/t', 'REG_BINARY', '/d', '030000000000000000000000', '/f']);
    await api('POST', '/inicio', { activo: false });

    sha = sha.replace(/^./, function (c) { return c === '0' ? '1' : '0'; });
    await api('POST', '/buscar'); await api('POST', '/actualizar');
    j = await hasta(async function () { var x = await api('GET', ''); return x && x.actualizaciones.error && x; }, 20000);
    t('si el instalador no coincide, no lo abre', j && j.version === VIEJA && j.actualizaciones.fase === 'hay' && !fs.existsSync(path.join(datos, 'actualizacion')), JSON.stringify(j));
    sha = crypto.createHash('sha256').update(fs.readFileSync(setup)).digest('hex');

    // Algo tiene tomado un archivo: el instalador no puede terminar y tiene que volver lo que estaba.
    falso = cp.spawn('powershell.exe', ['-NoProfile', '-Command', "$f = [IO.File]::Open('" + path.join(inst, 'producto.json') + "', 'Open', 'Read', 'Read'); 'listo'; Start-Sleep 90"], { stdio: ['ignore', 'pipe', 'ignore'] });
    await new Promise(function (si) { falso.stdout.once('data', si); });
    await api('POST', '/buscar'); await api('POST', '/actualizar');
    j = await hasta(async function () { var x = await api('GET', ''); return x && /última actualización/.test(x.actualizaciones.error) && x; }, 60000);
    t('con un archivo tomado no cambia nada, lo dice y no cuenta novedades', j && j.version === VIEJA && !j.novedades.length && !fs.existsSync(path.join(inst, 'anterior')) && fs.existsSync(path.join(inst, 'web', 'index.html')), JSON.stringify(j));
    falso.kill();
    await fase('hay', 15000);
    // Lo mismo, pero el instalador se corta a mitad de la copia.
    r = cp.spawn(setup, sil.concat('/ACTUALIZAR=1', '/DIR=' + inst), { env: env, stdio: 'ignore' });
    k = await hasta(function () { return fs.existsSync(path.join(inst, 'node', 'node.exe')) && fs.existsSync(path.join(inst, 'anterior', 'node')); }, 20000);
    cp.spawnSync('taskkill', ['/T', '/F', '/PID', String(r.pid)]);
    t('cortado de golpe, queda aparte la versión que estaba', k && fs.existsSync(path.join(inst, 'anterior', 'package.json')));
    r = await correr(path.join(dir, P.nombre + '-Setup-' + VIEJA + '.exe'), sil.concat('/ACTUALIZAR=1', '/DIR=' + inst), env);
    t('y se puede volver a instalar', r.codigo === 0 && !fs.existsSync(path.join(inst, 'anterior')) && await fase('hay', 20000), String(r.codigo));

    await pedir('/api/notas', { id: 'a1', k: 'texto', c: 'rosa', s: 1, x: 20, y: 20, g: 0, z: 1, t: 'Comprar yerba' });
    await pedir('/api/apps/save', { order: (await pedir('/api/apps')).apps.map(function (x) { return x.id; }), nuevos: [{ type: 'url', name: 'Mi sitio', url: 'http://127.0.0.1:9/' }] });
    r = await pedir('/api/fotos/imagen', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]));
    await pedir('/api/config', { interfaz: Object.assign((await pedir('/api/config')).interfaz, { tema: 'lavanda', fotos: { l: [{ i: r.img, x: 50, y: 50 }], forma: 'cuadro', cada: 300 } }) });
    await pedir('/api/wifi', { activo: true });
    await hasta(function () { return fs.existsSync(path.join(datos, 'wifi-certificado.json')); }, 5000);
    var antes = await suyo();

    // Un archivo que la versión nueva no trae, y un "adb" propio que quedó abierto (Node con otro nombre).
    fs.writeFileSync(path.join(inst, 'web', 'viejo.js'), '');
    fs.copyFileSync(process.execPath, path.join(inst, 'adb', 'adb.exe'));
    falso = cp.spawn(path.join(inst, 'adb', 'adb.exe'), ['-e', 'setInterval(function () {}, 1000)'], { stdio: 'ignore' });
    await api('POST', '/buscar'); await api('POST', '/actualizar');
    j = await hasta(async function () { var x = await api('GET', ''); return x && x.version === NUEVA && x; }, 60000);
    t('se actualiza y se vuelve a abrir sola', j, JSON.stringify(await api('GET', '')));
    r = await suyo(); t('con todo lo de la persona: accesos, notas, fotos, tema y WiFi', r === antes && /Comprar yerba/.test(r) && /Mi sitio/.test(r) && /BEGIN/.test(r) && fs.readdirSync(path.join(datos, 'fotos')).length === 1, antes + '\n' + r);
    t('y tiene para contar las novedades de la nueva', j && j.novedades.join() === N.versiones[0].v, JSON.stringify(j && j.novedades));
    t('cierra su adb y lo reemplaza', falso.exitCode !== null || falso.signalCode !== null ? fs.statSync(path.join(inst, 'adb', 'adb.exe')).size < 2e7 : false);
    t('no deja archivos de la versión anterior', !fs.existsSync(path.join(inst, 'web', 'viejo.js')) && fs.existsSync(path.join(inst, 'web', 'index.html')));
    t('respeta que no inicie con Windows', j && j.inicio === false && !enInicio());
    j = await fase('aldia', 15000);
    t('la versión nueva dice que está al día', j);
    t('borra el instalador que bajó', await hasta(function () { return !fs.existsSync(path.join(datos, 'actualizacion')); }, 5000));

    // Una instalación rota se tiene que poder reparar, y una carpeta ajena no se toca.
    await correr(exe, ['--salir'], env);
    fs.rmSync(path.join(inst, 'server'), { recursive: true });
    // Y con un archivo tomado por un momento, como hace un antivirus: insiste hasta que se suelta.
    falso = cp.spawn(path.join(inst, 'node', 'node.exe'), ['-e', 'setTimeout(function () {}, 5000)'], { stdio: 'ignore' });
    r = await correr(setup, sil.concat('/LOG=' + path.join(dir, 'reparar.log'), '/DIR=' + inst), env);
    t('se reinstala sobre una instalación rota, aunque haya algo tomado un momento', r.codigo === 0 && fs.existsSync(path.join(inst, 'server', 'index.js')), r.codigo + (r.codigo ? '\n' + fs.readFileSync(path.join(dir, 'reparar.log'), 'utf8').slice(-1500) : ''));
    fs.mkdirSync(path.join(dir, 'ajena', 'web'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'ajena', 'web', 'mio.txt'), '');
    r = await correr(setup, sil.concat('/DIR=' + path.join(dir, 'ajena')), env);
    t('no se instala en una carpeta con otros archivos', r.codigo !== 0 && fs.readdirSync(path.join(dir, 'ajena')).join() === 'web' && fs.existsSync(path.join(dir, 'ajena', 'web', 'mio.txt')), String(r.codigo));
    cp.spawn(exe, ['--bandeja'], { env: env, stdio: 'ignore', detached: true }).unref();
    await fase('aldia', 20000);

    await api('POST', '/inicio', { activo: true });
    // Con los permisos de Claude Code prendidos: lo que agregó Dockit se va con él y lo ajeno queda.
    fs.mkdirSync(env.DOCKIT_CLAUDE_DIR, { recursive: true }); fs.writeFileSync(path.join(env.DOCKIT_CLAUDE_DIR, 'settings.json'), '{"theme":"dark"}');
    r = await (await fetch(base + '/api/claude/opciones', { method: 'POST', headers: { 'X-Dockit': '1' }, body: '{"permisos":true}' })).json();
    j = fs.readFileSync(path.join(env.DOCKIT_CLAUDE_DIR, 'settings.json'), 'utf8');
    r = await correr(path.join(inst, 'unins000.exe'), sil, env);
    t('al desinstalar, sale de la configuración de Claude Code', /PermissionRequest/.test(j) && await hasta(function () { return fs.readFileSync(path.join(env.DOCKIT_CLAUDE_DIR, 'settings.json'), 'utf8') === '{\n  "theme": "dark"\n}\n'; }, 10000), j);
    t('se desinstala: cierra Dockit y no deja archivos', await hasta(async function () { return !fs.existsSync(exe) && !(await api('GET', '')); }, 20000) && await hasta(function () { return !fs.existsSync(inst); }, 5000), fs.existsSync(inst) ? fs.readdirSync(inst).join() : '');
    t('quita el inicio con Windows y conserva los datos', !enInicio() && fs.existsSync(path.join(datos, 'dockit.log')));
  } catch (e) { t('sin errores', false, e.stack); }
  if (falso) falso.kill();
  if (gh) { gh.close(); gh.closeAllConnections(); }
  if (fs.existsSync(path.join(inst, 'unins000.exe'))) await correr(path.join(inst, 'unins000.exe'), sil, env);
  cp.spawnSync('reg.exe', ['delete', CLAVE, '/f']);
  await espera(1500);
  if (mal && fs.existsSync(path.join(datos, 'dockit.log'))) console.log(fs.readFileSync(path.join(datos, 'dockit.log'), 'utf8').slice(-2000));
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch (e) { console.log('Quedó ' + dir); }
  console.log('\n' + ok + ' OK, ' + mal + ' fallas');
  process.exit(mal ? 1 : 0);
})();
