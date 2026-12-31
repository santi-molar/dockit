'use strict';
// Novedades de cada versión: qué trae esta (web/novedades.json, con los textos en los dos idiomas) y cuál fue la última que
// se vio, una para toda la PC (el archivo novedades-vistas, en los datos). /pc abre sola la ventana si queda algo sin ver.
var fs = require('fs'), path = require('path');
var masNueva = require('./actualizaciones').masNueva, X_Y_Z = /^\d+\.\d+\.\d+$/;
// Alguno de estos ya está si Dockit se usó antes en esta PC. config.json no alcanza: se crea al cambiar algo.
var PREVIOS = ['config.json', 'settings.json', 'tokens.json', 'discord.json', 'wifi.json', 'notas.json', 'apps', 'bin', 'aviso-bandeja', 'aviso-version'];

// Las versiones con novedades que faltan ver, la más nueva primero. Sin el dato (usaba una anterior a la 0.8.0), solo la última.
function pendientes(versiones, vista, actual) {
  var l = versiones.filter(function (v) { return !masNueva(v, actual); });
  return vista ? l.filter(function (v) { return masNueva(v, vista); }) : l.slice(0, 1);
}

// Va antes que los demás módulos (index.js): después ya hay archivos y una instalación nueva parecería usada.
function crear(datos, web, actual, log) {
  var archivo = path.join(datos, 'novedades-vistas'), versiones = [], vista = '';
  function anotar() {
    if (vista && !masNueva(actual, vista)) return;   // volvió a una anterior: no se olvida lo que vio
    vista = actual;
    try { fs.mkdirSync(datos, { recursive: true }); fs.writeFileSync(archivo, actual); } catch (e) { log('Novedades: no se pudo guardar que se vieron (' + e.message + ')'); }
  }
  try { versiones = JSON.parse(fs.readFileSync(path.join(web, 'novedades.json'), 'utf8')).versiones.map(function (x) { return x.v; }); } catch (e) { log('Novedades: ' + e.message); }
  try { vista = fs.readFileSync(archivo, 'utf8').trim(); } catch (e) { /* todavía no está */ }
  if (!X_Y_Z.test(vista)) { vista = ''; if (!PREVIOS.some(function (f) { return fs.existsSync(path.join(datos, f)); })) anotar(); }
  return { pendientes: function () { return pendientes(versiones, vista, actual); }, anotar: anotar };
}

// Lo que se publicó en GitHub, para mostrarlo antes de actualizar: los renglones «- » del principio, en español, y los que
// siguen a «---», en inglés. Es texto de afuera: con tope, y /pc lo muestra como texto. null si no se entiende.
function notas(cuerpo) {
  var m = String(cuerpo || '').slice(0, 20000).replace(/\r/g, '').split(/\n---+[ \t]*\n/), es = lista(m[0]), en = lista(m[1]);
  return es.length || en.length ? { es: es, en: en } : null;
}
function lista(s) {
  var r = [], l = String(s || '').trim().split('\n'), i;
  for (i = 0; i < l.length && r.length < 20 && /^- \S/.test(l[i]); i++) r.push(l[i].slice(2).trim().slice(0, 400));
  return r;
}

module.exports = { crear: crear, pendientes: pendientes, notas: notas };
