'use strict';
// WebSocket mínimo, del lado del servidor y sin dependencias: mensajes de texto cortos (hasta 1 KB), sin partir y sin extensiones.
// Lo usa el control remoto, que manda decenas de movimientos por segundo: con un pedido HTTP por cada uno llegarían a los saltos.
// aceptar(req, socket, cabeza) → { alRecibir, alCerrar, mandar(texto), cerrar(código) } o null si el pedido no es válido.
var crypto = require('crypto');
var GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11', MAX = 1024, CALLADO = 5000;

function trama(op, datos) {
  var n = datos.length, c = n < 126 ? Buffer.from([0x80 | op, n]) : Buffer.from([0x80 | op, 126, n >> 8, n & 255]);
  return Buffer.concat([c, datos]);
}

function aceptar(req, s, cabeza) {
  var k = req.headers['sec-websocket-key'], b = Buffer.alloc(0), cerrado = false;
  var w = { alRecibir: function () {}, alCerrar: function () {}, mandar: function (t) { if (!cerrado) s.write(trama(1, Buffer.from(t))); }, cerrar: cerrar };
  if (req.method !== 'GET' || !/^websocket$/i.test(req.headers.upgrade || '') || req.headers['sec-websocket-version'] !== '13' || !/^[A-Za-z0-9+\/]{22}==$/.test(k || '')) return null;
  s.setNoDelay(true);
  // El dispositivo late cada segundo: si se calla, perdió la señal o la batería, y nadie más avisa que se cortó.
  s.setTimeout(CALLADO, function () { s.destroy(); });
  s.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + crypto.createHash('sha1').update(k + GUID).digest('base64') + '\r\n\r\n');

  function fin() { if (!cerrado) { cerrado = true; w.alCerrar(); } }
  function cerrar(codigo) {
    if (cerrado) return;
    s.end(trama(8, Buffer.from([codigo >> 8, codigo & 255])));
    setTimeout(function () { s.destroy(); }, 1000).unref();   // si el otro lado no cierra
    fin();
  }
  function leer(d) {
    var op, n, i, j, datos;
    b = b.length ? Buffer.concat([b, d]) : d;
    while (!cerrado && b.length >= 2) {
      op = b[0]; n = b[1] & 127; i = 2;
      if (!(op & 0x80) || op & 0x70 || !(b[1] & 0x80) || n === 127) return cerrar(1002);   // partido, con extensiones, sin máscara o enorme
      if (n === 126) { if (b.length < 4) return; n = b.readUInt16BE(2); i = 4; }
      if (n > MAX) return cerrar(1009);
      if (b.length < i + 4 + n) return;
      datos = Buffer.from(b.subarray(i + 4, i + 4 + n));
      for (j = 0; j < n; j++) datos[j] ^= b[i + (j & 3)];
      b = b.subarray(i + 4 + n);
      op &= 15;
      if (op === 1) w.alRecibir(datos.toString('utf8'));
      else if (op === 9) s.write(trama(10, datos));
      else if (op === 8) return cerrar(1000);
      else if (op !== 10) return cerrar(1003);
    }
  }
  s.on('data', leer);
  s.on('error', function () { /* se cortó: sigue 'close' */ });
  s.on('end', function () { s.destroy(); });
  s.on('close', fin);
  if (cabeza && cabeza.length) setImmediate(leer, cabeza);
  return w;
}

module.exports = { aceptar: aceptar };
