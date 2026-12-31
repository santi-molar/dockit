'use strict';
// Arma el texto para publicar una versión en GitHub, a partir de web/novedades.json. Uso: node scripts/novedades.js [x.y.z]
// Dockit lee los renglones «- » del principio de cada idioma para mostrarlos antes de actualizar («Ver qué trae»): no cambiar
// ese orden ni sacar el «---». El SHA-256 sale del instalador que esté en instalador/build.
var fs = require('fs'), path = require('path'), crypto = require('crypto'), RAIZ = path.join(__dirname, '..');
var PIE = {
  es: '**Si ya tenés Dockit:** te avisa solo y se actualiza con un clic. Se conserva lo que tenías configurado. **Para instalarlo por primera vez:** bajá `{0}` y abrilo. Necesita Windows 10 (1903 o posterior) u 11, de 64 bits. El instalador no está firmado: si Windows muestra «Windows protegió su PC», elegí **Más información** y después **Ejecutar de todas formas**.',
  en: '**If you already have Dockit:** it lets you know and updates with one click. Your settings are kept. **To install it for the first time:** download `{0}` and open it. Requires 64-bit Windows 10 (1903 or later) or 11. The installer isn’t signed: if Windows shows “Windows protected your PC”, choose **More info** and then **Run anyway**.'
};
// Los renglones de una versión en un idioma; los de una de solo arreglos están dentro de la que arregla. null si no está.
function renglones(datos, version, idioma) {
  var r = null;
  datos.versiones.forEach(function (v) {
    if (v.v === version) r = (v.novedades || []).map(function (n) { return '**' + n[idioma][0] + '.** ' + n[idioma][1]; }).concat(v.otros ? v.otros[idioma] : []);
    (v.arreglos || []).forEach(function (a) { if (a.v === version) r = a[idioma]; });
  });
  return r;
}
function texto(datos, version, archivo, sha) {
  return ['es', 'en'].map(function (i) {
    var l = renglones(datos, version, i);
    if (!l) throw new Error('web/novedades.json no tiene la ' + version);
    return l.map(function (x) { return '- ' + x; }).join('\n') + '\n\n' + PIE[i].replace('{0}', archivo);
  }).join('\n\n---\n\n') + (sha ? '\n\nSHA-256: `' + sha + '`' : '') + '\n';
}
module.exports = { texto: texto };

if (require.main === module) {
  var v = process.argv[2] || require('../package.json').version, archivo = require('../producto.json').nombre + '-Setup-' + v + '.exe', exe = path.join(RAIZ, 'instalador', 'build', archivo), hay = fs.existsSync(exe);
  process.stdout.write(texto(require('../web/novedades.json'), v, archivo, hay && crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex')));
  if (!hay) console.error('\nFalta ' + archivo + ' en instalador/build: el texto va sin su SHA-256.');
}
