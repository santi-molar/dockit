'use strict';
// Arma la biblioteca de íconos de los accesos (server/modules/sistema/marcas.json.gz y simbolos.json.gz).
// Uso, cuando se quiera una versión nueva: npm pack simple-icons @tabler/icons, descomprimir cada uno y
//   node scripts/actualizar-marcas.js <carpeta "package" de simple-icons> <carpeta "package" de @tabler/icons>
// Marcas: [slug, título, color, trazo, otros nombres, licencia propia si la tiene]. Símbolos: [nombre, trazos, etiquetas].
var fs = require('fs'), path = require('path'), zlib = require('zlib');
var si = process.argv[2], tb = process.argv[3];
if (!si || !tb) { console.error('Faltan las carpetas de los paquetes simple-icons y @tabler/icons'); process.exit(1); }
function json(d, f) { return JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); }
function escribir(n, o) {
  var f = path.join(__dirname, '..', 'server', 'modules', 'sistema', n);
  fs.writeFileSync(f, zlib.gzipSync(JSON.stringify(o), { level: 9 }));
  return Math.round(fs.statSync(f).size / 1024) + ' KB';
}

var lista = json(si, 'data/simple-icons.json'); lista = lista.icons || lista;
// Dockit se publica con la GPL: quedan afuera las marcas que no permiten uso comercial o derivados, y las de condiciones propias.
// De las demás con licencia propia se guarda la atribución en licencias/Simple-Icons-marcas.txt.
lista = lista.filter(function (m) { return !m.license || !/-N[CD]\b|^custom$/.test(m.license.type); });
fs.writeFileSync(path.join(__dirname, '..', 'licencias', 'Simple-Icons-marcas.txt'),
  'Íconos de Simple Icons ' + json(si, 'package.json').version + ' con una licencia distinta de CC0 1.0.\nDockit guarda solo el trazo de cada uno. El texto de cada licencia está en https://spdx.org/licenses/<licencia>.html\n\n' +
  lista.filter(function (m) { return m.license && m.license.type !== 'CC0-1.0'; }).map(function (m) { return m.title + ' | ' + m.license.type + ' | ' + m.source; }).join('\n') + '\n');
var marcas = lista.map(function (m) {
  var d = / d="([^"]+)"/.exec(fs.readFileSync(path.join(si, 'icons', m.slug + '.svg'), 'utf8'));
  if (!d) throw new Error('Sin trazo: ' + m.slug);
  return [m.slug, m.title, '#' + m.hex.toLowerCase(), d[1], (m.aliases && m.aliases.aka) || [], m.license ? m.license.type : ''];
});
console.log(marcas.length + ' marcas, ' + escribir('marcas.json.gz', { origen: 'https://simpleicons.org', version: json(si, 'package.json').version, marcas: marcas }));

var info = json(tb, 'icons.json');
var simbolos = Object.keys(info).filter(function (n) { return info[n].styles.outline; }).map(function (n) {
  var src = fs.readFileSync(path.join(tb, 'icons', 'outline', n + '.svg'), 'utf8'), t = [];
  if (/<(circle|rect|line|polyline|polygon|ellipse)\b/.test(src)) throw new Error('Forma que no es un trazo: ' + n);
  src.replace(/<path([^>]*)>/g, function (x, a) { if (!/stroke="none"/.test(a)) t.push(/\bd="([^"]+)"/.exec(a)[1]); return x; });
  return [n, t, info[n].tags.map(function (e) { return String(e).toLowerCase(); })];
});
console.log(simbolos.length + ' símbolos, ' + escribir('simbolos.json.gz', { origen: 'https://tabler.io/icons', licencia: 'MIT, Copyright (c) 2020-2026 Paweł Kuna', version: json(tb, 'package.json').version, simbolos: simbolos }));
