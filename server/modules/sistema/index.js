'use strict';
// Sistema: clima, estado de la PC (CPU/GPU/RAM), Modo juego, apagado/reinicio, accesos directos y ajustes.
var TX = require('../../idioma');
var fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
var app = require('../../app'), H = require('../../http'), thermals = require('./thermals'), appsLib = require('./apps'), marcas = require('./marcas'), adb = require('./adb'), launcher = require('../../launcher'), abrirProtocolo = require('../spotify').abrirProtocolo, permisosWifi = require('../wifi/permisos');

var PLAN_ALTO = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c', PLAN_EQUILIBRADO = '381b4222-f694-41f0-9685-ff5bb260df2e';
var JUEGO_SP = 30; // volumen de Spotify con el Modo juego
var PRIO_JUEGOS = "'League of Legends','VALORANT-Win64-Shipping'", PRIO_BAJAR = "'Spotify','chrome','msedge'";
var APP_PROCS = { discord: 'Discord.exe', steam: 'steam.exe', spotify: 'Spotify.exe', valorant: 'VALORANT-Win64-Shipping.exe' };

// ---------- Clima (Open-Meteo desde la PC) ----------
function wxDesc(c) { return TX.t(wxTexto(c)); }
// Los mismos textos que web/components/clima-datos.js (Inicio en la tablet).
function wxTexto(c) {
  if (c === 0 || c === 1) return 'Despejado';
  if (c === 2) return 'Algo nublado';
  if (c === 3) return 'Nublado';
  if (c === 45 || c === 48) return 'Niebla';
  if (c >= 51 && c <= 57) return 'Llovizna';
  if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return 'Lluvia';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'Nieve';
  if (c >= 95) return 'Tormenta';
  return 'Nublado';
}
function wxCond(c, day) {
  if (c >= 95) return 'storm';
  if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return 'rain';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow';
  if (c === 45 || c === 48) return 'fog';
  if (c === 3) return 'cloud';
  if (c === 2) return day ? 'partly' : 'partly-night';
  return day ? 'clear' : 'clear-night';
}

function procesoAbierto(nombre) {
  return new Promise(function (ok) {
    cp.execFile('tasklist', ['/FI', 'IMAGENAME eq ' + nombre, '/NH'], { windowsHide: true, timeout: 3000 }, function (e, so) {
      ok(!e && String(so || '').toLowerCase().indexOf(nombre.toLowerCase()) >= 0);
    });
  });
}
function buscarValorant() {
  var p = [process.env.DOCKIT_VALORANT_PATH, 'C:\\Riot Games\\Riot Client\\RiotClientServices.exe',
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Riot Games\\Riot Client\\RiotClientServices.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Riot Games\\Riot Client\\RiotClientServices.exe')];
  for (var i = 0; i < p.length; i++) { if (!p[i]) continue; try { if (fs.statSync(p[i]).isFile()) return p[i]; } catch (e) { /* siguiente */ } }
  return null;
}

function crear(ctx) {
  var json = H.json, log = ctx.log, ajustes = ctx.ajustes, spotify = ctx.spotify;
  // Ubicación del clima: se elige en la página de la PC (config.clima); sin ella, 503 weather_not_configured.
  // La caché va por coordenadas e idioma: al cambiar la ubicación o el idioma se pide de nuevo.
  var WX = { t: 0, body: null, donde: '' }, WX_TTL = 15 * 60 * 1000, WX_BASE = process.env.DOCKIT_WX_BASE || 'https://api.open-meteo.com';
  var usb = adb.vigilar(ctx.cfg.PUERTO, log, path.join(ctx.cfg.DATOS, 'pantallas.json'));
  // La app de la PC avisa cuando Windows se bloquea, se suspende o se apaga, y cuando vuelve. Para suspender o apagar espera la respuesta.
  app.alRecibir(function (m) {
    function lista() { app.decir({ pantalla: 'lista' }); }
    if (m.pantalla === 'dormir') { if (ctx.config.get().pantallas) usb.dormir(lista); else lista(); }
    else if (m.pantalla === 'despertar') usb.despertar(ctx.config.get().pantallas);   // al apagar la PC desde el dispositivo se apaga siempre, y hay que prenderla
  });

  async function clima(res) {
    var c = ctx.config.get().clima, donde = c ? c.lat + ',' + c.lon + ',' + TX.actual() : '';
    if (!c) return json(res, 503, { error: 'weather_not_configured' });
    if (WX.donde !== donde) WX = { t: 0, body: null, donde: donde };
    if (WX.body && Date.now() - WX.t < WX_TTL) { WX.body.city = c.ciudad; return json(res, 200, WX.body); }
    try {
      var u = WX_BASE + '/v1/forecast?latitude=' + c.lat + '&longitude=' + c.lon +
        '&current=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min' +
        '&hourly=temperature_2m,weather_code,is_day&forecast_days=2&timezone=auto';
      var r = await fetch(u, { signal: AbortSignal.timeout(6000) });
      if (!r.ok) throw new Error('http ' + r.status);
      var d = await r.json(), cur = d.current || {}, daily = d.daily || {}, hourly = d.hourly || {};
      var times = hourly.time || [], temps = hourly.temperature_2m || [], codes = hourly.weather_code || [], days = hourly.is_day || [];
      var key = String(cur.time || '').slice(0, 13) + ':00', idx = 0, i, horas = [], maxs = daily.temperature_2m_max || [], mins = daily.temperature_2m_min || [], cods = daily.weather_code || [];
      for (i = 0; i < times.length; i++) if (times[i] === key) { idx = i; break; }
      // Una respuesta incompleta cuenta como falla: queda el último dato bueno, en lugar de mostrar 0° o una hora de menos.
      var num = function (x) { return typeof x === 'number'; };
      if (![cur.temperature_2m, cur.weather_code, maxs[0], maxs[1], mins[0], mins[1], cods[0], cods[1]].every(num)) throw new Error('respuesta incompleta');
      // Las próximas 10 horas, para las barras y la frase de Inicio (web/components/clima-datos.js).
      for (i = idx + 1; i <= idx + 10 && i < times.length; i++) {
        if (num(temps[i]) && num(codes[i])) horas.push({ h: +times[i].slice(11, 13), t: Math.round(temps[i]), c: codes[i], d: days[i] ? 1 : 0 });
      }
      if (horas.length < 10) throw new Error('respuesta incompleta');
      var body = {
        ok: true, city: c.ciudad, updated: Date.now(),
        temp: Math.round(cur.temperature_2m), max: Math.round(maxs[0]), min: Math.round(mins[0]),
        desc: wxDesc(cur.weather_code), cond: wxCond(cur.weather_code, cur.is_day),
        hora: +key.slice(11, 13), codigo: cur.weather_code, dia: cur.is_day ? 1 : 0, horas: horas,
        dias: [0, 1].map(function (k) { return { max: Math.round(maxs[k]), min: Math.round(mins[k]), c: cods[k] }; })
      };
      if (WX.donde === donde) WX = { t: Date.now(), body: body, donde: donde };
      json(res, 200, body);
    } catch (e) {
      if (WX.body) return json(res, 200, WX.body); // última lectura buena
      json(res, 503, { error: 'weather_unavailable', detail: e.message });
    }
  }

  // ---------- Plan de energía y Modo juego ----------
  var PP = { guid: null, t: 0 };
  function leerPlan() {
    return new Promise(function (ok) {
      if (PP.guid && Date.now() - PP.t < 5000) return ok(PP.guid);
      if (process.platform !== 'win32') return ok(null);
      cp.execFile('powercfg', ['/getactivescheme'], { windowsHide: true, timeout: 3000 }, function (e, so) {
        if (e) return ok(null);
        var m = /([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/.exec(String(so || ''));
        PP.guid = m ? m[1].toLowerCase() : null; PP.t = Date.now(); ok(PP.guid);
      });
    });
  }
  function ponerPlan(guid) {
    return new Promise(function (ok) {
      cp.execFile('powercfg', ['/setactive', guid], { windowsHide: true, timeout: 4000 }, function (e) { PP.t = 0; ok(!e); });
    });
  }
  // Prioridad de los procesos ya abiertos: juegos en Alta, Spotify y navegadores por debajo de lo normal.
  function prioridades(on) {
    return new Promise(function (ok) {
      if (process.platform !== 'win32') return ok(false);
      var P = function (names, cls) { return 'Get-Process -Name ' + names + ' -ErrorAction SilentlyContinue | ForEach-Object { try { $_.PriorityClass = \'' + cls + '\' } catch {} }'; };
      var ps = on ? P(PRIO_JUEGOS, 'High') + '; ' + P(PRIO_BAJAR, 'BelowNormal') : P(PRIO_JUEGOS + ',' + PRIO_BAJAR, 'Normal');
      cp.execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], { windowsHide: true, timeout: 8000 }, function (e) { ok(!e); });
    });
  }
  // Volumen de la app Spotify (Web API) al 30 % solo si suena en la PC; al salir se restaura si nadie lo movió.
  async function spotifyEnPc() {
    var r = await spotify.sp('GET', '/me/player', '');
    if (r.status !== 200) return null;
    var d = null;
    try { d = JSON.parse(r.text || '{}').device; } catch (e) { d = null; }
    return { d: d && d.type === 'Computer' && d.id ? d : null };
  }
  async function bajarSpotify() {
    if (ajustes.get().juegoSpPrev !== null) ajustes.setJuegoSp(null);
    try {
      var p = await spotifyEnPc();
      if (!p) return 'sin_reproductor';
      var d = p.d;
      if (!d || d.supports_volume === false || typeof d.volume_percent !== 'number') return 'otro_dispositivo';
      if (!(d.volume_percent > JUEGO_SP)) return 'sin_cambio';
      ajustes.setJuegoSp(d.volume_percent); // antes de bajarlo: si falla, al salir se ve que no está en 30
      var w = await spotify.sp('PUT', '/me/player/volume', '?volume_percent=' + JUEGO_SP + '&device_id=' + encodeURIComponent(d.id));
      return w.status >= 200 && w.status < 300 ? 'bajado' : 'error';
    } catch (e) { return 'error'; }
  }
  async function restaurarSpotify() {
    var prev = ajustes.get().juegoSpPrev;
    if (prev === null) return 'sin_cambio';
    ajustes.setJuegoSp(null);
    try {
      var p = await spotifyEnPc(), d = p ? p.d : null;
      if (!d || typeof d.volume_percent !== 'number') return 'sin_reproductor';
      if (Math.abs(d.volume_percent - JUEGO_SP) > 1) return 'respetado';
      var w = await spotify.sp('PUT', '/me/player/volume', '?volume_percent=' + prev + '&device_id=' + encodeURIComponent(d.id));
      return w.status >= 200 && w.status < 300 ? 'restaurado' : 'error';
    } catch (e) { return 'error'; }
  }
  // Extras del Modo juego (mejor esfuerzo): en paralelo y con un tope de 10 s.
  function extrasJuego(on) {
    var todo = Promise.all([on ? bajarSpotify() : restaurarSpotify(), prioridades(on)]).then(function (x) { return { spotify: x[0], prioridad: x[1] }; }, function () { return { spotify: 'error', prioridad: false }; });
    return Promise.race([todo, new Promise(function (ok) { setTimeout(function () { ok({ spotify: 'pendiente', prioridad: false }); }, 10000).unref(); })]);
  }
  async function estadoPc(res) {
    var total = os.totalmem(), free = os.freemem();
    var out = {
      ok: true, version: ctx.version, platform: process.platform, accesos: apps.version(), config: ctx.config.version(),
      ram: { total: total, used: total - free, percent: Math.round((total - free) / total * 100) },
      cpu: null, gpu: null, power: { supported: process.platform === 'win32', on: false }
    };
    try {
      var t = await thermals.read();
      if (t && t.available) {
        out.cpu = { load: t.cpu && t.cpu.load != null ? t.cpu.load : null, temp: t.cpu && t.cpu.temp != null ? t.cpu.temp : null };
        out.gpu = { load: t.gpu && t.gpu.load != null ? t.gpu.load : null, temp: t.gpu && t.gpu.edge != null ? t.gpu.edge : null };
      }
    } catch (e) { /* sin servicio de sensores: quedan RAM y plan */ }
    if (process.platform === 'win32') {
      var g = await leerPlan();
      out.power.supported = !!g;
      out.power.on = g === PLAN_ALTO;
    }
    json(res, 200, out);
  }
  async function modoJuego(req, res) {
    if (process.platform !== 'win32') return json(res, 503, { error: 'unsupported' });
    var b = await H.leerJson(req, 1024);
    if (!b) return json(res, 400, { error: 'bad_body' });
    var on = !!b.on, cur = await leerPlan();
    if (!cur) return json(res, 503, { error: 'powercfg_unavailable' });
    if (on) {
      if (cur === PLAN_ALTO) return json(res, 200, { ok: true, on: true });
      ajustes.setPower(cur);
      if (!(await ponerPlan(PLAN_ALTO))) return json(res, 503, { error: 'powercfg_failed' });
      return json(res, 200, { ok: true, on: true, extras: await extrasJuego(true) });
    }
    var prev = ajustes.get().powerPrev || PLAN_EQUILIBRADO;
    var planOk = await ponerPlan(prev), extras = await extrasJuego(false); // los extras se revierten aunque falle el plan
    if (!planOk) return json(res, 503, { error: 'powercfg_failed' });
    ajustes.setPower(null);
    json(res, 200, { ok: true, on: false, extras: extras });
  }

  // ---------- Apagado / reinicio (acción fija validada) ----------
  async function energia(req, res) {
    var b = await H.leerJson(req, 2048), a = b ? b.action : null;
    if (a !== 'shutdown' && a !== 'restart') return json(res, 400, { error: 'bad_action' });
    if (process.platform !== 'win32') return json(res, 503, { error: 'unsupported' });
    json(res, 200, { ok: true }); // primero la respuesta: la tablet no queda esperando
    usb.dormir(function () {
      try {
        var ch = cp.spawn('shutdown.exe', a === 'restart' ? ['/r', '/t', '4'] : ['/s', '/t', '4'], { windowsHide: true, stdio: 'ignore' });
        ch.on('error', function () { /* sin shutdown.exe */ });
        ch.unref();
      } catch (e) { /* sin apagado */ }
    });
  }

  // ---------- Accesos directos (apps/apps.json) ----------
  var apps = appsLib.create({ file: path.join(ctx.cfg.APPS, 'apps.json'), dir: path.join(ctx.cfg.APPS, 'iconos'), log: log });
  async function iconoApp(req, res, u) {
    var r = await apps.icon(String(u.searchParams.get('id') || ''));
    if (!r) return json(res, 404, { error: 'not_found' });
    res.writeHead(200, { 'Content-Type': r.mime, 'Content-Length': r.buf.length, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" });
    res.end(r.buf);
  }
  async function guardarAccesos(req, res) {
    var b = await H.leerJson(req, 16384);
    if (!b) return json(res, 400, { error: 'bad_json' });
    if (Array.isArray(b.add) && b.add.length) await apps.tienda();   // tras un reinicio, las claves de Store todavía no se leyeron
    var r = await apps.save(b.order, b.add, b.remove, b.fav, b.nuevos, b.editar, b.base);
    json(res, r.status, r.body);
  }
  // ---------- Página de la PC (/pc.html) ----------
  function detalleAccesos(req, res) {
    json(res, 200, { apps: apps.detalle(), v: apps.version(), max: appsLib.TOPE, tablet: !!ctx.tabletVista && Date.now() - ctx.tabletVista < 20000 });
  }
  // Dispositivos por cable: los que ve adb y si tienen el túnel hecho. Los de WiFi salen de /api/wifi.
  function dispositivos(req, res) {
    var u = usb.estado(true);
    json(res, 200, { adb: u.adb, usb: u.lista, app: !!launcher.app(), abierta: !!ctx.tabletVista && Date.now() - ctx.tabletVista < 20000 });
  }
  async function instalarApp(req, res) {
    var b = await H.leerJson(req, 1024), e = usb.instalar(b && b.id);
    if (e) return json(res, 409, { error: 'no_instala', reason: e });
    dispositivos(req, res);
  }
  async function examinarPrograma(req, res) { var r = await apps.examinar(); json(res, r.status, r.body); }
  async function subirIcono(req, res, u) {
    var b;
    try { b = await H.leerCrudo(req, 1048576); } catch (e) { return json(res, 413, { error: 'too_big', reason: TX.t('El ícono puede pesar hasta 1 MB') }); }
    var r = await apps.subirIcono(String(u.searchParams.get('id') || ''), b);
    json(res, r.status, r.body);
  }
  function iconoMarca(req, res, u) {
    var b = marcas.svg(String(u.searchParams.get('s') || ''));
    if (!b) return json(res, 404, { error: 'not_found' });
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Content-Length': b.length, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" });
    res.end(b);
  }
  async function abrirApp(req, res) {
    var b = await H.leerJson(req, 2048), app = b ? b.app : null;
    var ent = typeof app === 'string' ? apps.get(app) : null;
    if (!ent) return json(res, 400, { error: 'bad_app' });
    var w = req.socket.dockit;   // por WiFi, suspender la PC pide el mismo permiso que apagarla
    if (w && ent.type === 'accion' && ent.accion === 'suspender' && !w.d.energia) return json(res, 403, { error: 'wifi', reason: permisosWifi.MOTIVO.energia });
    if (ent.type !== 'builtin') { var lr = await apps.launch(ent, b.frente === true); return json(res, lr.status, lr.body); }
    if (!APP_PROCS[app]) return json(res, 400, { error: 'bad_app' });
    if (process.platform !== 'win32') return json(res, 503, { error: 'unsupported' });
    if (await procesoAbierto(APP_PROCS[app])) return json(res, 200, { ok: true, already: true });
    if (app === 'valorant') {
      var exe = buscarValorant();
      if (!exe) return json(res, 404, { error: 'not_found', reason: TX.t('No se encontró Valorant en la PC') });
      try {
        var ch = cp.spawn(exe, ['--launch-product=valorant', '--launch-patchline=live'], { windowsHide: true, detached: true, stdio: 'ignore' });
        ch.on('error', function () { /* sin Riot Client */ }); ch.unref();
        return json(res, 200, { ok: true });
      } catch (e) { return json(res, 500, { error: 'launch_failed' }); }
    }
    var r = abrirProtocolo(app === 'discord' ? 'discord:' : app === 'spotify' ? 'spotify:' : 'steam://open/main');
    json(res, r.status, r.body);
  }

  // ---------- Ajustes guardados en la PC ----------
  async function guardarAjustes(req, res) {
    var b = await H.leerJson(req, 8192);
    if (!b) return json(res, 400, { error: 'bad_json' });
    var r = ajustes.set(b);
    if (r === null) return json(res, 400, { error: 'bad_settings' });
    if (r === undefined) return json(res, 500, { error: 'save_failed' });
    json(res, 200, r);
  }

  async function temperaturas(req, res) {
    try { json(res, 200, await thermals.read()); }
    catch (e) {
      var o = { available: false, reason: e.reason || e.message };
      if (e.hint) o.hint = e.hint;
      json(res, 503, o);
    }
  }

  return {
    rutas: {
      'GET /api/weather': function (req, res) { return clima(res); },
      'GET /api/pc/stats': function (req, res) { return estadoPc(res); },
      'GET /api/thermals': temperaturas,
      'POST /api/pc/powerplan': modoJuego,
      'POST /api/pc/power': energia,
      'GET /api/apps': function (req, res) { json(res, 200, { apps: apps.publicList(), v: apps.version() }); },
      'GET /api/apps/icon': iconoApp,
      'POST /api/apps/launch': abrirApp,
      'GET /api/apps/installed': async function (req, res) { await apps.tienda(); json(res, 200, { apps: apps.installed() }); },
      'POST /api/apps/save': guardarAccesos,
      'GET /api/apps/detalle': detalleAccesos,
      'POST /api/apps/examinar': examinarPrograma,
      'POST /api/apps/icono': subirIcono,
      'GET /api/marcas': function (req, res, u) { json(res, 200, marcas.buscar(String(u.searchParams.get('q') || '').slice(0, 60), 60)); },
      'GET /api/marcas/svg': iconoMarca,
      'GET /api/settings': function (req, res) { json(res, 200, ajustes.get()); },
      'POST /api/settings': guardarAjustes,
      'GET /api/dispositivos': dispositivos, 'POST /api/dispositivos/instalar': instalarApp,
      'GET /api/meta': function (req, res) { json(res, 200, { version: ctx.version, platform: process.platform }); }
    },
    calentar: function () { clima({ writeHead: function () { }, end: function () { } }).catch(function () { /* sin red */ }); },
    alIniciar: function () { apps.list(); }, // avisa en el log si apps.json tiene problemas
    // Con el Modo juego activo no se precalienta nada, para no cargar la PC.
    modoJuegoActivo: function () { return leerPlan().then(function (g) { return g === PLAN_ALTO; }); }
  };
}

module.exports = { crear: crear };
