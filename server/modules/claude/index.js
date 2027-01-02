'use strict';
// Claude Code en esta PC, para sus dos widgets de Inicio (Chats y Uso) y para responderle desde el dispositivo.
// El estado de los chats: Claude Code deja un archivo por chat abierto en ~/.claude/sessions/<pid>.json, con el nombre, la carpeta y el
// estado (lo mismo que muestra `claude agents --json`, que tarda demasiado para consultarlo seguido). Las conversaciones se leen solo con
// «Detalle y uso» prendido en /pc (detalle.js y uso.js); lo que queda del plan, en plan.js; permisos, avisos y «Pedirle que siga», en ganchos.js.
// Es un formato interno, sin documentar: lo que falte o no se entienda se saltea.
// Contesta solo si el widget está puesto: los nombres de los chats no salen de la PC si nadie los pidió.
var fs = require('fs'), os = require('os'), path = require('path'), execFile = require('child_process').execFile, H = require('../../http'), cuadricula = require('../../../web/nucleo/cuadricula');
var TX = require('../../idioma'), plataforma = require('../../plataforma'), detalle = require('./detalle'), uso = require('./uso'), ganchos = require('./ganchos'), plan = require('./plan');
var RECIENTE = 30 * 60000, MAX = 3, CACHE = 1000;
var ORDEN = { espera: 0, trabaja: 1, listo: 2, reposo: 3 };

function vivo(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }
// Si Claude Code se cortó de golpe, su archivo queda, y otro programa puede tener ahora ese número de proceso. procStart
// es la hora en que empezó el proceso (FILETIME): se compara una sola vez por chat. Si no se puede saber, vale.
var inicios = {};
function esElMismo(pid, procStart) {
  var k = pid + ':' + procStart;
  // En Linux alcanza con mirar qué programa es: procStart no es una fecha.
  if (plataforma.LINUX) { k = plataforma.linux.orden(pid); return Promise.resolve(!k || /claude|node/i.test(k)); }
  if (process.platform !== 'win32' || !/^\d{15,20}$/.test(String(procStart))) return Promise.resolve(true);
  return inicios[k] || (inicios[k] = new Promise(function (ok) {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "$p = Get-Process -Id " + pid + " -ErrorAction SilentlyContinue; if ($p -and $p.StartTime) { $p.StartTime.ToFileTimeUtc() } else { 'no' }"],
      { windowsHide: true, timeout: 10000 }, function (e, out) {
        var v = String(out || '').trim();
        if (e || !v) { delete inicios[k]; return ok(true); }
        ok(v !== 'no' && Math.abs(Number(v) - Number(procStart)) < 2e7);   // 2 s
      });
  }));
}
function num(v) { return typeof v === 'number' && isFinite(v) && v > 0 ? v : 0; }
function texto(v) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120) : ''; }
// Un archivo de sesión → { nombre, carpeta, estado, permiso, desde (ms), tardo (ms) }, o null.
function leerChat(o, ahora) {
  var desde, pedido, c;
  if (!o || typeof o !== 'object') return null;
  pedido = num(o.promptedAt); desde = num(o.statusUpdatedAt) || num(o.updatedAt) || num(o.startedAt);
  c = { carpeta: texto(o.cwd).split(/[\\/]/).filter(Boolean).pop() || '', permiso: false, tardo: 0, desde: desde };
  c.nombre = texto(o.name) || c.carpeta || 'Claude';
  c.cambio = desde;   // cuándo cambió de estado
  c.id = typeof o.sessionId === 'string' ? o.sessionId : '';
  if (o.status === 'busy') { c.estado = 'trabaja'; c.desde = pedido || desde; }
  else if (o.status === 'waiting') { c.estado = 'espera'; c.permiso = /permission|sandbox/.test(String(o.waitingFor)); }
  else if (o.status === 'idle') {
    // Terminó hace poco lo último que se le pidió; si no, está abierto sin hacer nada.
    c.estado = pedido && desde > pedido && ahora - desde < RECIENTE ? 'listo' : 'reposo';
    if (c.estado === 'listo') c.tardo = desde - pedido;
  } else return null;
  return c;
}

function crear(ctx) {
  // DOCKIT_CLAUDE_DIR es para las pruebas; CLAUDE_CONFIG_DIR, de Claude Code.
  var base = process.env.DOCKIT_CLAUDE_DIR || process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  var dir = path.join(base, 'sessions'), previos = {}, ultimo = null, cache = null, det = detalle.crear(base), us = uso.crear(base, ctx.cfg.DATOS, ctx.log);
  var G = ganchos.crear({ base: base, datos: ctx.cfg.DATOS, puerto: ctx.cfg.PUERTO, opciones: opciones, sesion: async function (id) { return (await ver(Date.now())).chats.filter(function (c) { return c.id === id; })[0] || null; } });
  var P = plan.crear({ datos: ctx.cfg.DATOS, log: ctx.log, pids: function () { return Object.keys(previos).map(function (n) { return parseInt(n, 10); }); } });
  function opciones() { return ctx.config.get().claude; }
  function ver(ahora) { if (!cache || ahora - cache.at > CACHE) cache = { at: ahora, p: leer(ahora) }; return cache.p; }
  function puesto(id) { var i = ctx.config.interfaz(); return !!(cuadricula.donde(cuadricula.de(i), id) || cuadricula.dondeCelular(i, id)); }

  async function leer(ahora) {
    var nombres, vistos = {}, chats = [];
    try { nombres = await fs.promises.readdir(dir); }
    catch (e) { return { supported: fs.existsSync(base), chats: [], ultimo: ultimo }; }
    await Promise.all(nombres.map(async function (n) {
      var m = /^(\d+)\.json$/.exec(n), o, c;
      if (!m || P.es(+m[1]) || !vivo(+m[1])) return;
      try { o = JSON.parse(await fs.promises.readFile(path.join(dir, n), 'utf8')); } catch (e) { o = previos[n]; }   // a medio escribir
      if (!o || !(await esElMismo(+m[1], o.procStart))) return;
      vistos[n] = o;
      c = leerChat(o, ahora);
      if (c) chats.push(c);
    }));
    previos = vistos;
    chats.sort(function (a, b) { return ORDEN[a.estado] - ORDEN[b.estado] || b.desde - a.desde; });
    // El último que se usó, para cuando no quede ninguno abierto.
    chats.forEach(function (c) { if (!ultimo || c.desde >= ultimo.desde) ultimo = c; });
    return { supported: true, chats: chats, ultimo: ultimo };
  }
  // Las horas van como segundos transcurridos: el reloj del dispositivo puede estar corrido. id: el de la sesión, para elegirlo.
  function salida(c, ahora) {
    return { id: c.id, nombre: c.nombre, estado: c.estado, permiso: c.permiso, hace: Math.max(0, Math.round((ahora - c.desde) / 1000)), tardo: Math.round(c.tardo / 1000) };
  }
  // Por WiFi, lo que está pidiendo Claude lo ve solo quien puede responderlo; el resto del detalle, todos los vinculados.
  function puede(req) { var w = req.socket && req.socket.dockit; return !w || !!(w.d && w.d.claude); }
  // Con el detalle: los pasos, el contexto (en miles de tokens y en %), la carpeta y los tokens que escribió. todo: también lo que dijo y las tareas.
  async function conDetalle(r, c, req, todo) {
    var d = await det.leer(c.id), tapar = !puede(req) && r.estado === 'espera', lo = d.lo.filter(function (x) { return !tapar || x.k !== 'run'; }), pasos = lo.filter(function (x) { return x.h; }), corre = pasos.filter(function (x) { return x.k === 'run'; }).pop();
    r.lc = pasos.slice(-3).map(function (x) { return { k: x.k, h: x.h, t: x.t }; });
    r.paso = corre ? corre.d : null;
    r.tk = us.total(c.id);
    r.ra = c.carpeta + (d.rama && d.rama !== 'HEAD' ? ':' + d.rama : '');
    if (todo) { r.lo = lo.map(function (x) { return { k: x.k, h: x.h, t: x.t }; }); r.ta = d.ta.filter(function (x) { return x.k !== 'x'; }).map(function (x) { return { k: x.k, t: x.t }; }); r.cx = Math.min(100, Math.round(d.cx / detalle.VENTANA * 100)); r.modelo = d.modelo; }
    return r;
  }
  function pendiente(r, c, req) {
    var p = G.de(c.id);
    r.pedido = puede(req) ? p.pedido : null;
    r.sigue = puede(req) ? p.sigue : 0;
    if (p.pedido) r.estado = 'espera';
    // Mientras espera una instrucción, Claude Code figura como trabajando.
    if (p.sigue) { r.estado = 'listo'; r.tardo = r.tardo || r.hace; }
    return r;
  }
  async function ruta(req, res) {
    var ahora = Date.now(), d, cuenta = {}, l, o = opciones();
    if (!puesto('claude')) return H.json(res, 200, { puesto: false, supported: true, cuenta: {}, chats: [], ultimo: null });
    if (puede(req)) G.mirando();   // los demás no pueden pedirle que siga: no lo demoran
    d = await ver(ahora);
    l = d.chats.map(function (c) { return [pendiente(salida(c, ahora), c, req), c]; }).sort(function (a, b) { return ORDEN[a[0].estado] - ORDEN[b[0].estado]; });
    l.forEach(function (x) { cuenta[x[0].estado] = (cuenta[x[0].estado] || 0) + 1; });
    if (o.detalle) { us.ver(ahora); det.olvidar(d.chats.map(function (c) { return c.id; })); }
    l = await Promise.all(l.slice(0, MAX).map(function (x) { return o.detalle ? conDetalle(x[0], x[1], req) : x[0]; }));
    H.json(res, 200, { puesto: true, supported: d.supported, detalle: o.detalle, cuenta: cuenta, chats: l, ultimo: d.ultimo && salida(d.ultimo, ahora) });
  }
  async function chat(req, res, u) {
    var ahora = Date.now(), c, r;
    if (puede(req)) G.mirando();
    c = puesto('claude') && (await ver(ahora)).chats.filter(function (x) { return x.id && x.id === u.searchParams.get('id'); })[0];
    if (!c) return H.json(res, 404, { error: 'not_found', reason: TX.t('Ese chat ya no está abierto') });
    r = pendiente(salida(c, ahora), c, req);
    if (opciones().detalle) { us.ver(ahora); await conDetalle(r, c, req, true); }
    H.json(res, 200, r);
  }
  async function responder(req, res) {
    var b = await H.leerJson(req, 1024), bien = b && (typeof b.si === 'boolean' ? G.responder(b.id, b.si) : G.seguir(b.id, b.n));
    if (!bien) return H.json(res, 409, { error: 'gone', reason: TX.t('Ya se respondió o no está más') });
    cache = null;
    H.json(res, 200, { ok: true });
  }
  // Quien no puede responder se entera igual de que hay un pedido, sin ver cuál.
  async function novedades(req, res) {
    var n = await G.novedades(), p = n.pedidos[n.pedidos.length - 1];
    if (!puede(req)) { n.pedidos = []; if (p && opciones().avisos) n.aviso = { n: p.id, tipo: 'espera', nombre: p.nombre, tardo: 0 }; }
    H.json(res, 200, n);
  }
  // Lo que ve /pc › Conexiones.
  async function estado(res) {
    var d = await ver(Date.now());
    H.json(res, 200, { hay: d.supported, chats: d.chats.length, eventos: ganchos.EVENTOS, opciones: opciones() });
  }
  async function cambiar(req, res) {
    var b = await H.leerJson(req, 1024), antes = opciones(), r, o;
    if (b && b.detalle === false) b.plan = false;   // va adentro del detalle: al volver a prenderlo, se pregunta de nuevo
    r = b && ctx.config.set({ claude: b });
    if (!r || r.error) return H.json(res, r && r.error === 'save_failed' ? 500 : 400, { error: 'bad_value', reason: TX.t('No se pudo guardar el cambio') });
    o = opciones();
    if (!G.poner(o)) {
      ctx.config.set({ claude: antes });
      return H.json(res, 500, { error: 'settings', reason: TX.t('No se pudo cambiar la configuración de Claude Code (settings.json). Fijate que el archivo esté bien y probá de nuevo.') });
    }
    if (antes.plan && !o.plan) P.olvidar();
    estado(res);
  }
  async function verUso(req, res) {
    var o = opciones(), ahora = Date.now(), r;
    if (!o.detalle || !puesto('uso')) return H.json(res, 200, { activo: false });
    if (o.plan) await ver(ahora);   // los chats abiertos: su programa puede ser el único que haya
    r = us.ver(ahora);
    r.activo = true;
    r.plan = o.plan ? P.ver(ahora) : null;
    H.json(res, 200, r);
  }
  return {
    rutas: {
      'GET /api/claude': ruta, 'GET /api/claude/chat': chat, 'POST /api/claude/responder': responder,
      'GET /api/claude/uso': verUso, 'GET /api/claude/novedades': novedades,
      'GET /api/claude/estado': function (req, res) { return estado(res); }, 'POST /api/claude/opciones': cambiar,
      'POST /api/claude/gancho': async function (req, res) {
        if (!G.valida(req.headers['x-dockit-clave'])) return H.json(res, 403, { error: 'forbidden' });
        G.recibir(await H.leerJson(req, 8 << 20), res);
      }
    },
    alIniciar: function () { G.aplicar(opciones()); },
    cerrar: function () { us.cortar(); P.cerrar(); G.cerrar(); }
  };
}
module.exports = { crear: crear, leerChat: leerChat };
