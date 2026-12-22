'use strict';
// SRP-6a (RFC 5054, grupo de 2048 bits, SHA-256) para vincular un celular con el código de 6 números. El código nunca
// viaja: las dos partes prueban que lo conocen, y quien se meta en el medio solo puede adivinar uno por intento. La
// prueba incluye la huella del certificado que vio el celular, así que un servidor falso no sirve.
// El mismo cálculo está en launcher/src/app/dockit/launcher/Srp.java.
var crypto = require('crypto');
var N = BigInt('0x' + [
  'AC6BDB41324A9A9BF166DE5E1389582FAF72B6651987EE07FC3192943DB56050A37329CBB4A099ED8193E0757767A13DD52312AB4B03310D',
  'CD7F48A9DA04FD50E8083969EDB767B0CF6095179A163AB3661A05FBD5FAAAE82918A9962F0B93B855F97993EC975EEAA80D740ADBF4FF74',
  '7359D041D5C33EA71D281E446B14773BCA97B43A23FB801676BD207A436C6481F1D2B9078717461A5B9D32E688F87748544523B524B0D57D',
  '5EA77A2775D2ECFA032CFBDBF52FB3786160279004E57AE6AF874E7303CE53299CCC041C7BC308D82A5698F3A8D0C38271AE35F8E9DBFBB6',
  '94B5C803D89F7AE435DE236D525F54759B65E372FCD68EF20FA7111F9E4AFF73'].join('')), G = 2n;

function H() { var h = crypto.createHash('sha256'), i; for (i = 0; i < arguments.length; i++) h.update(arguments[i]); return h.digest(); }
function num(b) { return BigInt('0x' + (b.toString('hex') || '0')); }
function pad(n) { return Buffer.from(n.toString(16).padStart(512, '0'), 'hex'); }
function pot(b, e) { var r = 1n; b %= N; while (e > 0n) { if (e & 1n) r = r * b % N; b = b * b % N; e >>= 1n; } return r; }
var K = num(H(pad(N), pad(G)));
function secreto(sal, codigo) { return num(H(sal, H(Buffer.from('dockit:' + codigo)))); }
function pruebaCliente(A, B, huella, k) { return H(Buffer.from('C'), pad(A), pad(B), Buffer.from(huella, 'hex'), k); }
function pruebaServidor(A, m1, k) { return H(Buffer.from('S'), pad(A), m1, k); }
function publico(hex) { var n = typeof hex === 'string' && /^[0-9a-fA-F]{1,512}$/.test(hex) ? BigInt('0x' + hex) : 0n; return n % N === 0n ? null : n; }

// Lado de la PC: responde a A con { s, B } y después verifica la prueba del celular; devuelve la propia o null.
function servidor(codigo, huella, aHex) {
  var A = publico(aHex), sal = crypto.randomBytes(16), v, b, B, u, k;
  if (!A) return null;
  v = pot(G, secreto(sal, codigo));
  b = num(crypto.randomBytes(32));
  B = (K * v + pot(G, b)) % N;
  u = num(H(pad(A), pad(B)));
  k = H(pad(pot(A * pot(v, u), b)));
  return {
    s: sal.toString('hex'), B: pad(B).toString('hex'),
    verificar: function (m1Hex) {
      var m1 = Buffer.from(typeof m1Hex === 'string' && /^[0-9a-f]{64}$/.test(m1Hex) ? m1Hex : '', 'hex'), bien = pruebaCliente(A, B, huella, k);
      return m1.length === 32 && crypto.timingSafeEqual(m1, bien) ? pruebaServidor(A, m1, k).toString('hex') : null;
    }
  };
}
// Lado del celular (para las pruebas).
function cliente(codigo, huella) {
  var a = num(crypto.randomBytes(32)), A = pot(G, a);
  return {
    A: pad(A).toString('hex'),
    responder: function (sHex, bHex) {
      var B = publico(bHex), x = secreto(Buffer.from(sHex, 'hex'), codigo), u, k, m1;
      if (!B) return null;
      u = num(H(pad(A), pad(B)));
      k = H(pad(pot((B - K * pot(G, x) % N + N) % N, a + u * x)));
      m1 = pruebaCliente(A, B, huella, k);
      return { m1: m1.toString('hex'), m2: pruebaServidor(A, m1, k).toString('hex') };
    }
  };
}
module.exports = { servidor: servidor, cliente: cliente };
