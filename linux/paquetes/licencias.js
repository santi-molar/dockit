'use strict';
// Las licencias de las bibliotecas de Rust que lleva el programa, en un solo texto: node licencias.js > Rust.txt. Lo usa armar.sh.
var fs = require('fs'), path = require('path'), cp = require('child_process');
var m = JSON.parse(cp.execFileSync('cargo', ['metadata', '--format-version', '1', '--locked', '--filter-platform', 'x86_64-unknown-linux-gnu', '--manifest-path', path.join(__dirname, '..', 'Cargo.toml')], { maxBuffer: 1 << 28 }));
var por = {}, usados = {}, nodos = {}, cola, textos = {};
m.packages.forEach(function (p) { por[p.id] = p; }); m.resolve.nodes.forEach(function (n) { nodos[n.id] = n; });
// Solo lo que termina adentro: sin lo que se usa para compilar ni para probar.
cola = [m.resolve.root];
while (cola.length) nodos[cola.pop()].deps.forEach(function (d) { if (!usados[d.pkg] && d.dep_kinds.some(function (k) { return k.kind === null; })) { usados[d.pkg] = 1; cola.push(d.pkg); } });
process.stdout.write('Bibliotecas de Rust que incluye Dockit para Linux.\nRust libraries included in Dockit for Linux.\n\n');
Object.keys(usados).map(function (i) { return por[i]; }).sort(function (a, b) { return a.name < b.name ? -1 : 1; }).forEach(function (p) {
  var d = path.dirname(p.manifest_path);
  process.stdout.write(p.name + ' ' + p.version + ' · ' + (p.license || 'ver su texto') + ' · ' + (p.repository || 'https://crates.io/crates/' + p.name) + '\n');
  fs.readdirSync(d).filter(function (f) { return /^(licen[sc]e|copying|copyright|unlicense|notice)/i.test(f) && fs.statSync(path.join(d, f)).isFile(); }).forEach(function (f) {
    var t = fs.readFileSync(path.join(d, f), 'utf8').replace(/\r\n/g, '\n').trim();
    (textos[t] = textos[t] || []).push(p.name);
  });
});
Object.keys(textos).forEach(function (t) { process.stdout.write('\n\n' + new Array(81).join('=') + '\n' + textos[t].filter(function (x, i, l) { return l.indexOf(x) === i; }).join(', ') + '\n' + new Array(81).join('=') + '\n\n' + t + '\n'); });
