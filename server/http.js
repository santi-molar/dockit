'use strict';
// Utilidades HTTP comunes a todos los módulos (sin dependencias).
var idioma = require('./idioma'), config = require('./config'), notas = require('./modules/notas/almacen'), claude = require('./modules/claude/ganchos');

// X-Idioma, X-Interfaz, X-Notas y X-Claude: así todos los dispositivos se enteran si cambió el idioma, la personalización o una nota, o si Claude pide algo, en cualquier
// pantalla (web/nucleo/api.js).
function json(res, s, o) { res.writeHead(s, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Idioma': idioma.actual(), 'X-Interfaz': config.marcaInterfaz(), 'X-Notas': notas.marca(), 'X-Claude': claude.marca() }); res.end(JSON.stringify(o)); }

function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

// Página mínima para las respuestas que ve el navegador de la PC (inicio de sesión de Spotify).
function pagina(res, s, titulo, msj) {
  res.writeHead(s, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end('<!DOCTYPE html><html lang="' + idioma.actual() + '"><meta charset="utf-8"><title>Dockit</title><body style="background:#0f0f11;color:#f4f3f7;font-family:Inter,Arial,sans-serif;text-align:center;padding-top:15vh"><h1 style="font-weight:400">' + esc(titulo) + '</h1><p style="color:#a9a7b4">' + esc(msj) + '</p>');
}

// Cuerpo como texto (null si vino vacío). Rechaza con 'too_big' si supera el tope.
function leerCuerpo(req, max) {
  return leerCrudo(req, max).then(function (b) { return b.length ? b.toString('utf8') : null; });
}
// Cuerpo binario crudo.
function leerCrudo(req, max) {
  return new Promise(function (ok, no) {
    var a = [], n = 0, over = false;
    req.on('data', function (c) { if (over) return; n += c.length; if (n > max) { over = true; no(new Error('too_big')); } else a.push(c); });
    req.on('end', function () { if (!over) ok(Buffer.concat(a)); });
    req.on('error', no);
  });
}
// JSON del cuerpo; null si no es JSON válido o es demasiado grande.
function leerJson(req, max) {
  return leerCuerpo(req, max).then(function (b) { try { return JSON.parse(b || '{}'); } catch (e) { return null; } }, function () { return null; });
}

// Responde leer() en cuanto listo(datos) da verdadero o Claude pide algo, o lo último leído al vencer el plazo. Sin retener, responde ya.
// El plazo queda por debajo de los 15 s que espera la página (web/nucleo/api.js).
var PLAZO_MS = 12000, CADA_MS = 400;
function esperar(req, res, retener, leer, listo, cada) {
  var fin = Date.now() + PLAZO_MS, t = 0, cortado = false, antes = claude.marca();
  res.on('close', function () { cortado = true; clearTimeout(t); });   // la tablet se fue: no se sigue leyendo
  (function mirar() {
    var d;
    if (cortado) return;
    try { d = leer(); } catch (e) { return json(res, 500, { error: 'interno', detail: e.message }); }
    if (!retener || listo(d) || claude.marca() !== antes || Date.now() >= fin) return json(res, 200, d);
    t = setTimeout(mirar, cada || CADA_MS);
  })();
}
module.exports = { esperar: esperar, json: json, esc: esc, pagina: pagina, leerCuerpo: leerCuerpo, leerCrudo: leerCrudo, leerJson: leerJson };
