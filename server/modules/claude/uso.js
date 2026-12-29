'use strict';
// Uso de Claude Code en esta PC: los tokens que escribió (con lo que piensa, sin lo que lee), por día, hora y proyecto. Sale de las
// conversaciones de ~/.claude/projects, que pueden ser cientos de MB: se leen de a poco y solo lo nuevo, y en los datos de Dockit
// quedan los totales (claude-uso.json), nunca el contenido. Claude Code borra las viejas: los totales quedan.
var fs = require('fs'), path = require('path');
var PARTE = 1 << 20, PAUSA = 12, CADA = 30000, CORTE = 5 * 60000, DIAS = 34 * 7;   // CORTE: más que esto sin nada no es tiempo de uso
var MARCA = Buffer.from('"output_tokens"'), DEL_ASISTENTE = Buffer.from('"type":"assistant"');

function dos(n) { return (n < 10 ? '0' : '') + n; }
function clave(d) { return d.getFullYear() + '-' + dos(d.getMonth() + 1) + '-' + dos(d.getDate()); }
function dia(ahora, atras) { var d = new Date(ahora); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - atras); return d; }
// Un worktree es del proyecto de donde salió.
function proyecto(cwd) { return String(cwd || '').split(/[\\/]\.claude[\\/]worktrees[\\/]/)[0].split(/[\\/]/).filter(Boolean).pop() || '?'; }

function vacio() { return { v: 1, archivos: {}, dias: {} }; }
// Suma a D (los totales) una línea del asistente. a: el estado de su archivo { p: hasta dónde se leyó, id, n: el último mensaje y lo ya contado, t: su hora, s: total }.
function sumar(D, a, o, chat) {
  var m = o.message, n, t = Date.parse(o.timestamp), f, d, h, p;
  if (!m || !m.usage || !t) return;
  n = m.usage.output_tokens || 0;
  // Un mensaje ocupa varias líneas, una por bloque, y todas traen el total.
  if (m.id === a.id) { h = n; n = Math.max(0, n - a.n); a.n = Math.max(a.n, h); } else { a.id = m.id; a.n = n; }
  f = new Date(t); d = D.dias[clave(f)] || (D.dias[clave(f)] = { t: 0, ms: 0, h: [], p: {}, c: [] });
  h = Math.floor(f.getHours() / 2);
  d.t += n; d.h[h] = (d.h[h] || 0) + n;
  p = proyecto(o.cwd); d.p[p] = (d.p[p] || 0) + n;
  if (d.c.indexOf(chat) < 0) d.c.push(chat);
  if (a.t && t > a.t && t - a.t < CORTE) d.ms += t - a.t;
  a.t = t; a.s = (a.s || 0) + n;
}

// Lo que muestra el widget. Sin las horas sueltas, todo en tokens.
function resumir(D, ahora) {
  function de(n) { return D.dias[clave(dia(ahora, n))]; }
  function junta(desde, hasta) {
    var r = { t: 0, ms: 0, p: {}, c: {} }, n, d;
    for (n = desde; n <= hasta; n++) {
      if (!(d = de(n))) continue;
      r.t += d.t; r.ms += d.ms;
      Object.keys(d.p).forEach(function (k) { r.p[k] = (r.p[k] || 0) + d.p[k]; });
      d.c.forEach(function (k) { r.c[k] = 1; });
    }
    return r;
  }
  function periodo(r, barras, ya) {
    return { total: r.t, min: Math.round(r.ms / 60000), chats: Object.keys(r.c).length, barras: barras, ya: ya,
      proyectos: Object.keys(r.p).map(function (k) { return { n: k.slice(0, 60), t: r.p[k] }; }).filter(function (x) { return x.t; }).sort(function (a, b) { return b.t - a.t; }).slice(0, 3) };
  }
  var hoy = de(0) || { h: [] }, h = Math.floor(new Date(ahora).getHours() / 2), fin = Math.max(5, h), horas = [], semana = [], mes = [], cuadros = [], seguidos = 0, n, max = 0, l;
  for (n = fin - 5; n <= fin; n++) horas.push({ h: n * 2, t: hoy.h[n] || 0 });
  for (n = 6; n >= 0; n--) semana.push({ d: dia(ahora, n).getDay(), t: (de(n) || { t: 0 }).t });
  for (n = 3; n >= 0; n--) mes.push({ f: [dia(ahora, n * 7 + 6).getDate(), dia(ahora, n * 7 + 6).getMonth() + 1], t: junta(n * 7, n * 7 + 6).t });
  // Un cuadrado por día, en columnas de lunes a domingo; el tono va por cuartos del día más usado sin contar los picos.
  l = Object.keys(D.dias).map(function (k) { return D.dias[k].t; }).filter(Boolean).sort(function (a, b) { return a - b; });
  max = l.length ? l[Math.floor((l.length - 1) * .9)] : 0;
  for (n = 33 * 7 + (dia(ahora, 0).getDay() + 6) % 7; n >= 0; n--) { h = (de(n) || { t: 0 }).t; cuadros.push(h ? Math.min(4, Math.ceil(h / max * 4)) : 0); }
  for (n = de(0) && de(0).t ? 0 : 1; de(n) && de(n).t; n++) seguidos++;   // hoy todavía puede no haber empezado
  return { hoy: periodo(junta(0, 0), horas, Math.floor(new Date(ahora).getHours() / 2) - fin + 5), sem: periodo(junta(0, 6), semana, 6), mes: periodo(junta(0, 27), mes, 3), cuadros: cuadros.join(''), seguidos: seguidos };
}

function crear(base, datos, log) {
  var dir = path.join(base, 'projects'), f = path.join(datos, 'claude-uso.json'), D = null, corre = null, ult = 0, corta = false, listo = false;
  function cargar() {
    var o;
    if (D) return;
    try { o = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { /* la primera vez */ }
    D = o && o.v === 1 && o.archivos && o.dias ? o : vacio();
    listo = !!(o && D === o && o.listo);
  }
  function guardar() {
    var viejo = clave(dia(Date.now(), DIAS));
    Object.keys(D.dias).forEach(function (k) { if (k < viejo) delete D.dias[k]; });
    try { fs.writeFileSync(f + '.tmp', JSON.stringify(D)); fs.renameSync(f + '.tmp', f); } catch (e) { log('Claude: no se pudo guardar el uso: ' + e.message); }
  }
  async function listar(d, r) {
    var l, i;
    try { l = await fs.promises.readdir(d, { withFileTypes: true }); } catch (e) { return r; }
    for (i = 0; i < l.length; i++) {
      if (l[i].isDirectory()) await listar(path.join(d, l[i].name), r);
      else if (/\.jsonl$/.test(l[i].name)) r.push(path.join(d, l[i].name));
    }
    return r;
  }
  function descansar() { return new Promise(function (ok) { setTimeout(ok, PAUSA); }); }
  // Lee lo nuevo de un archivo. Un subagente cuenta como parte de su chat.
  async function seguir(archivo) {
    var k = path.relative(dir, archivo).replace(/\\/g, '/'), a = D.archivos[k] || (D.archivos[k] = { p: 0 }), chat = (k.split('/')[1] || k).replace(/\.jsonl$/, '').slice(0, 13), st, h, b, resto = null, pos, n, i, j, x;
    try { st = await fs.promises.stat(archivo); } catch (e) { return false; }
    if (st.size < a.p) a.p = st.size;   // lo reescribieron: lo anterior ya está contado
    if (st.size === a.p) return false;
    h = await fs.promises.open(archivo, 'r');
    try {
      pos = a.p; b = Buffer.allocUnsafe(PARTE);
      while (!corta) {
        n = (await h.read(b, 0, PARTE, pos)).bytesRead;
        if (!n) break;
        pos += n;
        x = resto ? Buffer.concat([resto, b.subarray(0, n)]) : b.subarray(0, n);
        i = 0;
        while ((j = x.indexOf(10, i)) >= 0) {
          linea(x.subarray(i, j), a, chat);
          i = j + 1;
        }
        resto = i < x.length ? Buffer.from(x.subarray(i)) : null;
        a.p = pos - (resto ? resto.length : 0);
        await descansar();
      }
    } finally { await h.close(); }
    return true;
  }
  function linea(l, a, chat) {
    if (l.indexOf(MARCA) < 0 || l.indexOf(DEL_ASISTENTE) < 0) return;
    try { l = JSON.parse(l.toString('utf8')); } catch (e) { return; }
    if (l.type === 'assistant') sumar(D, a, l, chat);
  }
  async function leer() {
    var l, i, cambio = false, hay = {};
    cargar();
    l = await listar(dir, []);
    for (i = 0; i < l.length && !corta; i++) {
      hay[path.relative(dir, l[i]).replace(/\\/g, '/')] = 1;
      try { if (await seguir(l[i])) { cambio = true; if (!listo && i % 10 === 9) guardar(); } } catch (e) { /* ocupado: en la próxima */ }
    }
    if (corta) return;
    if (l.length) Object.keys(D.archivos).forEach(function (k) { if (!hay[k]) { delete D.archivos[k]; cambio = true; } });
    if (!listo) { listo = D.listo = true; cambio = true; }
    if (cambio) guardar();
  }
  // Pone al día lo que haga falta sin esperar, y contesta con lo que hay.
  function ver(ahora) {
    var r;
    cargar();
    if (!corre && ahora - ult > CADA) { corta = false; corre = leer().catch(function (e) { log('Claude: ' + e.message); }).then(function () { corre = null; ult = Date.now(); }); }
    r = resumir(D, ahora);
    r.leyendo = !listo;
    return r;
  }
  return {
    ver: ver, alDia: function () { ver(Date.now()); return corre || Promise.resolve(); },
    // Lo que escribió un chat, con sus subagentes.
    total: function (id) { var t = 0; cargar(); Object.keys(D.archivos).forEach(function (k) { if (k.split('/')[1] === id + '.jsonl' || k.split('/')[1] === id) t += D.archivos[k].s || 0; }); return t; },
    cortar: function () { corta = true; if (D && corre) guardar(); }
  };
}
module.exports = { crear: crear, sumar: sumar, resumir: resumir, vacio: vacio, proyecto: proyecto, clave: clave };
