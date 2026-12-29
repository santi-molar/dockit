'use strict';
// El detalle de un chat de Claude Code: sus últimos pasos, lo que dijo, las tareas, el contexto. Sale de la conversación, que Claude Code
// guarda en ~/.claude/projects/<carpeta>/<sesión>.jsonl. Solo con «Detalle y uso» prendido en /pc. Es un formato interno: lo que no se
// entienda se saltea. La primera vez se lee el final del archivo; después, solo lo nuevo.
var fs = require('fs'), path = require('path');
var COLA = 2 << 20, PASOS = 24, VENTANA = 1e6;   // VENTANA: el contexto de los modelos de hoy, mientras no lo diga Claude Code 
var UTIL = ['"type":"assistant"', '"type":"user"'];

function linea(s, n) { return typeof s === 'string' ? s.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n) : ''; }
function parrafo(s, n) { return typeof s === 'string' ? s.replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, n) : ''; }
function archivo(s) { return linea(s, 300).split(/[\\/]/).filter(Boolean).slice(-2).join('/'); }
function base(s) { return linea(s, 300).split(/[\\/]/).filter(Boolean).pop() || ''; }
function lineas(s) { return typeof s === 'string' && s ? s.replace(/\n$/, '').split('\n').length : 0; }
// Las de los servidores MCP llegan como mcp__servidor__herramienta.
function herramienta(n) { return linea(n, 80).split('__').pop(); }

// Lo que se ve de un paso: { h: herramienta, t: texto, d: qué está haciendo (tipo y nombre, para traducir en el dispositivo) }.
function paso(nombre, e) {
  var h = herramienta(nombre), p = { h: h, t: '', d: ['usa', h] };
  e = e || {};
  if (h === 'Bash' || h === 'PowerShell') { p.t = linea(e.command, 200); p.d = linea(e.description, 100) ? ['texto', linea(e.description, 100)] : ['comando', '']; }
  else if (h === 'Read') { p.t = archivo(e.file_path); p.d = ['lee', base(e.file_path)]; }
  else if (h === 'Edit' || h === 'Write' || h === 'MultiEdit' || h === 'NotebookEdit') {
    p.t = archivo(e.file_path || e.notebook_path); p.d = ['edita', base(e.file_path || e.notebook_path)];
    if (h === 'Edit') p.t += ' +' + lineas(e.new_string) + ' −' + lineas(e.old_string);
    if (h === 'Write') p.t += ' +' + lineas(e.content);
  } else if (h === 'Grep' || h === 'Glob') { p.t = linea(e.pattern, 120); p.d = ['busca', '']; }
  else p.t = linea(e.description || e.query || e.url || e.subject || e.title || e.prompt || '', 120);
  return p;
}

// ---------- Tareas ----------
// Las listas de Claude Code (TodoWrite, TaskCreate y TaskUpdate) y la de la app de escritorio (update_plan). Estado: 'h' hecha, 'a' la de ahora, ''.
function estadoTarea(s) { return s === 'completed' ? 'h' : s === 'in_progress' ? 'a' : ''; }
function tareas(c, nombre, e) {
  var h = herramienta(nombre), l = c.ta, i;
  if (!e) return;
  if (h === 'TodoWrite' && Array.isArray(e.todos)) c.ta = e.todos.map(function (x) { return { t: linea(x && x.content, 120), k: estadoTarea(x && x.status) }; });
  else if (h === 'TaskCreate') l.push({ n: ++c.nt, t: linea(e.subject, 120), k: '' });
  else if (h === 'TaskUpdate') l.forEach(function (x) { if (String(x.n) === String(e.taskId) && e.status) x.k = e.status === 'deleted' ? 'x' : estadoTarea(e.status); });
  else if (h === 'update_plan') {
    if (Array.isArray(e.items)) c.ta = e.items.map(function (x) { return { t: linea(x && x.content, 120), k: estadoTarea(x && x.status) }; });
    if (e.advance) { l.forEach(function (x) { if (x.k === 'a') x.k = 'h'; }); for (i = 0; i < l.length; i++) if (!l[i].k) { l[i].k = 'a'; break; } }
    if (Array.isArray(e.done)) e.done.forEach(function (n) { if (l[n - 1]) l[n - 1].k = 'h'; });
    if (l[e.start - 1]) { l.forEach(function (x) { if (x.k === 'a') x.k = ''; }); l[e.start - 1].k = 'a'; }
  }
  if (c.ta.length > 40) c.ta = c.ta.slice(-40);
}

function nuevo() { return { pos: -1, lo: [], ta: [], nt: 0, abiertos: {}, cx: 0, modelo: '', rama: '', carpeta: '' }; }
function sumar(c, x) { c.lo.push(x); if (c.lo.length > PASOS) c.lo.shift(); }
// Una línea de la conversación, ya leída. c: lo que se sabe del chat. Las de un subagente no cuentan.
function anotar(c, o) {
  var m = o && o.message, u;
  if (!m || o.isSidechain || o.isMeta) return;
  if (o.gitBranch) c.rama = linea(o.gitBranch, 60);
  if (o.type === 'assistant') {
    u = m.usage;
    if (u && m.model !== '<synthetic>') { c.cx = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) || c.cx; c.modelo = linea(m.model, 60); }
    (Array.isArray(m.content) ? m.content : []).forEach(function (b) {
      var p;
      if (b.type === 'text' && parrafo(b.text, 1)) sumar(c, { k: 'tx', t: parrafo(b.text, 900) });
      if (b.type !== 'tool_use') return;
      tareas(c, b.name, b.input);
      p = paso(b.name, b.input); p.k = 'run';
      c.abiertos[b.id] = p;
      sumar(c, p);
    });
  } else if (o.type === 'user') {
    if (typeof m.content === 'string') return pedido(c, m.content);
    (Array.isArray(m.content) ? m.content : []).forEach(function (b) {
      if (b.type === 'text') pedido(c, b.text);
      else if (b.type === 'tool_result' && c.abiertos[b.tool_use_id]) { c.abiertos[b.tool_use_id].k = b.is_error ? 'no' : 'ok'; delete c.abiertos[b.tool_use_id]; }
    });
  }
}
// Lo que se le pidió. Lo que agrega Claude Code (recordatorios, comandos) empieza con una etiqueta.
function pedido(c, t) {
  t = parrafo(t, 400);
  if (!t || /^</.test(t)) return;
  Object.keys(c.abiertos).forEach(function (k) { c.abiertos[k].k = 'no'; });   // quedó cortado
  c.abiertos = {};
  sumar(c, { k: 'u', t: t });
}

function crear(base) {
  var dir = path.join(base, 'projects'), chats = {}, donde = {};
  // La carpeta sale de la ruta del proyecto; si no está ahí (cambió de carpeta), se busca.
  async function ubicar(id) {
    var l, i, f;
    if (donde[id]) return donde[id];
    if (!/^[\w-]{8,64}$/.test(id)) return null;
    try { l = await fs.promises.readdir(dir); } catch (e) { return null; }
    for (i = 0; i < l.length; i++) {
      f = path.join(dir, l[i], id + '.jsonl');
      if (fs.existsSync(f)) return (donde[id] = f);
    }
    return null;
  }
  async function leer(id) {
    var f = await ubicar(id), c = chats[id] || (chats[id] = nuevo()), st, h, b, desde, i, j, l;
    if (!f) return c;
    if (c.leyendo) return c.leyendo;
    c.leyendo = (async function () {
      try {
        st = await fs.promises.stat(f);
        if (st.size < c.pos) c = chats[id] = nuevo();   // lo reescribió
        if (st.size === c.pos) return c;
        desde = Math.max(c.pos, st.size - COLA, 0);
        h = await fs.promises.open(f, 'r');
        try { b = Buffer.alloc(st.size - desde); await h.read(b, 0, b.length, desde); } finally { await h.close(); }
        i = desde && desde !== c.pos ? b.indexOf(10) + 1 : 0;   // la primera, cortada
        while ((j = b.indexOf(10, i)) >= 0) {
          l = b.toString('utf8', i, j); i = j + 1;
          if (l.indexOf(UTIL[0]) < 0 && l.indexOf(UTIL[1]) < 0) continue;
          try { anotar(c, JSON.parse(l)); } catch (e) { /* otra forma: se saltea */ }
        }
        c.pos = desde + i;
      } catch (e) { /* se borró o está ocupado: queda lo que había */ }
      return c;
    })();
    try { return await c.leyendo; } finally { (chats[id] || {}).leyendo = c.leyendo = null; }
  }
  return { leer: leer, olvidar: function (vivos) { Object.keys(chats).forEach(function (k) { if (vivos.indexOf(k) < 0) { delete chats[k]; delete donde[k]; } }); } };
}
module.exports = { crear: crear, nuevo: nuevo, anotar: anotar, paso: paso, VENTANA: VENTANA };
