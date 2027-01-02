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
  Object.assign(env, { DOCKIT_PORT: String(testSrv.guard(puerto)), DOCKIT_DATA_DIR: dir, DOCKIT_SIN_ENV: '1', DOCKIT_LANG: 'es', DOCKIT_WARM: '0', DOCKIT_ADB: '1', DOCKIT_ADB_HELPER: path.join(__dirname, 'mocks', 'mock-adb.js'), DOCKIT_MOCK_ADB: path.join(dir, 'adb.txt'), DOCKIT_PERF: '1', DOCKIT_THERMALS: 'off',
    DOCKIT_MEDIOS_HELPER: path.join(__dirname, 'mocks', 'mock-medios.js'), DOCKIT_CONTROL_HELPER: path.join(__dirname, 'mocks', 'mock-control.js'), WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + depurar });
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
  // Los avisos de Windows (bloquear, suspender…), a la ventana escondida con la que los recibe .NET: [mensaje, wParam].
  function windows(h, avisos) {
    cp.execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Add-Type \'using System; using System.Text; using System.Runtime.InteropServices; public static class W { delegate bool F(IntPtr h, IntPtr l); [DllImport("user32.dll")] static extern bool EnumWindows(F f, IntPtr l); [DllImport("user32.dll")] static extern int GetClassName(IntPtr h, StringBuilder s, int n); [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int p); [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l); public static void Mandar(int pid, int m, int w) { EnumWindows(delegate(IntPtr h, IntPtr l) { int p; GetWindowThreadProcessId(h, out p); var s = new StringBuilder(200); GetClassName(h, s, 200); if (p == pid && s.ToString().StartsWith(".NET-BroadcastEventWindow")) SendMessage(h, m, (IntPtr)w, IntPtr.Zero); return true; }, IntPtr.Zero); } }\'; ' +
      avisos.map(function (a) { return '[W]::Mandar(' + h.pid + ',' + a[0] + ',' + a[1] + ')'; }).join('; ')]);
  }
  // Lo que dice la ventana fuera de la página, según Windows: los textos a la vista, sin el título.
  function carteles(h) {
    return cp.execFileSync('powershell.exe', ['-NoProfile', '-Command', '[Console]::OutputEncoding = [Text.Encoding]::UTF8; Add-Type \'using System; using System.Text; using System.Runtime.InteropServices; public static class C { delegate bool F(IntPtr h, IntPtr l); [DllImport("user32.dll")] static extern bool EnumWindows(F f, IntPtr l); [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, F f, IntPtr l); [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h); [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int p); [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n); public static string De(int pid) { var r = ""; EnumWindows((h, l) => { int p; GetWindowThreadProcessId(h, out p); if (p == pid && IsWindowVisible(h)) { r += "[ventana]"; EnumChildWindows(h, (c, m) => { var s = new StringBuilder(200); if (IsWindowVisible(c) && GetWindowText(c, s, 200) > 0) r += s + "|"; return true; }, IntPtr.Zero); } return true; }, IntPtr.Zero); return r; } }\'; [C]::De(' + h.pid + ')'], { encoding: 'utf8' }).trim();
  }
  function pantalla() { try { return fs.readFileSync(path.join(dir, 'adb.txt.pantalla'), 'utf8').trim().split('\n').join(); } catch (e) { return ''; } }
  async function trasAvisos(avisos, que) { fs.rmSync(path.join(dir, 'adb.txt.pantalla'), { force: true }); windows(app, avisos); await hasta(function () { return pantalla() === que; }, 4000); await espera(400); return pantalla(); }
  var SESION = 0x2B1, ENERGIA = 0x218, BLOQUEAR = [SESION, 7], DESBLOQUEAR = [SESION, 8], SUSPENDER = [ENERGIA, 4], VOLVER = [ENERGIA, 7];
  try {
    fs.writeFileSync(path.join(dir, 'adb.txt'), 'R52 device model:SM_T510\n');
    app = abrir(['--bandeja']);
    t('--bandeja: arranca el servidor', await hasta(vive, 15000));
    t('--bandeja: no crea la ventana', !(await pagina()));
    t('pantallas: al iniciar con Windows prende la tablet', await hasta(function () { return pantalla() === 'R52 224'; }, 5000), pantalla());
    r = await trasAvisos([BLOQUEAR], 'R52 223'); t('pantallas: al bloquear la apaga', r === 'R52 223', r);
    r = await trasAvisos([VOLVER], ''); t('pantallas: si vuelve bloqueada, espera', r === '', r);
    r = await trasAvisos([DESBLOQUEAR], 'R52 224'); t('pantallas: al desbloquear la prende', r === 'R52 224', r);
    r = await trasAvisos([SUSPENDER], 'R52 223'); t('pantallas: al suspender la apaga', r === 'R52 223', r);
    r = await trasAvisos([VOLVER], 'R52 224'); t('pantallas: si vuelve sin contraseña, la prende', r === 'R52 224', r);
    function atajo(b) { return fetch('http://127.0.0.1:' + puerto + '/api/notas/atajo', b ? { method: 'POST', headers: { 'X-Dockit': '1' }, body: JSON.stringify(b) } : {}).then(function (x) { return x.json(); }); }
    r = await atajo();
    t('nota rápida: la app pide su atajo a Windows', r.estado === 'bien' || r.estado === 'ocupado', JSON.stringify(r));   // ocupado: con otro Dockit abierto
    r = await atajo({ teclas: ['ctrl', 'alt', 'shift', 'f20'] });
    t('nota rápida: y lo cambia', r.estado === 'bien', JSON.stringify(r));
    r = await atajo({ teclas: ['ctrl', 'shift', 'esc'] });
    t('nota rápida: uno que Windows no da se rechaza, y sigue el de antes', r.error === 'busy' && r.estado === 'bien' && r.teclas[3] === 'f20', JSON.stringify(r));
    // El aviso del control remoto. El clic en «Cortar» se le manda a la ventana: el mouse de la PC no se mueve.
    function aviso(clic) {
      return cp.execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Add-Type \'using System; using System.Text; using System.Runtime.InteropServices; public static class A { delegate bool F(IntPtr h, IntPtr l); [DllImport("user32.dll")] static extern bool EnumWindows(F f, IntPtr l); [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n); [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int p); [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h); [DllImport("user32.dll")] static extern bool SetProcessDPIAware(); public struct R { public int L, T, D, B; } [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r); [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l); public static string Ver(int pid, bool clic) { string s = ""; SetProcessDPIAware(); EnumWindows(delegate(IntPtr h, IntPtr l) { int p; GetWindowThreadProcessId(h, out p); var t = new StringBuilder(200); GetWindowText(h, t, 200); if (p != pid || !IsWindowVisible(h) || !t.ToString().StartsWith("Control")) return true; R r; GetWindowRect(h, out r); s += t + " " + r.L + " " + r.T + " " + (r.D - r.L) + " " + (r.B - r.T); if (clic) { var donde = (IntPtr)(((r.B - r.T) / 2 << 16) | (r.D - r.L - 30)); SendMessage(h, 0x201, (IntPtr)1, donde); SendMessage(h, 0x202, IntPtr.Zero, donde); } return true; }, IntPtr.Zero); return s; } }\'; [A]::Ver(' + app.pid + ', $' + !!clic + ')'], { encoding: 'utf8' }).trim();
    }
    var canal = require('net').connect(puerto, '127.0.0.1'), cortado = false;
    canal.resume(); canal.on('error', function () { /* cortado */ }); canal.on('close', function () { cortado = true; });
    canal.write('GET /api/control?equipo=tablet HTTP/1.1\r\nHost: 127.0.0.1:' + puerto + '\r\nOrigin: http://127.0.0.1:' + puerto + '\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n');
    await espera(500);
    if (process.env.DOCKIT_FOTO) cp.execFileSync('powershell.exe', ['-NoProfile', '-File', process.env.DOCKIT_FOTO, aviso().replace('Control desde la tablet ', '').replace(/ /g, ',')]);
    r = aviso(true);
    t('control remoto: avisa en la PC, con «Cortar»', /^Control desde la tablet /.test(r) && await hasta(function () { return cortado; }, 3000), r);
    t('control remoto: al cortarlo, el aviso se va', await hasta(function () { return aviso() === ''; }, 3000));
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
    r = carteles(app); t('y dice qué pasa, con «Reintentar»', /está ocupado/.test(r) && /Reintentar/.test(r), r);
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
    // Un servidor que tarda 9 s en arrancar.
    fs.writeFileSync(path.join(dir, 'lento.js'), 'var t = Date.now() + 9000; while (Date.now() < t) { }');
    env.NODE_OPTIONS = '--require "' + path.join(dir, 'lento.js').replace(/\\/g, '/') + '"';
    app = abrir(); await espera(1500);
    r = carteles(app); t('al arrancar, la ventana no dice nada', r === '[ventana]', r);
    await espera(3800);
    r = carteles(app); t('si tarda, dice «Arrancando…»', /^\[ventana\]Arrancando…\|$/.test(r), r);
    t('y al final abre la página', await hasta(pagina, 15000) && await hasta(function () { return carteles(app).indexOf('Arrancando') < 0; }, 5000));
    delete env.NODE_OPTIONS;
    await fin(abrir(['--salir']), 12000);
  } catch (e) { t('sin errores', false, e.stack); }
  if (tapon) tapon.close();
  abiertas.forEach(function (h) { if (h.codigo === null) h.kill(); });
  await espera(1500);   // WebView2 suelta sus archivos
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch (e) { console.log('Quedó ' + dir); }
  console.log('\n' + ok + ' OK, ' + mal + ' fallas');
  process.exit(mal ? 1 : 0);
})();
