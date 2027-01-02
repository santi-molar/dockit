'use strict';
// Control remoto: el dispositivo como mouse y teclado de la PC. Los movimientos llegan por un WebSocket (/api/control, server/ws.js) y los
// hace ayudante.cs, que se abre al empezar y se cierra a los 30 s de no usarse.
// Un dispositivo a la vez: el último que lo abre. Por cable, siempre; por WiFi, con el permiso 'control' (modules/wifi).
// Mensajes: m,dx,dy · b,i|d,1|0 · r,n · k,ctrl,c (teclas juntas, con los nombres de server/teclas.js) · e,texto · x (soltar todo) · p,marca, que vuelve igual: mide la demora y mantiene viva la conexión
// (la app de Android corta la que pide y no recibe nada). La PC manda l cuando ya puede recibir órdenes.
// Mientras se usa, la app de la PC lo muestra con un botón «Cortar» (app/Control.cs). El dispositivo dice qué es en ?equipo=.
// DOCKIT_CONTROL_HELPER (solo pruebas) reemplaza al .exe por un simulador en Node: las pruebas nunca mueven el mouse.
var path = require('path'), cp = require('child_process'), H = require('../../http'), TX = require('../../idioma'), cs = require('../../compilar-cs'), app = require('../../app'), teclas = require('../../teclas');
var OCIOSO = 30000, OTRO = 4001, CORTADO = 4002, SIN_PERMISO = 4003, FALLA = 4005;

exports.crear = function (ctx) {
  var SIMULADOR = process.env.DOCKIT_CONTROL_HELPER || '', hijo = null, abriendo = false, actual = null, t = 0;   // actual: { ws, id }

  function abrir() {
    clearTimeout(t);
    if (hijo) return actual.ws.mandar('l');
    if (abriendo) return;
    abriendo = true;
    (SIMULADOR ? Promise.resolve('') : process.platform !== 'win32' ? Promise.reject(new Error('Solo en Windows')) :
      cs.compilar('control', path.join(__dirname, 'ayudante.cs'), function () { return []; }, ctx.cfg.DATOS)).then(function (exe) {
      var c = SIMULADOR ? cp.spawn(process.execPath, [SIMULADOR], { stdio: ['pipe', 'pipe', 'ignore'] }) : cp.spawn(exe, [], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
      abriendo = false;
      hijo = c;
      c.stdout.resume();
      c.stdin.on('error', function () { /* terminó: sigue 'exit' */ });
      c.on('error', function (e) { caer(c, e.message); });
      c.on('exit', function () { caer(c, 'se cerró'); });
      if (actual) actual.ws.mandar('l'); else descansar();   // se fue mientras se compilaba
    }).catch(function (e) { abriendo = false; ctx.log('Control remoto:', e.message); if (actual) actual.ws.cerrar(FALLA); });
  }
  function caer(c, motivo) {
    if (hijo !== c) return;   // lo cerramos nosotros
    hijo = null;
    ctx.log('Control remoto: el ayudante', motivo);
    if (actual) actual.ws.cerrar(FALLA);
  }
  function cerrar() { var c = hijo; clearTimeout(t); hijo = null; if (c) c.stdin.end(); }   // al quedarse sin entrada, suelta los botones y termina
  function descansar() { clearTimeout(t); t = setTimeout(cerrar, OCIOSO); t.unref(); }
  function decir(l) { if (hijo) hijo.stdin.write(l + '\n'); }

  function recibir(ws, m) {
    var p = m.split(','), a = +p[1], b = +p[2];
    if (!actual || actual.ws !== ws) return;
    if (p[0] === 'p') ws.mandar(m.slice(0, 40));
    else if (p[0] === 'm' && entero(a) && entero(b)) decir('m ' + a + ' ' + b);
    else if (p[0] === 'r' && entero(a)) decir('r ' + a);
    else if (p[0] === 'b' && /^[id]$/.test(p[1]) && /^[01]$/.test(p[2])) decir('b ' + p[1] + ' ' + p[2]);
    else if (p[0] === 'k') { a = teclas.atajo(p.slice(1)); if (Array.isArray(a)) decir('t ' + teclas.codigos(a).join(' ')); }
    else if (p[0] === 'e') escribir(m.slice(2));
    else if (p[0] === 'x') decir('x');
  }
  // Enter y Tab van como teclas; lo demás, letra por letra.
  function escribir(txt) {
    txt.split(/([\n\t])/).forEach(function (x) {
      var h = '', i;
      if (x === '\n' || x === '\t') return decir('t ' + (x === '\n' ? 13 : 9));
      x = x.replace(/[\u0000-\u001f\u007f]/g, '');
      for (i = 0; i < x.length; i++) h += ('000' + x.charCodeAt(i).toString(16)).slice(-4);
      if (h) decir('u ' + h);
    });
  }
  function entero(n) { return n % 1 === 0 && Math.abs(n) <= 5000; }
  function canal(ws, req) {
    var w = req.socket.dockit;
    if (actual) actual.ws.cerrar(OTRO);
    actual = { ws: ws, id: w ? w.d.id : null };
    app.decir({ control: /[?&]equipo=celular\b/.test(req.url) ? 'celular' : 'tablet' });
    ctx.log('Control remoto: se abrió desde', w ? w.d.nombre : 'un dispositivo por cable');
    ws.alRecibir = function (m) { recibir(ws, m); };
    ws.alCerrar = function () {
      if (!actual || actual.ws !== ws) return;
      actual = null;
      app.decir({ control: null });
      decir('x');
      descansar();
    };
    abrir();
  }
  app.alRecibir(function (m) { if (m.control === 'cortar' && actual) actual.ws.cerrar(CORTADO); });
  // Le sacaron el permiso o lo desvincularon mientras lo usaba.
  ctx.control = { activo: function () { return !!actual; }, soltar: function (id) { if (actual && actual.id === id) actual.ws.cerrar(SIN_PERMISO); } };

  return {
    canales: { '/api/control': canal },
    // Si el canal no abre, el navegador no dice por qué: con esta ruta el dispositivo recibe el motivo.
    rutas: { 'GET /api/control': function (req, res) {
      if (process.platform !== 'win32' && !SIMULADOR) return H.json(res, 501, { error: 'no_windows', reason: TX.t('Solo funciona en Windows') });
      H.json(res, 200, { ok: true });
    } },
    cerrar: function () { if (hijo) { try { hijo.stdin.end(); } catch (e) { /* ya terminó */ } } }
  };
};
