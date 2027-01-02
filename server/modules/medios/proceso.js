'use strict';
// El ayudante de medios corriendo aparte: se inicia al primer pedido y queda abierto mientras se use. Si se cae o se
// cuelga, se reinicia en el próximo pedido y el resto de Dockit sigue igual. Pedidos y respuestas: una línea JSON.
// DOCKIT_MEDIOS_HELPER (solo pruebas) reemplaza al .exe por un simulador en Node.
var cp = require('child_process'), readline = require('readline'), compilar = require('./compilar').compilar, plataforma = require('../../plataforma');

function crear(dirDatos) {
  var hijo = null, listo = false, pend = {}, seq = 0, cola = [], caido = 0, ocioso = 0, error = '';
  var SIMULADOR = process.env.DOCKIT_MEDIOS_HELPER || '';

  function fallar(e) { var k; for (k in pend) { clearTimeout(pend[k].t); pend[k].no(e); } pend = {}; cola.forEach(function (c) { c.no(e); }); cola = []; }
  function cerrar() { clearTimeout(ocioso); if (hijo) { hijo.aPedido = true; try { hijo.kill(); } catch (e) { /* ya terminó */ } } }

  // El programa a abrir. En Linux viene con Dockit; en Windows se compila la primera vez.
  function programa() {
    if (SIMULADOR) return Promise.resolve({ exe: process.execPath, args: [SIMULADOR] });
    return plataforma.LINUX ? plataforma.linux.ayudante('medios') : compilar(dirDatos).then(function (exe) { return { exe: exe, args: [] }; });
  }
  function iniciar(p) {
    var c = cp.spawn(p.exe, p.args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    var cola2 = '';
    hijo = c; listo = false;
    // Si no avisa que está listo en 10 s, se lo cierra: los pedidos en espera no tienen otro tiempo límite.
    var espera = setTimeout(function () { if (hijo === c && !listo) { caido = Date.now(); fallar(new Error('El ayudante de medios no respondió al iniciar')); cerrar(); } }, 10000);
    readline.createInterface({ input: c.stdout }).on('line', function (l) {
      var m, p; try { m = JSON.parse(l); } catch (e) { return; }
      if (m.ready) { clearTimeout(espera); listo = true; cola.splice(0).forEach(function (x) { mandar(x); }); return; }
      p = pend[m.id]; if (!p) return;
      clearTimeout(p.t); delete pend[m.id]; p.ok(m);
    });
    c.stderr.on('data', function (d) { cola2 = (cola2 + d).slice(-300); });
    c.stdin.on('error', function () { /* terminó: se informa en 'exit' */ });
    c.on('error', function (e) { if (hijo === c) { hijo = null; caido = Date.now(); fallar(new Error('No se pudo iniciar el ayudante de medios: ' + e.message)); } });
    c.on('exit', function () {
      clearTimeout(espera);
      if (hijo !== c) return;
      hijo = null; listo = false; caido = c.aPedido ? 0 : Date.now();
      fallar(new Error(cola2.replace(/\s+/g, ' ').trim() || 'El ayudante de medios se cerró'));
    });
  }
  function mandar(x) {
    var id = ++seq;
    pend[id] = { ok: x.ok, no: x.no, t: setTimeout(function () { delete pend[id]; x.no(new Error('timeout')); if (hijo) cerrar(); }, 8000) };
    try { hijo.stdin.write(JSON.stringify(Object.assign({ id: id }, x.args)) + '\n'); } catch (e) { clearTimeout(pend[id].t); delete pend[id]; x.no(e); }
  }

  // pedir(op, args) → promesa con la respuesta del ayudante. Rechaza si no está o no responde en 8 s.
  function pedir(op, args) {
    return new Promise(function (ok, no) {
      var x = { ok: ok, no: no, args: Object.assign({ op: op }, args || {}) };
      if (!plataforma.WIN && !plataforma.LINUX && !SIMULADOR) return no(new Error('Solo en Windows y Linux'));
      clearTimeout(ocioso);
      ocioso = setTimeout(cerrar, 5 * 60 * 1000);   // sin pedidos por 5 min (nadie mirando), se cierra
      if (ocioso.unref) ocioso.unref();
      if (hijo && listo) return mandar(x);
      cola.push(x);
      if (hijo) return;
      if (Date.now() - caido < 3000) { cola.splice(cola.indexOf(x), 1); return no(new Error(error || 'El ayudante de medios se está reiniciando')); }
      programa().then(function (p) { error = ''; if (!hijo) iniciar(p); }, function (e) {
        error = e.message; caido = Date.now(); fallar(e);
      });
    });
  }
  process.on('exit', cerrar);
  return { pedir: pedir, cerrar: cerrar };
}

module.exports = { crear: crear };
