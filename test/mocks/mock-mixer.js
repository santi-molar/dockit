'use strict';
// Simulador del ayudante de Windows (solo para `npm test`): mismo protocolo que audio/mixer.ps1.
var readline = require('readline');
var S = [
  { key: 'spotify', name: 'Spotify', volume: 80, muted: false, active: true, count: 1, note: null },
  { key: 'discord', name: 'Discord', volume: 55, muted: false, active: true, count: 1, note: null },
  { key: 'chrome', name: 'Google Chrome', volume: 30, muted: true, active: false, count: 2, note: null },
  { key: 'pid:99', name: 'Proceso 99', volume: 100, muted: false, active: true, count: 1, note: 'No se pudo leer el nombre del proceso' }
];
var master = { volume: 40, muted: false };
var DEV = [
  { id: '{0.0.0.00000000}.{aaaa-1}', name: 'Altavoces (Realtek)', default: true },
  { id: '{0.0.0.00000000}.{bbbb-2}', name: 'Auriculares USB', default: false },
  { id: '{0.0.0.00000000}.{cccc-3}', name: 'Monitor HDMI', default: false, refuses: true }
];
process.stdout.write('{"ready":true}\n');
readline.createInterface({ input: process.stdin }).on('line', function (l) {
  var q = JSON.parse(l), r = { id: q.id, ok: true };
  if (q.key === 'boom') process.exit(1);   // simula un fallo del ayudante
  if (q.key === 'hang') return;            // simula un ayudante colgado
  if (q.op === 'devices') { r.default = DEV.filter(function (d) { return d.default; })[0].id; r.devices = DEV.map(function (d) { return { id: d.id, name: d.name, default: d.default }; }); }
  else if (q.op === 'setdefault') {
    var dv = DEV.filter(function (d) { return d.id === q.key; })[0];
    if (!dv) r = { id: q.id, ok: false, code: 'not_found', error: 'El dispositivo ya no está disponible' };
    else if (dv.refuses) r = { id: q.id, ok: false, code: 'windows_error', error: 'Windows no confirmó el cambio de dispositivo' };
    else { DEV.forEach(function (d) { d.default = d === dv; }); r.default = dv.id; }
  }
  else if (q.op === 'list') { r.master = master; r.sessions = S; r.warnings = ['1 sesión(es) de audio no se pudieron leer']; }
  else {
    var t = q.key === 'master' ? master : S.filter(function (x) { return x.key === q.key; })[0];
    if (!t) { r = { id: q.id, ok: false, code: 'not_found', error: 'La aplicación ya no tiene una sesión de audio' }; }
    else if (q.op === 'volume') t.volume = Math.round(q.volume);
    else if (q.op === 'mute') t.muted = q.mute;
  }
  process.stdout.write(JSON.stringify(r) + '\n');
});
