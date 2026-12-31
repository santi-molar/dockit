'use strict';
// Imágenes que se cargan en /pc (las de las notas y las del widget de fotos), cada una en su carpeta de los datos: <hash del contenido>.jpg.
// La página ya las manda achicadas y en JPEG.
var fs = require('fs'), path = require('path'), crypto = require('crypto');
function http() { return require('./http'); }   // recién al usarlo: http.js carga las notas, que cargan esto
var NOMBRE = /^[a-f0-9]{16}$/, NUEVA_MS = 600000;

// archivo: el JSON que las nombra. Las que ya no están ahí se borran al abrir y un rato después del último cambio, para que «Deshacer»
// encuentre la suya. Las recién subidas se dejan: lo que las nombra puede estar por guardarse. Las de la copia rota (.roto), también.
// espera: cuánto después del último cambio se borran, en ms.
function crear(carpeta, archivo, espera) {
  var t = 0;
  function ruta(img) { return typeof img === 'string' && NOMBRE.test(img) ? path.join(carpeta, img + '.jpg') : null; }
  function existe(img) { var r = ruta(img); return !!r && fs.existsSync(r); }
  // Devuelve su nombre, o null si no se pudo.
  function guardar(b) {
    var img = crypto.createHash('sha256').update(b).digest('hex').slice(0, 16), r = ruta(img), tmp = r + '.tmp';
    if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;   // solo JPEG
    try { fs.mkdirSync(carpeta, { recursive: true }); fs.writeFileSync(tmp, b, { mode: 0o600 }); fs.renameSync(tmp, r); } catch (e) { return null; }
    programar();
    return img;
  }
  function limpiar() {
    var usadas = {};
    try {
      [archivo, archivo + '.roto'].forEach(function (f) {
        var s = '';
        try { s = fs.readFileSync(f, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
        (s.match(/[a-f0-9]{16}/g) || []).forEach(function (i) { usadas[i + '.jpg'] = 1; });
      });
      fs.readdirSync(carpeta).forEach(function (f) { if (/^[a-f0-9]{16}\.jpg(\.tmp)?$/.test(f) && !usadas[f] && Date.now() - fs.statSync(path.join(carpeta, f)).mtimeMs > NUEVA_MS) fs.unlinkSync(path.join(carpeta, f)); });
    } catch (e) { /* sin carpeta, o algo en uso: la próxima */ }
  }
  function programar() { clearTimeout(t); t = setTimeout(limpiar, espera || NUEVA_MS + 60000); t.unref(); }
  limpiar();
  return {
    existe: existe, programar: programar,
    // La que llega en un pedido: su nombre, o null.
    recibir: async function (req, max) {
      var b = null;
      try { b = await http().leerCrudo(req, max); } catch (e) { /* demasiado grande */ }
      return b && guardar(b);
    },
    servir: function (req, res, u) {
      var r = ruta(u.searchParams.get('h')), b = null;
      try { b = r && fs.readFileSync(r); } catch (e) { /* ya no está */ }
      if (!b) return http().json(res, 404, { error: 'not_found' });
      // El nombre sale del contenido: nunca cambia.
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': b.length, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" });
      res.end(b);
    }
  };
}
module.exports = { crear: crear, NOMBRE: NOMBRE };
