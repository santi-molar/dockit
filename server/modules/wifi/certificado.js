'use strict';
// Certificado propio del servidor WiFi: clave P-256 y X.509 v3 autofirmado, armado a mano (Node no trae cómo crearlo y
// Dockit no usa dependencias). Nadie lo valida por su nombre ni por una autoridad: el celular guarda su huella al
// vincularse y después solo acepta ese mismo certificado.
var crypto = require('crypto'), fs = require('fs'), path = require('path');

function der(tag, partes) {
  var b = Buffer.concat([].concat(partes)), n = b.length, l;
  if (n < 128) l = [n]; else if (n < 256) l = [0x81, n]; else l = [0x82, n >> 8, n & 255];
  return Buffer.concat([Buffer.from([tag].concat(l)), b]);
}
function oid(hex) { return der(0x06, Buffer.from(hex, 'hex')); }
function nombre(s) { return der(0x30, der(0x31, der(0x30, [oid('550403'), der(0x0c, Buffer.from(s))]))); }
function fecha(d) { return der(0x18, Buffer.from(d.toISOString().replace(/[-:T]|\.\d+/g, ''))); }

function crear() {
  var k = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  var alg = der(0x30, oid('2a8648ce3d040302'));   // ecdsa-with-SHA256
  var serie = crypto.randomBytes(16); serie[0] = (serie[0] & 0x7f) | 1;
  var cn = nombre('Dockit'), hoy = Date.now();
  var tbs = der(0x30, [
    der(0xa0, der(0x02, Buffer.from([2]))), der(0x02, serie), alg, cn,
    der(0x30, [fecha(new Date(hoy - 864e5)), fecha(new Date(hoy + 30 * 365 * 864e5))]),
    cn, k.publicKey.export({ type: 'spki', format: 'der' })
  ]);
  var cert = der(0x30, [tbs, alg, der(0x03, [Buffer.from([0]), crypto.sign('sha256', tbs, k.privateKey)])]);
  return {
    key: k.privateKey.export({ type: 'pkcs8', format: 'pem' }),
    cert: '-----BEGIN CERTIFICATE-----\n' + cert.toString('base64').replace(/(.{64})/g, '$1\n').trim() + '\n-----END CERTIFICATE-----\n'
  };
}

// Lee el certificado guardado o crea uno. Devuelve { key, cert, huella } (huella: SHA-256 del certificado, en hex).
function cargar(dir) {
  var f = path.join(dir, 'wifi-certificado.json'), c = null;
  try { c = JSON.parse(fs.readFileSync(f, 'utf8')); crypto.createPrivateKey(c.key); c.huella = huella(c.cert); return c; } catch (e) { /* no hay o está roto */ }
  c = crear();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(f, JSON.stringify(c), { mode: 0o600 });
  c.huella = huella(c.cert);
  return c;
}
function huella(pem) { return crypto.createHash('sha256').update(new crypto.X509Certificate(pem).raw).digest('hex'); }

module.exports = { cargar: cargar };
