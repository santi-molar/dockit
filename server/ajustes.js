'use strict';
// Ajustes guardados en la PC (junto a los tokens, fuera del repositorio). Esquema fijo y validado.
// settings.json se relee del disco si cambió antes de leerlo o modificarlo (por si se editó a mano).
var fs = require('fs'), path = require('path');
var file = null, firma = '', cur = vacio();
var KEY = /^[^\u0000-\u001f"\\]{1,80}$/, GUID = /^[0-9a-fA-F-]{36}$/;

function vacio() { return { favorites: [], powerPrev: null }; }
function firmaDisco() { try { var st = fs.statSync(file); return st.mtimeMs + ':' + st.size; } catch (e) { return 'none'; } }
function leer() {
  if (!file) return cur;
  var f = firmaDisco();
  if (f === firma) return cur;
  if (f === 'none') { firma = f; cur = vacio(); return cur; }
  try { cur = clean(JSON.parse(fs.readFileSync(file, 'utf8'))); firma = f; } catch (e) { /* a medio escribir: se reintenta */ }
  return cur;
}
function init(dir) { file = path.join(dir, 'settings.json'); firma = ''; cur = vacio(); leer(); }
function clean(o) {
  var f = [], i, p = o && typeof o.powerPrev === 'string' && GUID.test(o.powerPrev) ? o.powerPrev : null;
  if (o && Array.isArray(o.favorites)) for (i = 0; i < o.favorites.length && f.length < 24; i++)
    if (typeof o.favorites[i] === 'string' && KEY.test(o.favorites[i]) && f.indexOf(o.favorites[i]) < 0) f.push(o.favorites[i]);
  return { favorites: f, powerPrev: p };
}
function save() {
  var tmp = file + '.' + process.pid + '.tmp';
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(tmp, JSON.stringify(cur), { mode: 0o600 }); fs.renameSync(tmp, file); firma = firmaDisco(); return true; }
  catch (e) { return false; }
}
function get() { return leer(); }
// Devuelve null si el parche es inválido; si no, guarda y devuelve los ajustes nuevos.
function set(patch) {
  if (!patch || !Array.isArray(patch.favorites) || patch.favorites.length > 24) return null;
  for (var i = 0; i < patch.favorites.length; i++) if (typeof patch.favorites[i] !== 'string' || !KEY.test(patch.favorites[i])) return null;
  leer();
  cur = clean({ favorites: patch.favorites, powerPrev: cur.powerPrev });
  return save() ? cur : undefined;
}
// Plan de energía anterior al Modo juego, que se sacó en la 0.6.0: solo para volver a él (modules/sistema).
function setPower(guid) {
  leer();
  cur.powerPrev = typeof guid === 'string' && GUID.test(guid) ? guid : null;
  return save() ? cur.powerPrev : undefined;
}
module.exports = { init: init, get: get, set: set, setPower: setPower };
