'use strict';
// Canal con la app de la PC (app/Dockit.cs), que arranca el servidor con DOCKIT_APP=1. Por la salida estándar van
// líneas "@dockit {json}": { idioma }, al arrancar y cuando cambia; { url } cuando ya escucha; { error, puerto } si no
// pudo; { nueva } con una versión nueva; { instalar }, la versión ya bajada que tiene que instalar, y { sensores } (modules/instalacion). Por la entrada no llega nada: cuando se cierra (la app salió, o se cayó), el servidor termina solo.
var idioma = require('./idioma'), config = require('./config');
var ACTIVA = process.env.DOCKIT_APP === '1';

function decir(o) { if (ACTIVA) process.stdout.write('@dockit ' + JSON.stringify(o) + '\n'); }
function iniciar() {
  if (!ACTIVA) return;
  var antes = idioma.actual();
  decir({ idioma: antes });
  config.alCambiar(function () { var v = idioma.actual(); if (v !== antes) { antes = v; decir({ idioma: v }); } });
  process.stdout.on('error', function () { process.exit(0); });
  process.stdin.on('error', function () { process.exit(0); });
  process.stdin.on('end', function () { process.exit(0); });   // 'exit' cierra los módulos (index.js)
  process.stdin.resume();
}
module.exports = { ACTIVA: ACTIVA, iniciar: iniciar, decir: decir };
