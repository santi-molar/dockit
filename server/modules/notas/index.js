'use strict';
// Notas (almacen.js). Por WiFi solo se leen y se tildan tareas (wifi/permisos.js).
var TX = require('../../idioma'), H = require('../../http'), A = require('./almacen'), config = require('../../config'), L = require('../../../web/nucleo/lugares');

function crear(ctx) {
  var atajo = require('./atajo').crear();
  A.init(ctx.cfg.DATOS);
  // Responde cómo quedó todo, haya salido bien o no: quien pidió el cambio se pone al día.
  function fin(res, error) {
    if (!error) return H.json(res, 200, A.todo());
    H.json(res, error === 'save_failed' ? 500 : error === 'full' ? 409 : error === 'not_found' ? 404 : 400, Object.assign({ error: error,
      reason: error === 'full' ? TX.t('No entran más notas: borrá alguna para agregar otra.') : error === 'not_found' ? TX.t('Esa tarea ya no está.') : TX.t('No se pudo guardar la nota.') }, A.todo()));
  }
  function con(fn) {
    return async function (req, res) { var b = await H.leerJson(req, 65536); fin(res, b && typeof b === 'object' ? fn(b) : 'bad_note'); };
  }
  async function subir(req, res) {
    var b = null, img;
    try { b = await H.leerCrudo(req, 1048576); } catch (e) { /* demasiado grande */ }
    img = b && A.subir(b);
    if (!img) return fin(res, 'bad_note');
    H.json(res, 200, { img: img });
  }
  function imagen(req, res, u) {
    var b = A.imagen(u.searchParams.get('h'));
    if (!b) return H.json(res, 404, { error: 'not_found' });
    // El nombre sale del contenido: nunca cambia.
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': b.length, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" });
    res.end(b);
  }
  // La nota rápida, que manda la app de la PC. tablet: si ahí se ve, porque el widget está en Inicio.
  async function rapida(req, res) {
    var b = await H.leerJson(req, 8192), error = b && typeof b === 'object' ? A.rapida(b) : 'bad_note';
    if (error) return fin(res, error);
    H.json(res, 200, { ok: true, tablet: !!L.donde(config.get().interfaz.lugares || L.original(), 'notas') });
  }
  return { alIniciar: atajo.iniciar, rutas: {
    'POST /api/notas/rapida': rapida,
    'GET /api/notas/atajo': async function (req, res) { H.json(res, 200, await atajo.estado()); },
    'POST /api/notas/atajo': async function (req, res) {
      var b = await H.leerJson(req, 256), r = await atajo.cambiar(b && b.teclas);
      H.json(res, r.error ? r.error === 'save_failed' ? 500 : r.error === 'busy' ? 409 : 400 : 200, r);
    },
    'GET /api/notas/imagen': imagen,
    'POST /api/notas/imagen': subir,
    'GET /api/notas': function (req, res) { H.json(res, 200, A.todo()); },
    'POST /api/notas': con(function (b) { return A.poner(b); }),
    'POST /api/notas/borrar': con(function (b) { return A.borrar(b.id); }),
    'POST /api/notas/tilde': con(function (b) { return A.tildar(b.nota, b.tarea, b.ok); })
  } };
}
module.exports = { crear: crear };
