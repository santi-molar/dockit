'use strict';
// Simulador del ayudante de medios (solo para las pruebas): mismo protocolo que server/modules/medios/ayudante.cs.
// El estado sale de DOCKIT_MOCK_MEDIOS (un JSON que escribe la prueba); sin ese archivo, no suena nada y no hay
// notificaciones. Así las pruebas nunca leen lo que suena ni las notificaciones reales de la PC.
var fs = require('fs'), readline = require('readline');
var ARCHIVO = process.env.DOCKIT_MOCK_MEDIOS || '';
var PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

// El ícono de una app: un damero violeta y verde, que no se separa de ningún fondo.
var ICONO = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAfklEQVR42u3aMQ0AIAwEQOQgAFWoQgkLwkBEBwK94edPb/y01Dl2JL2tUG73FwAAAAAAAAAAAAAAAAAAACAhwOsHRPsBAAAAAAAAAAAAAAAAAACAjAAWIQAAAAAAAAAAAAAAAAAAAMB/gEUIAAAAAAAAAAAAAAAAAAAA+B7gACPkKkqLSDOVAAAAAElFTkSuQmCC';

function leer() { try { return JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')); } catch (e) { return {}; } }
function guardar(s) { if (ARCHIVO) fs.writeFileSync(ARCHIVO, JSON.stringify(s)); }

process.stdout.write('{"ready":true}\n');
readline.createInterface({ input: process.stdin }).on('line', function (l) {
  var q = JSON.parse(l), s = leer(), m = s.medio, r = { id: q.id, ok: true };
  s.pedidos = (s.pedidos || 0) + 1;
  if (q.op === 'estado') {
    if (!m) r.hay = false;
    else Object.assign(r, { hay: true, app: m.app, titulo: m.titulo, artista: m.artista, album: m.album || '', sonando: !!m.sonando, pos: m.pos || 0, dur: m.dur || 0, puede: m.puede || { pp: true, sig: true, ant: true, pos: true }, tapa: !!m.tapa });
  } else if (q.op === 'tapa') {
    if (m && m.tapa) { r.tipo = 'image/png'; r.b64 = PNG; } else r = { id: q.id, ok: false, error: 'sin tapa' };
  } else if (q.op === 'accion') {
    if (!m) r = { id: q.id, ok: false, error: 'sin sesión' };
    else {
      s.ultimaAccion = q.a + (q.a === 'seek' ? ':' + q.pos : '');
      if (q.a === 'toggle') m.sonando = !m.sonando;
      r.hecho = true;
    }
  } else if (q.op === 'notif') {
    r.acceso = s.acceso || 'Allowed';
    r.lista = r.acceso === 'Allowed' ? s.notif || [] : [];
  } else if (q.op === 'logo') {
    if ((s.notif || []).some(function (n) { return String(n.aumid).replace(/\\/g, '/').replace(/"/g, '') === q.app; })) { r.tipo = 'image/png'; r.b64 = ICONO; } else r = { id: q.id, ok: false, error: 'sin logo' };
  } else r = { id: q.id, ok: false, error: 'op desconocida' };
  guardar(s);
  process.stdout.write(JSON.stringify(r) + '\n');
});
