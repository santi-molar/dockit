'use strict';
// Pruebas de web/nucleo/reproductor.js: qué se muestra cuando suenan Spotify y otra app (sin DOM, con un reloj de mentira).
var vm = require('vm'), fs = require('fs'), path = require('path');
var CODIGO = fs.readFileSync(path.join(__dirname, '..', 'web', 'nucleo', 'reproductor.js'), 'utf8');
var pass = 0, fail = 0;
function t(n, c) { if (c) { pass++; console.log('  OK   ' + n); } else { fail++; console.log('  FALLA ' + n); } }

// medios: lo que contesta el ayudante de Windows; sp: lo que contesta /me/player; pedidos: los comandos que salieron.
function crear(conectado, medios, sp) {
  var ahora = 1000000, cola = [], n = 0, x = { medios: medios, sp: sp, pedidos: [] };
  function Fecha() { return new Date(ahora); }
  Fecha.now = function () { return ahora; };
  function luego(fn, ms) { cola.push({ id: ++n, t: ahora + (ms || 0), fn: fn }); return n; }
  function sacar(id) { cola = cola.filter(function (c) { return c.id !== id; }); }
  function repetir(fn, ms) { return luego(function otra() { fn(); luego(otra, ms); }, ms); }
  var SK = x.SK = { estado: { bloqueoHasta: 0 }, t: function (s) { return s; }, emit: function () {}, on: function () {}, toast: function () {}, msg: String,
    lx: function (m, u, c, cb) {
      if (m !== 'GET') x.pedidos.push('pc:' + c.a);
      luego(function () { cb(200, u === '/api/medios' ? x.medios : u === '/api/auth/status' ? { connected: conectado, configured: true } : { hecho: true }); }, 5);
    },
    req: function (m, u, c, cb) {
      if (m !== 'GET') x.pedidos.push('spotify:' + u);
      luego(function () { if (/devices/.test(u)) cb(200, { devices: [] }); else if (m !== 'GET') cb(204, null); else cb(x.sp ? 200 : 204, x.sp && JSON.parse(JSON.stringify(x.sp))); }, 5);
    } };
  vm.runInNewContext(CODIGO, { window: { SK: SK }, document: { hidden: false, addEventListener: function () {} }, localStorage: { getItem: function () { return null; }, setItem: function () {} },
    Date: Fecha, Math: Math, JSON: JSON, setTimeout: luego, clearTimeout: sacar, setInterval: repetir, clearInterval: sacar });
  x.pasar = function (s) {
    var fin = ahora + s * 1000, c;
    for (;;) {
      c = cola.filter(function (y) { return y.t <= fin; }).sort(function (a, b) { return a.t - b.t || a.id - b.id; })[0];
      if (!c) break;
      sacar(c.id); ahora = c.t; c.fn();
    }
    ahora = fin;
  };
  x.que = function () { return SK.rep.fuente + ':' + (SK.rep.d && SK.rep.d.item ? SK.rep.d.item.name : ''); };
  SK.rep.verSesion();
  x.pasar(8);
  return x;
}
function med(app, titulo, sonando) { return { supported: true, hay: true, app: app, spotify: app === 'Spotify', titulo: titulo, sonando: sonando, dur: 200000, pos: 1000, puede: { sig: true, ant: true } }; }
function tema(sonando) { return { item: { id: 'x', name: 'Canción', type: 'track', duration_ms: 200000, artists: [] }, is_playing: sonando, progress_ms: 1000, device: { id: 'd', type: 'Computer' } }; }
var NADA = { supported: true, hay: false }, VIDEO = med('Chrome', 'Video', true);

console.log('Spotify en el navegador o en otro equipo');
var x = crear(true, NADA, tema(true));
t('suena Spotify: se ve la canción', x.que() === 'spotify:Canción');
x.medios = VIDEO; x.pasar(20);
t('se abre un video: sigue la canción', x.que() === 'spotify:Canción' && x.SK.rep.d.is_playing);
x.SK.rep.siguiente(); x.SK.rep.alternar();
t('Siguiente y Pausar van a Spotify', x.pedidos.join() === 'spotify:/me/player/next,spotify:/me/player/pause');
x.sp = tema(false); x.pasar(5);
t('pausada desde el dispositivo: pasa al video', x.que() === 'smtc:Video');
x = crear(true, NADA, tema(true)); x.medios = VIDEO; x.pasar(5); x.sp = tema(false); x.pasar(6);
t('pausada en Spotify: pasa al video', x.que() === 'smtc:Video');
x = crear(true, NADA, tema(true)); x.medios = VIDEO; x.pasar(5); x.sp = null; x.pasar(6);
t('Spotify se cierra: pasa al video', x.que() === 'smtc:Video');

console.log('Spotify en la PC');
x = crear(true, med('Spotify', 'Canción', true), tema(true)); x.pasar(10);
t('el ayudante da Spotify: se ve la canción', x.que() === 'spotify:Canción');
x.sp = tema(false); x.medios = VIDEO; x.pasar(6);
t('se pausa con el video sonando: pasa al video', x.que() === 'smtc:Video');
x.sp = tema(true); x.medios = med('Spotify', 'Canción', true); x.pasar(4);
t('se reanuda: vuelve la canción', x.que() === 'spotify:Canción' && x.SK.rep.d.is_playing);

console.log('Solo un video');
t('con cuenta', crear(true, VIDEO, null).que() === 'smtc:Video');
t('con cuenta y Spotify en pausa', crear(true, VIDEO, tema(false)).que() === 'smtc:Video');
x = crear(false, VIDEO, null);
t('sin cuenta', x.que() === 'smtc:Video');
x.SK.rep.alternar(); t('y los botones van a la PC', x.pedidos.join() === 'pc:toggle');
t('sin cuenta, Spotify sonando: modo básico', crear(false, med('Spotify', 'Canción', true), null).que() === 'smtc:Canción');

console.log('\n' + pass + ' correctas, ' + fail + ' con fallas');
process.exit(fail ? 1 : 0);
