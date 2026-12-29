'use strict';
// Responder a Claude Code desde el dispositivo: permisos, avisos y «Pedirle que siga». Claude Code avisa por HTTP (sus hooks) a esta
// dirección, y si no contesta nadie sigue como siempre: el pedido se ve a la vez en la PC, y vale lo primero que se responda. Con
// Dockit cerrado no cambia nada.
// Agrega y saca lo suyo de ~/.claude/settings.json, sin tocar lo demás, y solo cuando se lo pide /pc.
var fs = require('fs'), path = require('path'), crypto = require('crypto');
var TX = require('../../idioma'), D = require('./detalle');
var RUTA = '/api/claude/gancho', MIA = /^http:\/\/127\.0\.0\.1:\d+\/api\/claude\/gancho$/;
var EVENTOS = ['PermissionRequest', 'Stop', 'StopFailure'], PLAZO = { PermissionRequest: 600, Stop: 75, StopFailure: 10 };
var FRASES = ['Seguí con lo que falta', 'Corré las pruebas', 'Hacé el commit'], ESPERAS = [15, 30, 60];
var LARGO = 8000, LINEAS = 200, VISTO = 10000, REVISAR = 1500;

// ---------- Marca ----------
// Viaja en cada respuesta (http.js, X-Claude) y cambia con cada pedido o aviso: así se entera cualquier pantalla sin preguntar.
var M = { base: crypto.randomBytes(3).toString('hex'), n: 0, activa: false };
function marca() { return M.activa ? M.base + M.n : ''; }

// ---------- settings.json ----------
function mio(h) { return !!h && MIA.test(h.url); }
function mia(g) { return !!g && Array.isArray(g.hooks) && g.hooks.some(mio); }
// La configuración sin lo de Dockit y, si hay clave, con lo suyo de nuevo. No cambia o.
function conGanchos(o, puerto, clave) {
  var n = JSON.parse(JSON.stringify(o || {})), h = n.hooks && typeof n.hooks === 'object' ? n.hooks : {};
  Object.keys(h).forEach(function (k) {
    if (!Array.isArray(h[k])) return;
    if (!h[k].some(mia)) return;
    // En el mismo grupo puede haber alguno que no es de Dockit: queda.
    h[k] = h[k].filter(function (g) { if (!mia(g)) return true; g.hooks = g.hooks.filter(function (x) { return !mio(x); }); return g.hooks.length; });
    if (!h[k].length) delete h[k];
  });
  if (clave) EVENTOS.forEach(function (k) {
    h[k] = (Array.isArray(h[k]) ? h[k] : []).concat({ hooks: [{ type: 'http', url: 'http://127.0.0.1:' + puerto + RUTA, timeout: PLAZO[k], headers: { 'X-Dockit': '1', 'X-Dockit-Clave': clave } }] });
  });
  if (Object.keys(h).length) n.hooks = h; else delete n.hooks;
  return n;
}
function escribir(base, puerto, clave) {
  var f = path.join(base, 'settings.json'), antes = null, o, n;
  try { antes = fs.readFileSync(f, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') return false; }
  try { o = antes === null || !antes.trim() ? {} : JSON.parse(antes.replace(/^\ufeff/, '')); } catch (e) { return false; }   // con comentarios o roto: no se toca
  if (!o || typeof o !== 'object' || Array.isArray(o) || (o.hooks && (typeof o.hooks !== 'object' || Array.isArray(o.hooks)))) return false;
  n = JSON.stringify(conGanchos(o, puerto, clave), null, 2);
  if (n === JSON.stringify(o, null, 2)) return true;
  try {
    f = fs.existsSync(f) ? fs.realpathSync(f) : f;   // puede ser un enlace a otra carpeta
    fs.writeFileSync(f + '.dockit.tmp', n + '\n'); fs.renameSync(f + '.dockit.tmp', f);
    return true;
  } catch (e) { return false; }
}

// ---------- Lo que se muestra de un pedido ----------
// Los que no se ven o dan vuelta el texto: se muestran con su código.
var INVISIBLES = /[\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;
// Todo lo que se aprueba tiene que verse: los campos que no son el comando o el cambio van en su propia línea, y una herramienta de un
// servidor MCP, con su nombre completo (mcp__x__Bash no es Bash). [[tipo, línea]]: tipo 'mas' o 'men' en un cambio de archivo. null si es muy largo para verlo entero: se responde en la PC.
function mostrar(nombre, e) {
  var h = nombre = String(nombre || ''), l = [], n, vistos = { description: 1 };   // la descripción la escribe Claude: no cambia lo que se hace
  function texto(s) { return typeof s === 'string' ? s.replace(/\r/g, '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').replace(INVISIBLES, function (c) { return '<U+' + c.charCodeAt(0).toString(16).toUpperCase() + '>'; }) : ''; }
  function resto() { Object.keys(e).forEach(function (k) { if (!vistos[k]) cada(texto(k) + ': ' + (typeof e[k] === 'string' ? e[k] : JSON.stringify(e[k])), '', ''); }); }
  function cada(s, k, signo) { s = texto(s); if (s) s.replace(/\n$/, '').split('\n').forEach(function (x) { l.push([k, signo + x]); }); }
  e = e || {};
  if (h === 'Bash' || h === 'PowerShell') { cada(e.command, '', ''); if (!l.length) return null; l[0][1] = '$ ' + l[0][1]; vistos.command = 1; }
  else if (h === 'Edit') { l.push(['', texto(e.file_path)]); cada(e.old_string, 'men', '- '); cada(e.new_string, 'mas', '+ '); vistos.file_path = vistos.old_string = vistos.new_string = 1; if (e.replace_all === false) vistos.replace_all = 1; }
  else if (h === 'Write') { l.push(['', texto(e.file_path)]); cada(e.content, 'mas', '+ '); vistos.file_path = vistos.content = 1; }
  else { vistos = {}; if (/__/.test(h)) l.push(['', texto(h)]); }
  resto();
  n = l.reduce(function (a, x) { return a + x[1].length; }, 0);
  return !l.length || n > LARGO || l.length > LINEAS ? null : l;
}

// o: { base, datos, puerto, log, opciones(): config.claude, sesion(id): Promise<{ nombre, estado } | null> }
function crear(o) {
  var archivo = path.join(o.datos, 'claude-gancho.json'), clave = '', pedidos = [], pausas = {}, aviso = null, visto = 0, reloj = 0;
  function cambio() { M.n++; }
  function conClave() {
    if (clave) return clave;
    try { clave = JSON.parse(fs.readFileSync(archivo, 'utf8')).clave || ''; } catch (e) { /* la primera vez */ }
    if (!/^[0-9a-f]{48}$/.test(clave)) { clave = crypto.randomBytes(24).toString('hex'); fs.mkdirSync(o.datos, { recursive: true }); fs.writeFileSync(archivo, JSON.stringify({ clave: clave }), { mode: 0o600 }); }
    return clave;
  }
  function alguna(c) { return c.permisos || c.avisos || c.seguir; }
  // Deja settings.json como pide la configuración c. false: no se pudo leer o escribir.
  function poner(c) { var bien = escribir(o.base, o.puerto, alguna(c) ? conClave() : ''); if (bien) aplicar(c); return bien; }
  function aplicar(c) {
    M.activa = !!alguna(c);
    if (!c.permisos) pedidos.slice().forEach(function (p) { p.fin({}); });
    if (!c.seguir) Object.keys(pausas).forEach(function (k) { pausas[k].fin({}); });
    if (!c.avisos) aviso = null;
    cambio();
  }

  function contestar(res, x) { if (res.writableEnded || res.destroyed) return; res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(x)); }
  // Un pedido queda abierto hasta que se responde acá, en la PC (revisar) o Claude Code corta.
  function abrir(b, res, lineas) {
    var p = { id: crypto.randomBytes(8).toString('hex'), s: b.session_id, h: D.paso(b.tool_name, null).h, c: lineas, at: Date.now(), espero: false };
    p.fin = function (x) { var i = pedidos.indexOf(p); if (i < 0) return; pedidos.splice(i, 1); contestar(res, x); cambio(); };
    res.on('close', function () { p.fin({}); });
    pedidos.push(p); cambio();
    clearTimeout(reloj); reloj = setTimeout(revisar, 300);
  }
  // Claude Code no corta el pedido si se responde en la PC: se nota porque el chat deja de esperar, o porque
  // cambió de estado después del pedido (se respondió antes de la primera mirada).
  async function revisar() {
    var l = pedidos.slice(), i, s;
    for (i = 0; i < l.length; i++) {
      s = await o.sesion(l[i].s);
      if (s && s.estado === 'espera') l[i].espero = true;
      else if (l[i].espero || (s && s.cambio > l[i].at && Date.now() - l[i].at > 3000)) l[i].fin({});
    }
    clearTimeout(reloj);
    reloj = pedidos.length ? setTimeout(revisar, REVISAR) : 0;
  }
  function avisar(tipo, b, tardo) {
    o.sesion(b.session_id).then(function (s) {
      aviso = { n: ++M.n, tipo: tipo, nombre: (s && s.nombre) || path.basename(String(b.cwd || '')) || 'Claude', tardo: s && s.tardo || tardo || 0, at: Date.now(), s: b.session_id };
    });
  }
  function recibir(b, res) {
    var c = o.opciones(), s = b && typeof b.session_id === 'string' ? b.session_id : '', l, k = b && b.hook_event_name, p, t;
    if (!s || !alguna(c)) return contestar(res, {});
    if (k === 'PermissionRequest') {
      // Una pregunta o un plan no se responden con sí o no.
      l = c.permisos && !/^(AskUserQuestion|ExitPlanMode)$/.test(b.tool_name) ? mostrar(b.tool_name, b.tool_input) : null;
      if (l) return abrir(b, res, l);
      if (c.avisos) avisar('espera', b);
      return contestar(res, {});
    }
    if (k === 'Stop' || k === 'StopFailure') {
      pedidos.filter(function (x) { return x.s === s; }).forEach(function (x) { x.fin({}); });
      if (c.avisos) avisar(k === 'Stop' ? 'listo' : 'fallo', b);
      // Solo espera si alguien está mirando el widget: si no, demoraría a Claude para nada.
      if (k === 'Stop' && c.seguir && Date.now() - visto < VISTO) {
        if (pausas[s]) pausas[s].fin({});
        p = pausas[s] = { hasta: Date.now() + c.espera * 1000 };
        p.fin = function (x) { if (pausas[s] !== p) return; clearTimeout(t); delete pausas[s]; contestar(res, x); cambio(); };
        t = setTimeout(function () { p.fin({}); }, c.espera * 1000);
        res.on('close', function () { p.fin({}); });
        return cambio();
      }
    }
    contestar(res, {});
  }
  return {
    valida: function (k) { var a = Buffer.from(String(k || '')), b = Buffer.from(conClave()); return a.length === b.length && crypto.timingSafeEqual(a, b); },
    recibir: recibir, poner: poner, aplicar: aplicar,
    mirando: function () { visto = Date.now(); },
    // Lo pendiente de un chat: { pedido, sigue (segundos que quedan) }.
    de: function (s) { var p = pedidos.filter(function (x) { return x.s === s; })[0], q = pausas[s]; return { pedido: p ? { id: p.id, h: p.h, c: p.c } : null, sigue: q ? Math.max(1, Math.ceil((q.hasta - Date.now()) / 1000)) : 0 }; },
    responder: function (id, si) {
      var p = pedidos.filter(function (x) { return x.id === id; })[0];
      if (!p) return false;
      p.fin({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: si ? { behavior: 'allow' } : { behavior: 'deny', message: TX.t('Lo rechacé desde el dispositivo. Buscá otra forma o preguntame.') } } });
      return true;
    },
    seguir: function (s, n) { if (!pausas[s] || !FRASES[n]) return false; pausas[s].fin({ decision: 'block', reason: TX.t(FRASES[n]) }); return true; },
    // Para cualquier pantalla: los pedidos abiertos y el último aviso, si es de recién.
    novedades: async function () {
      var l = await Promise.all(pedidos.map(async function (p) { var s = await o.sesion(p.s); return { id: p.id, h: p.h, c: p.c, nombre: (s && s.nombre) || 'Claude' }; }));
      return { v: marca(), pedidos: l, aviso: aviso && Date.now() - aviso.at < 20000 ? { n: aviso.n, tipo: aviso.tipo, nombre: aviso.nombre, tardo: aviso.tardo } : null };
    },
    cerrar: function () { clearTimeout(reloj); pedidos.slice().forEach(function (p) { p.fin({}); }); Object.keys(pausas).forEach(function (k) { pausas[k].fin({}); }); }
  };
}
module.exports = { crear: crear, marca: marca, conGanchos: conGanchos, escribir: escribir, mostrar: mostrar, EVENTOS: EVENTOS, ESPERAS: ESPERAS };
