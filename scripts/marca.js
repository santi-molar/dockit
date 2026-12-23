'use strict';
// Arma los íconos de Dockit a partir del logo (marca/LEEME.md): los SVG de marca, los PNG de la web, el de la
// bandeja y el de Android. Usa Microsoft Edge, que viene con Windows. Uso: node scripts/marca.js
var fs = require('fs'), os = require('os'), path = require('path'), run = require('child_process').execFileSync;
var RAIZ = path.join(__dirname, '..'), PRODUCTO = require('../producto.json');
var EDGE = path.join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe');
var GRANDE = 'M292 156A60 60 0 0 1 352 96L356 96A60 60 0 0 1 416 156L416 324A92 92 0 0 1 324 416L188 416A92 92 0 0 1 96 324L96 324A80 80 0 0 1 176 244L216 244A76 76 0 0 0 292 168Z';
var CHICA = 'M96 144A48 48 0 0 1 144 96L216 96A48 48 0 0 1 264 144L264 168A48 48 0 0 1 216 216L144 216A48 48 0 0 1 96 168Z';
function piezas(a, b) { return '<path fill="' + a + '" d="' + GRANDE + '"/><path fill="' + b + '" d="' + CHICA + '"/>'; }
var PIEZAS = piezas('#34D399', '#A9F2D3');
function svg(caja, dentro) { return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + caja + '">' + dentro + '</svg>\n'; }
var SVG = {
  simbolo: svg('96 96 320 320', PIEZAS),
  icono: svg('0 0 512 512', '<rect width="512" height="512" rx="120" fill="#181818"/>' + PIEZAS),
  // En la bandeja, sin fondo y sin color, como los de Windows.
  bandeja: svg('96 96 320 320', piezas('#FFFFFF', '#A3A3A3')),
  // Hasta 32 px (barra de tareas, título de la ventana): el mismo ícono con menos margen, para que el símbolo se distinga.
  'icono-chico': svg('56 56 400 400', '<rect x="56" y="56" width="400" height="400" rx="94" fill="#181818"/>' + PIEZAS)
};
Object.keys(SVG).forEach(function (n) { fs.writeFileSync(path.join(RAIZ, 'marca', n + '.svg'), SVG[n]); });

var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dockit-marca-'));
function foto(html, ancho, alto, destino) {
  var f = path.join(tmp, 'p.html');
  fs.writeFileSync(f, '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;overflow:hidden}svg{display:block}</style>' + html);
  run(EDGE, ['--headless', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--default-background-color=00000000', '--user-data-dir=' + path.join(tmp, 'perfil'),
    '--window-size=' + ancho + ',' + alto, '--screenshot=' + path.join(RAIZ, destino), 'file:///' + f.replace(/\\/g, '/')], { stdio: 'ignore' });
}
function icono(nombre, lado, destino) { foto(SVG[nombre].replace('<svg ', '<svg width="' + lado + '" height="' + lado + '" '), lado, lado, destino); }
try {
  icono('icono', 512, 'web/assets/iconos/app-512.png');
  icono('icono', 192, 'web/assets/iconos/app-192.png');
  icono('icono', 192, 'launcher/res/drawable/icono.png');
  icono('icono-chico', 256, 'app/icono-chico.png');
  icono('bandeja', 256, 'app/icono-bandeja.png');
  // Logo con el nombre, para el README.
  foto('<style>@font-face{font-family:Outfit;src:url("file:///' + path.join(RAIZ, 'web/assets/fuentes/outfit-latin.woff2').replace(/\\/g, '/') + '")}' +
    'div{display:flex;align-items:center;gap:20px;box-sizing:border-box;height:160px;padding:0 42px;border-radius:32px;background:#181818;color:#fff;font:600 84px/1 Outfit;letter-spacing:-2px}</style><div>' +
    SVG.simbolo.replace('<svg ', '<svg width="76" height="76" ') + PRODUCTO.nombre.toLowerCase() + '</div>', 412, 160, 'marca/logo.png');
} finally { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
