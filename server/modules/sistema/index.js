'use strict';
// Sistema: clima, estado de la PC (CPU/GPU/RAM), apagado/reinicio, accesos directos y ajustes.
var TX = require('../../idioma');
var fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
var app = require('../../app'), plataforma = require('../../plataforma'), H = require('../../http'), thermals = require('./thermals'), appsLib = require('./apps'), marcas = require('./marcas'), adb = require('./adb'), cables = require('./cable'), launcher = require('../../launcher'), abrirProtocolo = require('../spotify').abrirProtocolo, permisosWifi = require('../wifi/permisos');

var PLAN_ALTO = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';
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
  var json = H.json, log = ctx.log, ajustes = ctx.ajustes;
  // Ubicación del clima: se elige en la página de la PC (config.clima); sin ella, 503 weather_not_configured.
  // La caché va por coordenadas e idioma: al cambiar la ubicación o el idioma se pide de nuevo.
  var WX = { t: 0, body: null, donde: '' }, WX_TTL = 15 * 60 * 1000, WX_BASE = process.env.DOCKIT_WX_BASE || 'https://api.open-meteo.com';
  var cable = cables.crear(path.join(ctx.cfg.DATOS, 'cable.json'), ctx.recibir, log);
  var usb = adb.vigilar(ctx.cfg.PUERTO, log, path.join(ctx.cfg.DATOS, 'pantallas.json'), cable, function () { return ctx.control.activo() || Date.now() - (ctx.pomodoroVisto || 0) < 180000; });
  ctx.cable = { formato: usb.formato, vuelta: cable.vuelta };   // server/index.js
  // Suspender desde Dockit: primero se apagan las pantallas (como mucho 3 s, adb.js) y recién después se suspende. El aviso de Windows que
  // llega enseguida no las vuelve a apagar: demoraría la suspensión para nada. Si no llega ninguno, la PC no se suspendió: se prenden de nuevo.
  var AVISO = 10000, apagadas = 0, sinAviso = 0;
  function antesDeSuspender(seguir) {
    if (!ctx.config.get().pantallas) return seguir();
    usb.dormir(function () {
      apagadas = Date.now();
      clearTimeout(sinAviso);
      sinAviso = setTimeout(function () { apagadas = 0; usb.despertar(); }, AVISO);
      sinAviso.unref();
      seguir();
    });
  }
  // La app de la PC avisa cuando Windows se bloquea, se suspende o se apaga, y cuando vuelve. Para suspender o apagar espera la respuesta.
  app.alRecibir(function (m) {
    function lista() { app.decir({ pantalla: 'lista' }); }
    if (m.pantalla) clearTimeout(sinAviso);
    if (m.pantalla === 'dormir') { if (ctx.config.get().pantallas && Date.now() - apagadas > AVISO) usb.dormir(lista); else lista(); }
    else if (m.pantalla === 'despertar') { apagadas = 0; usb.despertar(ctx.config.get().pantallas); }   // al apagar la PC desde el dispositivo se apaga siempre, y hay que prenderla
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
      // Las próximas 12 horas, para las barras y la frase de Inicio (web/components/clima-datos.js).
      for (i = idx + 1; i <= idx + 12 && i < times.length; i++) {
        if (num(temps[i]) && num(codes[i])) horas.push({ h: +times[i].slice(11, 13), t: Math.round(temps[i]), c: codes[i], d: days[i] ? 1 : 0 });
      }
      if (horas.length < 12) throw new Error('respuesta incompleta');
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

  // ---------- Plan de energía ----------
  function leerPlan() {
    return new Promise(function (ok) {
      cp.execFile('powercfg', ['/getactivescheme'], { windowsHide: true, timeout: 3000 }, function (e, so) {
        if (e) return ok(null);
        var m = /([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/.exec(String(so || ''));
        ok(m ? m[1].toLowerCase() : null);
      });
    });
  }
  function ponerPlan(guid) {
    return new Promise(function (ok) {
      cp.execFile('powercfg', ['/setactive', guid], { windowsHide: true, timeout: 4000 }, function (e) { ok(!e); });
    });
  }
  // Hasta la 0.6.0 había un Modo juego que cambiaba el plan de energía. Si quedó puesto, vuelve el de antes.
  async function salirDeModoJuego() {
    var antes = ajustes.get().powerPrev;
    if (!antes || process.platform !== 'win32') return;
    var hoy = await leerPlan();
    if (!hoy || (hoy === PLAN_ALTO && !(await ponerPlan(antes)))) return;   // se reintenta la próxima vez
    ajustes.setPower(null);
  }
  async function estadoPc(res) {
    var mem = plataforma.LINUX ? plataforma.linux.memoria() : { total: os.totalmem(), libre: os.freemem() }, total = mem.total, free = mem.libre;
    var out = {
      ok: true, version: ctx.version, platform: process.platform, accesos: apps.version(), config: ctx.config.version(), bateria: ctx.bateria.version(),
      ram: { total: total, used: total - free, percent: Math.round((total - free) / total * 100) },
      cpu: null, gpu: null
    };
    try {
      var t = await thermals.read();
      if (t && t.available) {
        out.cpu = { load: t.cpu && t.cpu.load != null ? t.cpu.load : null, temp: t.cpu && t.cpu.temp != null ? t.cpu.temp : null };
        out.gpu = { load: t.gpu && t.gpu.load != null ? t.gpu.load : null, temp: t.gpu && t.gpu.edge != null ? t.gpu.edge : null };
      }
    } catch (e) { /* sin servicio de sensores: queda la RAM */ }
    json(res, 200, out);
  }

  // ---------- Apagar, reiniciar y suspender (acción fija validada) ----------
  async function energia(req, res) {
    var b = await H.leerJson(req, 2048), a = b ? b.action : null;
    if (a !== 'shutdown' && a !== 'restart' && a !== 'suspend') return json(res, 400, { error: 'bad_action' });
    if (plataforma.LINUX) { a = await energiaLinux(a); return a ? json(res, 500, { error: 'power_failed', reason: TX.t('El sistema no lo permitió') }) : json(res, 200, { ok: true }); }
    if (process.platform !== 'win32') return json(res, 503, { error: 'unsupported' });
    if (a === 'suspend') { var r = await apps.launch({ type: 'accion', accion: 'suspender' }); return json(res, r.status, r.body); }   // igual que su acceso
    json(res, 200, { ok: true }); // primero la respuesta: la tablet no queda esperando
    usb.dormir(function () {
      try {
        var ch = cp.spawn('shutdown.exe', a === 'restart' ? ['/r', '/t', '4'] : ['/s', '/t', '4'], { windowsHide: true, stdio: 'ignore' });
        ch.on('error', function () { /* sin shutdown.exe */ });
        ch.unref();
      } catch (e) { /* sin apagado */ }
    });
  }

  // En Linux: primero las pantallas y después la orden, también desde su acceso. El aviso que le llega a la app de la PC no las apaga de nuevo.
  // Cumple con '' o con lo que dijo el sistema si no dejó (otra persona con la sesión abierta, un programa que lo frena): ahí se prenden otra vez.
  var yendo = null;   // otro pedido de suspender mientras tanto no suma nada
  function energiaLinux(a) {
    if (a === 'suspend' && yendo) return yendo;
    var p = new Promise(function (ok) {
      function dar() {
        plataforma.linux.energia(a).then(function (e) {
          if (e) { log('Energía: ' + e); clearTimeout(sinAviso); apagadas = 0; usb.despertar(a !== 'suspend' || ctx.config.get().pantallas); }
          ok(e);
        });
      }
      if (a === 'suspend') antesDeSuspender(dar); else usb.dormir(function () { apagadas = Date.now(); dar(); });
    });
    if (a === 'suspend') { yendo = p; p.then(function () { yendo = null; }); }
    return p;
  }

  // ---------- Accesos directos (apps/apps.json) ----------
  var apps = appsLib.create({ pulsar: function (c) { return ctx.control.pulsar(c); }, file: path.join(ctx.cfg.APPS, 'apps.json'), dir: path.join(ctx.cfg.APPS, 'iconos'), log: log, antesDeSuspender: antesDeSuspender, suspender: function () { return energiaLinux('suspend'); } });
  ctx.figura = apps.figura;   // los avisos (modules/medios) usan los mismos íconos que los accesos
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
  // Cómo se ve en uno por cable: { id, formato: 'auto' | 'tablet' | 'celular' }. Los de WiFi, en /api/wifi/dispositivo.
  async function formatoCable(req, res) {
    var b = await H.leerJson(req, 1024), e;
    if (!b || !cables.vale(b.formato)) return json(res, 400, { error: 'bad_json' });
    e = usb.elegir(b.id, b.formato);
    if (e) return json(res, 409, { error: 'no_se_pudo', reason: e });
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
    if (plataforma.LINUX) { var ir = await apps.launch(ent, b.frente === true); return json(res, ir.status, ir.body); }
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
      'GET /api/dispositivos': dispositivos, 'POST /api/dispositivos/instalar': instalarApp, 'POST /api/dispositivos/formato': formatoCable,
      'GET /api/meta': function (req, res) { json(res, 200, { version: ctx.version, platform: process.platform }); }
    },
    calentar: function () { clima({ writeHead: function () { }, end: function () { } }).catch(function () { /* sin red */ }); },
    alIniciar: function () { apps.list(); apps.ponerMarcas(); salirDeModoJuego(); }   // apps.list avisa en el registro si apps.json tiene problemas
  };
}

module.exports = { crear: crear };
