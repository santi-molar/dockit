'use strict';
// Las notas del widget de Inicio, en notas.json de la carpeta de datos. Se escriben en la PC (/pc, Notas); desde un
// dispositivo solo se tildan tareas. Una nota (sus medidas y colores, en web/nucleo/notas.js):
//   { id, k: 'texto' | 'lista' | 'imagen' | 'dibujo', t (en una imagen, lo que va abajo), items: [{ id, t, ok }], img, trazos: ['x y x y…'], c: color, s: tamaño (0 a 2), x, y, g: giro en grados, z: cuál queda adelante }
// Las imágenes van aparte, en la carpeta notas: <img>.jpg, con el hash del contenido como nombre. La página ya las manda achicadas.
var fs = require('fs'), path = require('path'), crypto = require('crypto'), N = require('../../../web/nucleo/notas');
var ID = /^[a-z0-9]{1,16}$/, TEXTO = 500, TAREA = 120, TAREAS = 30, PIE = 80, IMG = /^[a-f0-9]{16}$/, TRAZO = /^\d{1,4} \d{1,4}( \d{1,4} \d{1,4})*$/, NUEVA_MS = 600000;
var file = null, carpeta = null, tLimpiar = 0, notas = [], v = '', roto = false;

function marcar() { v = crypto.createHash('sha1').update(JSON.stringify(notas)).digest('hex').slice(0, 10); }
function init(dir) {
  file = path.join(dir, 'notas.json'); carpeta = path.join(dir, 'notas'); notas = []; roto = false;
  try {
    var l = JSON.parse(fs.readFileSync(file, 'utf8')).notas, vistas = {};
    if (!Array.isArray(l)) throw new Error('sin notas');
    notas = l.map(limpia).filter(function (n) { if (!n || vistas[n.id]) return false; vistas[n.id] = 1; return true; }).slice(0, N.MAX);
    roto = notas.length !== l.length;   // algo no se entendió: antes de pisar el archivo se guarda una copia
  } catch (e) { roto = e.code !== 'ENOENT'; }
  marcar(); limpiarImagenes();
}
function guardar(nuevas) {
  var tmp = file + '.' + process.pid + '.tmp';
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (roto) { fs.copyFileSync(file, file + '.roto'); roto = false; }
    fs.writeFileSync(tmp, JSON.stringify({ notas: nuevas }, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (e) { try { fs.unlinkSync(tmp); } catch (e2) { /* no llegó a crearse */ } return 'save_failed'; }
  notas = nuevas; marcar(); programarLimpieza();
  return null;
}

function rutaImagen(img) { return typeof img === 'string' && IMG.test(img) ? path.join(carpeta, img + '.jpg') : null; }
function imagen(img) { var r = rutaImagen(img); try { return r && fs.readFileSync(r); } catch (e) { return null; } }
// Guarda una imagen, todavía sin nota; devuelve su nombre, o null si no se pudo.
function subir(b) {
  var img = crypto.createHash('sha256').update(b).digest('hex').slice(0, 16), r = rutaImagen(img), tmp = r + '.tmp';
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;   // solo JPEG
  try { fs.mkdirSync(carpeta, { recursive: true }); fs.writeFileSync(tmp, b, { mode: 0o600 }); fs.renameSync(tmp, r); } catch (e) { return null; }
  programarLimpieza();
  return img;
}
// Borra las que ya no usa ninguna nota, al abrir y un rato después del último cambio, para que «Deshacer» encuentre la suya. Las
// recién subidas se dejan: su nota puede estar por guardarse. Las que nombra un notas.json.roto, también: pueden recuperarse.
function limpiarImagenes() {
  var usadas = {};
  [roto ? file : null, file + '.roto'].forEach(function (f) {
    try { (f && fs.readFileSync(f, 'utf8').match(/[a-f0-9]{16}/g) || []).forEach(function (i) { usadas[i + '.jpg'] = 1; }); } catch (e) { /* no hay */ }
  });
  notas.forEach(function (n) { if (n.img) usadas[n.img + '.jpg'] = 1; });
  try { fs.readdirSync(carpeta).forEach(function (f) { if (/^[a-f0-9]{16}\.jpg(\.tmp)?$/.test(f) && !usadas[f] && Date.now() - fs.statSync(path.join(carpeta, f)).mtimeMs > NUEVA_MS) fs.unlinkSync(path.join(carpeta, f)); }); } catch (e) { /* sin carpeta, o en uso: la próxima */ }
}
function programarLimpieza() { clearTimeout(tLimpiar); tLimpiar = setTimeout(limpiarImagenes, NUEVA_MS + 60000); tLimpiar.unref(); }

function numero(n, min, max) { return typeof n === 'number' && isFinite(n) ? Math.round(Math.max(min, Math.min(max, n))) : null; }
function texto(t, max, renglones) { return typeof t === 'string' ? t.replace(renglones ? /[\u0000-\u0009\u000b-\u001f]/g : /[\u0000-\u001f]/g, ' ').slice(0, max) : ''; }
// Copia con lo justo, o null si no es una nota. Una tarea sin texto no se guarda; una nota vacía, tampoco.
function limpia(n) {
  var r, vistos = {};
  if (!n || typeof n !== 'object' || typeof n.id !== 'string' || !ID.test(n.id) || ['texto', 'lista', 'imagen', 'dibujo'].indexOf(n.k) < 0 || !Object.prototype.hasOwnProperty.call(N.COLORES, n.c)) return null;
  r = { id: n.id, k: n.k, c: n.c, s: numero(n.s, 0, 2), x: numero(n.x, 0, N.ANCHO), y: numero(n.y, 0, N.ALTO), g: numero(n.g, -N.GIRO, N.GIRO), z: numero(n.z, 0, 1e9) };
  if (r.s === null || r.x === null || r.y === null || r.g === null || r.z === null) return null;
  if (n.k === 'texto') { r.t = texto(n.t, TEXTO, true); return r.t.trim() ? r : null; }
  if (n.k === 'imagen') { r.t = texto(n.t, PIE).trim(); r.img = n.img; return rutaImagen(n.img) && fs.existsSync(rutaImagen(n.img)) ? r : null; }
  if (n.k === 'dibujo') {
    r.trazos = (Array.isArray(n.trazos) ? n.trazos : []).filter(function (t) { return typeof t === 'string' && t.length <= N.TRAZOS && TRAZO.test(t); });
    return r.trazos.length && r.trazos.join('').length <= N.TRAZOS ? r : null;
  }
  r.items = (Array.isArray(n.items) ? n.items : []).filter(function (m) {
    if (!m || typeof m.id !== 'string' || !ID.test(m.id) || vistos[m.id] || !texto(m.t, TAREA).trim()) return false;
    vistos[m.id] = 1; return true;
  }).slice(0, TAREAS).map(function (m) { return { id: m.id, t: texto(m.t, TAREA), ok: m.ok === true }; });
  return r.items.length ? r : null;
}
function buscar(l, id) { return l.filter(function (x) { return x.id === id; })[0]; }

// Agrega o cambia una nota. Las tareas que ya estaban conservan su tilde: solo la cambia tildar(), así lo que se toca en
// un dispositivo no se pierde mientras se escribe en la PC.
function poner(n) {
  var r = limpia(n), antes;
  if (!r) return 'bad_note';
  antes = buscar(notas, r.id);
  if (!antes) return notas.length >= N.MAX ? 'full' : guardar(notas.concat([r]));
  if (antes.items && r.items) r.items.forEach(function (m) { var a = buscar(antes.items, m.id); if (a) m.ok = a.ok; });
  if (JSON.stringify(r) === JSON.stringify(antes)) return null;
  return guardar(notas.map(function (x) { return x === antes ? r : x; }));
}
// La que llega de la nota rápida: { id, t, c }. Si todos los renglones empiezan con «-» es una lista; si no entra como lista, queda
// como texto para no perder nada. Con el id de una que ya está (la app no se enteró de que se había guardado) le cambia lo escrito.
function rapida(b) {
  var t = b && typeof b.t === 'string' ? b.t.replace(/\r/g, '').trim() : '', antes = buscar(notas, b && b.id), l, n, p;
  l = t.split('\n').map(function (x) { return x.trim(); }).filter(function (x) { return x && x !== '-'; });
  if (t.length > TEXTO || !l.length) return 'bad_note';
  n = { id: b.id, c: b.c, k: 'texto', t: t, s: t.length > 40 ? 1 : 0, g: [5, -3, 4, -5][notas.length % 4], z: notas.reduce(function (a, x) { return Math.max(a, x.z); }, 0) + 1 };
  if (l.length <= TAREAS && l.every(function (x) { return x[0] === '-' && x.length <= TAREA; })) { n.k = 'lista'; n.s = 1; n.items = l.map(function (x, i) { return { id: 'r' + i, t: x.slice(1).trim(), ok: false }; }); }
  p = N.hueco(notas.filter(function (x) { return x !== antes; }), n.k, n.s);
  n.x = p.x; n.y = p.y;
  return poner(n);
}
function borrar(id) { return buscar(notas, id) ? guardar(notas.filter(function (x) { return x.id !== id; })) : null; }
function tildar(id, tarea, ok) {
  var copia = JSON.parse(JSON.stringify(notas)), n = buscar(copia, id), m = n && n.items && buscar(n.items, tarea);
  if (!m || typeof ok !== 'boolean') return 'not_found';
  if (m.ok === ok) return null;
  m.ok = ok;
  return guardar(copia);
}
// La marca viaja en cada respuesta (http.js, X-Notas): así los dispositivos se enteran de un cambio sin preguntar.
module.exports = { init: init, todo: function () { return { v: v, notas: notas }; }, marca: function () { return v; }, poner: poner, rapida: rapida, borrar: borrar, tildar: tildar, subir: subir, imagen: imagen };
