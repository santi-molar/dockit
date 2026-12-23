'use strict';
// Prueba la app de la PC de verdad (app\build\Dockit.exe): npm run test:app, después de app\compilar.ps1.
// Abre por unos segundos un ícono en la bandeja y una ventana. Usa puertos libres y una carpeta temporal: no toca el
// Dockit instalado ni el 3000. La página de la ventana se mira por el puerto de depuración de WebView2.
var fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), http = require('http');
var testSrv = require('./test-server'), RAIZ = path.join(__dirname, '..'), ok = 0, mal = 0;
var EXE = path.join(RAIZ, 'app', 'build', JSON.parse(fs.readFileSync(path.join(RAIZ, 'producto.json'), 'utf8')).nombre + '.exe');
function t(n, c, d) { if (c) { ok++; console.log('  OK   ' + n); } else { mal++; console.log('  FALLA ' + n + (d ? ': ' + d : '')); } }
function espera(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
async function hasta(fn, ms) { var fin = Date.now() + ms, v; while (!(v = await fn()) && Date.now() < fin) await espera(100); return v; }
if (!fs.existsSync(EXE)) { console.log('Falta ' + EXE + ': compilalo con app\\compilar.ps1'); process.exit(1); }

(async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dockit-exe-')), puerto = await testSrv.freePort(), depurar = await testSrv.freePort(), env = {}, k, app, app2, r, pag, tapon, abiertas = [];
  for (k in process.env) if (k.indexOf('DOCKIT_') !== 0 && k.indexOf('SPOTIFY_') !== 0) env[k] = process.env[k];
  Object.assign(env, { DOCKIT_PORT: String(testSrv.guard(puerto)), DOCKIT_DATA_DIR: dir, DOCKIT_SIN_ENV: '1', DOCKIT_LANG: 'es', DOCKIT_WARM: '0', DOCKIT_ADB: '0', DOCKIT_PERF: '1', DOCKIT_THERMALS: 'off',
    DOCKIT_MEDIOS_HELPER: path.join(__dirname, 'mocks', 'mock-medios.js'), WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + depurar });
  function abrir(args) { var h = cp.spawn(EXE, args || [], { env: env, stdio: 'ignore' }); h.codigo = null; h.on('exit', function (c) { h.codigo = c; }); abiertas.push(h); return h; }
  function vive() { return fetch('http://127.0.0.1:' + puerto + '/api/meta').then(function (x) { return x.ok; }, function () { return false; }); }
  function pagina() { return fetch('http://127.0.0.1:' + depurar + '/json').then(function (x) { return x.json(); }).then(function (l) { return l.filter(function (p) { return p.type === 'page' && p.url.indexOf(':' + puerto + '/pc') > 0; })[0]; }, function () { return null; }); }
  // Una expresión en la página de la ventana. null si no contesta en 2 s (dormida). Necesita Node 22 (WebSocket).
  function evaluar(p, e) {
    return new Promise(function (si) {
      var w = new WebSocket(p.webSocketDebuggerUrl), fin = setTimeout(function () { si(null); w.close(); }, 2000);
      w.onopen = function () { w.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: e } })); };
      w.onmessage = function (m) { var d = JSON.parse(m.data); if (d.id !== 1) return; clearTimeout(fin); w.close(); si(d.result.result.value); };
      w.onerror = function () { clearTimeout(fin); si(null); };
    });
  }
  function pedidos() { return (fs.readFileSync(path.join(dir, 'dockit.log'), 'utf8').match(/\[perf\] GET \/api\/(config|apps|wifi)/g) || []).length; }
  function fin(h, ms) { return hasta(function () { return h.codigo !== null; }, ms); }
  function hijos(h) { return cp.execFileSync('powershell.exe', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process -Filter \"ParentProcessId=" + h.pid + " AND Name='node.exe'\" | ForEach-Object { $_.ProcessId }"], { encoding: 'utf8' }).trim().split(/\s+/).filter(Boolean).map(Number); }
  try {
    app = abrir(['--bandeja']);
    t('--bandeja: arranca el servidor', await hasta(vive, 15000));
    t('--bandeja: no crea la ventana', !(await pagina()));
    function atajo(b) { return fetch('http://127.0.0.1:' + puerto + '/api/notas/atajo', b ? { method: 'POST', headers: { 'X-Dockit': '1' }, body: JSON.stringify(b) } : {}).then(function (x) { return x.json(); }); }
    r = await atajo();
    t('nota rápida: la app pide su atajo a Windows', r.estado === 'bien' || r.estado === 'ocupado', JSON.stringify(r));   // ocupado: con otro Dockit abierto
    r = await atajo({ teclas: ['ctrl', 'alt', 'shift', 'f20'] });
    t('nota rápida: y lo cambia', r.estado === 'bien', JSON.stringify(r));
    r = await atajo({ teclas: ['ctrl', 'shift', 'esc'] });
    t('nota rápida: uno que Windows no da se rechaza, y sigue el de antes', r.error === 'busy' && r.estado === 'bien' && r.teclas[3] === 'f20', JSON.stringify(r));
    app2 = abrir(['--bandeja']);
    t('una segunda app termina sola', await fin(app2, 5000) && app2.codigo === 0 && app.codigo === null);
    app2 = abrir();
    t('abrirla de nuevo muestra la ventana de la primera', await fin(app2, 5000) && (pag = await hasta(pagina, 20000)), 'sin página');
    pag = await hasta(async function () { var p = await pagina(); return p && p.title === 'Dockit en la PC' && p; }, 10000);
    t('la ventana muestra la página de la PC', pag);
    cp.spawnSync('taskkill', ['/PID', String(app.pid)]);   // le manda WM_CLOSE, como otro programa o el Administrador de tareas
    await espera(1500);
    t('cerrar la ventana no cierra Dockit', app.codigo === null && await vive() && fs.existsSync(path.join(dir, 'aviso-bandeja')));
    r = pedidos(); await espera(7000);   // abierta consulta cada 5 s
    t('escondida, la página no consulta', r > 0 && pedidos() === r, r + ' → ' + pedidos());
    app2 = abrir();
    await fin(app2, 5000);
    t('y al volver a abrirla, la página despierta', await hasta(async function () { return await evaluar(pag, 'document.visibilityState') === 'visible'; }, 8000));
    r = hijos(app);
    if (r.length === 1) process.kill(r[0]);
    t('si el servidor se cae, lo levanta de nuevo', r.length === 1 && await hasta(async function () { var n = hijos(app); return n.length === 1 && n[0] !== r[0] && await vive(); }, 12000));
    app2 = abrir(['--salir']);
    t('--salir: cierra la app y el servidor', await fin(app2, 12000) && app2.codigo === 0 && await fin(app, 3000) && !(await vive()));
    app2 = abrir(['--salir']);
    t('--salir sin ninguna abierta no hace nada', await fin(app2, 5000) && app2.codigo === 0);
    t('deja el registro en la carpeta de datos', /Dockit escuchando/.test(fs.readFileSync(path.join(dir, 'dockit.log'), 'utf8')));

    app = abrir(['--bandeja']);
    await hasta(vive, 15000);
    app.kill();
    t('si la app se corta, el servidor termina solo', await hasta(async function () { return !(await vive()); }, 6000));

    tapon = http.createServer(function (q, s) { s.end('otro'); });
    await new Promise(function (si) { tapon.listen(puerto, '127.0.0.1', si); });
    app = abrir();
    await espera(4000);
    t('con el puerto ocupado sigue abierta y no muestra la página ajena', app.codigo === null && !(await pagina()));
    app2 = abrir(['--salir']);
    t('y se puede cerrar', await fin(app2, 12000) && await fin(app, 3000));
    await new Promise(function (si) { tapon.close(si); tapon.closeAllConnections(); });
    tapon = null;
    app = abrir(['--bandeja']);
    await hasta(vive, 15000);
    app2 = abrir(['--salir']);
    await hasta(async function () { return !(await vive()); }, 6000);
    app2 = abrir(['--bandeja']);
    t('reabrirla mientras sale la deja abierta', await fin(app, 6000) && await hasta(vive, 15000));
    await fin(abrir(['--salir']), 12000);
  } catch (e) { t('sin errores', false, e.stack); }
  if (tapon) tapon.close();
  abiertas.forEach(function (h) { if (h.codigo === null) h.kill(); });
  await espera(1500);   // WebView2 suelta sus archivos
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch (e) { console.log('Quedó ' + dir); }
  console.log('\n' + ok + ' OK, ' + mal + ' fallas');
  process.exit(mal ? 1 : 0);
})();
