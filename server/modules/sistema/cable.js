'use strict';
// Cómo se ve Dockit en cada dispositivo por cable: automático (lo decide su pantalla), tablet o celular. Se elige en /pc › Dispositivos.
// Por el cable todos los pedidos llegan igual, de 127.0.0.1. Para saber de quién es cada uno, el que tiene algo elegido entra por
// un puerto propio de la PC: su túnel va del 3000 del dispositivo a ese puerto (adb.js), y el dispositivo sigue abriendo la
// misma dirección. Los que están en automático usan el túnel de siempre, al 3000.
// El puerto propio escucha solo en 127.0.0.1 y entrega las conexiones al mismo servidor: mismos controles y mismas rutas.
// En el archivo queda { id: { formato, puerto } }; el puerto se vuelve a usar, para que el túnel siga andando si se reinicia Dockit.
var fs = require('fs'), net = require('net'), crypto = require('crypto');
var FORMATOS = { tablet: 1, celular: 1 }, MAX = 50;

// El número de serie no se muestra ni se guarda.
function id(serie) { return crypto.createHash('sha256').update(serie).digest('hex').slice(0, 12); }

// recibir(conexión): se la da al servidor de Dockit.
function crear(archivo, recibir, log) {
  var elegidos = leer(), abiertos = {}, vuelta = 0, falla = '';   // abiertos: id → { srv, puerto (0: todavía no), esperan }
  function leer() {
    var o = null, r = {};
    try { o = JSON.parse(fs.readFileSync(archivo, 'utf8')); } catch (e) { /* nada elegido */ }
    if (o && typeof o === 'object') Object.keys(o).slice(0, MAX).forEach(function (k) {
      var x = o[k];
      if (/^[0-9a-f]{12}$/.test(k) && x && Object.prototype.hasOwnProperty.call(FORMATOS, x.formato)) r[k] = { formato: x.formato, puerto: x.puerto > 1023 && x.puerto < 65536 ? Math.floor(x.puerto) : 0 };
    });
    return r;
  }
  function guardar() {
    try {
      if (!Object.keys(elegidos).length) fs.rmSync(archivo, { force: true });
      else { fs.writeFileSync(archivo + '.tmp', JSON.stringify(elegidos)); fs.renameSync(archivo + '.tmp', archivo); }
      return true;
    } catch (e) { log('Cable: no se pudo guardar', e.message); return false; }
  }
  function de(k) { return elegidos[k] ? elegidos[k].formato : 'auto'; }

  // cb(puerto), o cb(0) si no se pudo abrir: el dispositivo queda con el túnel de siempre y se vuelve a probar en la próxima revisión.
  function abrir(k, cb) {
    var a = abiertos[k], primero;
    if (a) { if (a.puerto) cb(a.puerto); else a.esperan.push(cb); return; }
    a = abiertos[k] = { srv: null, puerto: 0, esperan: [cb] };
    primero = elegidos[k] && elegidos[k].puerto || 0;
    (function escuchar(p) {
      var s = a.srv = net.createServer(function (c) { c.cable = k; c.setNoDelay(true); recibir(c); });
      function fin(n) { var l = a.esperan; a.puerto = n; a.esperan = []; if (!n && abiertos[k] === a) delete abiertos[k]; l.forEach(function (f) { f(n); }); }
      s.on('error', function (e) {
        if (p && !a.puerto) return escuchar(0);   // lo tiene otro programa
        if (e.message !== falla) log('Cable: no se pudo abrir un puerto propio:', e.message);
        falla = e.message;
        if (!a.puerto) fin(0);
      });
      s.listen(p, '127.0.0.1', function () {
        var n = s.address().port;
        falla = '';
        if (elegidos[k] && elegidos[k].puerto !== n) { elegidos[k].puerto = n; guardar(); }
        fin(n);
      });
    })(primero);
  }
  Object.keys(elegidos).forEach(function (k) { abrir(k, function () { /* listo para el túnel que ya estaba hecho */ }); });

  return {
    hay: function () { return !!Object.keys(elegidos).length; },
    formato: function (serie) { return de(id(serie)); },
    // false si no se pudo guardar: queda como estaba.
    elegir: function (serie, f) {
      var k = id(serie), antes = elegidos[k];
      if (f === de(k)) return true;
      if (f === 'auto') delete elegidos[k];
      else {
        if (!antes && Object.keys(elegidos).length >= MAX) delete elegidos[Object.keys(elegidos)[0]];
        elegidos[k] = { formato: f, puerto: antes ? antes.puerto : 0 };
      }
      if (guardar()) return true;
      if (antes) elegidos[k] = antes; else delete elegidos[k];
      return false;
    },
    // Puerto al que tiene que ir su túnel: cb(0) es el de siempre.
    puerto: function (serie, cb) { var k = id(serie); if (elegidos[k]) abrir(k, cb); else cb(0); },
    // Volvió al túnel de siempre: su puerto ya no hace falta. Las conexiones abiertas terminan solas.
    soltar: function (serie) { var k = id(serie), a = abiertos[k]; if (a && a.puerto && !elegidos[k]) { delete abiertos[k]; a.srv.close(); } },
    deConexion: function (s) { return s.cable ? de(s.cable) : ''; },
    // Un túnel cambió de puerto: las conexiones de antes siguen por el viejo hasta que se cierran (server/index.js las va cerrando).
    cambio: function () { vuelta++; },
    vuelta: function () { return vuelta; }
  };
}
module.exports = { crear: crear, id: id, vale: function (f) { return f === 'auto' || Object.prototype.hasOwnProperty.call(FORMATOS, f); } };
