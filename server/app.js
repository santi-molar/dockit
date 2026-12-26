'use strict';
// Canal con la app de la PC (app/Dockit.cs), que arranca el servidor con DOCKIT_APP=1. Por la salida estándar van
// líneas "@dockit {json}": { idioma }, al arrancar y cuando cambia; { url } cuando ya escucha; { error, puerto } si no
// pudo; { atajo }, la combinación de la nota rápida (modules/notas/atajo.js); { control }, qué está manejando la PC, o null (modules/control); { nueva } con una versión nueva; { instalar }, la versión ya bajada que tiene que instalar, y { sensores } (modules/instalacion); { pantalla: 'lista' }, cuando
// terminó de apagar las pantallas (modules/sistema). Por la entrada llega una línea JSON
// por cada respuesta de la app (alRecibir); cuando se cierra (la app salió, o se cayó), el servidor termina solo.
var idioma = require('./idioma'), config = require('./config');
var ACTIVA = process.env.DOCKIT_APP === '1', oyentes = [];

function decir(o) { if (ACTIVA) process.stdout.write('@dockit ' + JSON.stringify(o) + '\n'); }
function iniciar() {
  if (!ACTIVA) return;
  var antes = idioma.actual();
  decir({ idioma: antes });
  config.alCambiar(function () { var v = idioma.actual(); if (v !== antes) { antes = v; decir({ idioma: v }); } });
  process.stdout.on('error', function () { process.exit(0); });
  process.stdin.on('error', function () { process.exit(0); });
  process.stdin.on('end', function () { process.exit(0); });   // 'exit' cierra los módulos (index.js)
  var resto = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', function (d) {
    var l = (resto + d).split('\n');
    resto = l.pop();
    l.forEach(function (x) { var m; try { m = JSON.parse(x.replace(/^\uFEFF/, '')); } catch (e) { return; } if (m && typeof m === 'object') oyentes.forEach(function (fn) { fn(m); }); });
  });
}
module.exports = { ACTIVA: ACTIVA, iniciar: iniciar, decir: decir, alRecibir: function (fn) { oyentes.push(fn); } };
