'use strict';
// Estado de los chats de Claude Code en esta PC, para su widget de Inicio (GUIA-ESTILO.md §13). Solo lectura: Claude Code
// deja un archivo por chat abierto en ~/.claude/sessions/<pid>.json, con el nombre, la carpeta y el estado (lo mismo que
// muestra `claude agents --json`, que tarda demasiado para consultarlo seguido). No se leen las conversaciones.
// Es un formato interno, sin documentar: lo que falte o no se entienda se saltea.
// Contesta solo si el widget está puesto: los nombres de los chats no salen de la PC si nadie los pidió.
var fs = require('fs'), os = require('os'), path = require('path'), execFile = require('child_process').execFile, H = require('../../http'), lugares = require('../../../web/nucleo/lugares');
var RECIENTE = 30 * 60000, MAX = 3, CACHE = 1000;
var ORDEN = { espera: 0, trabaja: 1, listo: 2, reposo: 3 };

function vivo(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }
// Si Claude Code se cortó de golpe, su archivo queda, y otro programa puede tener ahora ese número de proceso. procStart
// es la hora en que empezó el proceso (FILETIME): se compara una sola vez por chat. Si no se puede saber, vale.
var inicios = {};
function esElMismo(pid, procStart) {
  var k = pid + ':' + procStart;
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
  var dir = path.join(base, 'sessions'), previos = {}, ultimo = null, cache = null;

  async function leer(ahora) {
    var nombres, vistos = {}, chats = [];
    try { nombres = await fs.promises.readdir(dir); }
    catch (e) { return { supported: fs.existsSync(base), chats: [], ultimo: ultimo }; }
    await Promise.all(nombres.map(async function (n) {
      var m = /^(\d+)\.json$/.exec(n), o, c;
      if (!m || !vivo(+m[1])) return;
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
  // Las horas van como segundos transcurridos: el reloj del dispositivo puede estar corrido.
  function salida(c, ahora) {
    return { nombre: c.nombre, carpeta: c.carpeta, estado: c.estado, permiso: c.permiso, hace: Math.max(0, Math.round((ahora - c.desde) / 1000)), tardo: Math.round(c.tardo / 1000) };
  }
  async function ruta(req, res) {
    var i = ctx.config.interfaz(), l = i.lugares, ahora = Date.now(), d, cuenta = {};
    if (!(l && lugares.donde(l, 'claude')) && lugares.pagina(i.celular, 'claude') < 0) return H.json(res, 200, { puesto: false, supported: true, cuenta: {}, chats: [], ultimo: null });
    if (!cache || ahora - cache.at > CACHE) cache = { at: ahora, p: leer(ahora) };
    d = await cache.p;
    d.chats.forEach(function (c) { cuenta[c.estado] = (cuenta[c.estado] || 0) + 1; });
    H.json(res, 200, { puesto: true, supported: d.supported, cuenta: cuenta, chats: d.chats.slice(0, MAX).map(function (c) { return salida(c, ahora); }), ultimo: d.ultimo && salida(d.ultimo, ahora) });
  }
  return { rutas: { 'GET /api/claude': ruta } };
}
module.exports = { crear: crear, leerChat: leerChat };
