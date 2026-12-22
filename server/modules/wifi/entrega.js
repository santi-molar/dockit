'use strict';
// Descarga de la app por WiFi: http://IP:puerto/apk, en el mismo puerto que el resto (index.js mira el primer byte y separa
// lo que no es TLS). Es lo único que Dockit sirve sin cifrar ni vincular: una página fija y la APK, solo mientras en la PC
// está abierto «Instalar la app» (pc-wifi.js lo renueva cada minuto; si se cierra la página, vence solo). Nada de acá llega a las rutas de Dockit.
var http = require('http'), fs = require('fs'), path = require('path');
var TX = require('../../idioma'), H = require('../../http'), launcher = require('../../launcher'), NOMBRE = require('../../../producto.json').nombre;
var ABIERTA_MS = 180000, PEDIDO_MS = 8000, TOTAL_MS = 300000, MAX = 40, MAX_POR_IP = 8, FUENTES = path.join(__dirname, '..', '..', '..', 'web', 'assets', 'fuentes');

var ESTILO = '@font-face{font-family:Inter;font-weight:400;src:url(/apk/400.woff2)}@font-face{font-family:Inter;font-weight:600;src:url(/apk/600.woff2)}' +
  'body{margin:0 auto;max-width:480px;padding:40px 24px;background:#0f0f11;color:#f4f3f7;font:400 17px/1.5 Inter,sans-serif}' +
  'svg{display:block;margin-bottom:20px}h1{margin:0 0 8px;font-size:32px;font-weight:400;line-height:1.2}p,li{color:#a9a7b4}ol{margin:32px 0 0;padding-left:22px}li{margin-bottom:14px}' +
  'a{display:block;margin-top:28px;padding:16px;border-radius:28px;background:#0f4a37;color:#a9f2d3;font-weight:600;text-align:center;text-decoration:none}';
var LOGO = '<svg width="56" height="56" viewBox="96 96 320 320" aria-hidden="true"><path fill="#34D399" d="M292 156A60 60 0 0 1 352 96L356 96A60 60 0 0 1 416 156L416 324A92 92 0 0 1 324 416L188 416A92 92 0 0 1 96 324L96 324A80 80 0 0 1 176 244L216 244A76 76 0 0 0 292 168Z"/><path fill="#A9F2D3" d="M96 144A48 48 0 0 1 144 96L216 96A48 48 0 0 1 264 144L264 168A48 48 0 0 1 216 216L144 216A48 48 0 0 1 96 168Z"/></svg>';   // docs/marca
var CABECERAS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Connection: 'close' };

function crear(log) {
  var hasta = 0, conexiones = new Set(), srv = http.createServer(atender);
  function abierta() { return hasta > Date.now(); }
  function pagina(res, estado, titulo, cuerpo) {
    res.writeHead(estado, Object.assign({ 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'" }, CABECERAS));
    res.end('<!DOCTYPE html><html lang="' + TX.actual() + '"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>' + H.esc(NOMBRE) + '</title><style>' + ESTILO + '</style>' + LOGO + '<h1>' + H.esc(titulo) + '</h1>' + cuerpo);
  }
  function p(s) { return '<p>' + H.esc(s) + '</p>'; }
  function archivo(req, res, f, cab) {
    var s = fs.createReadStream(f);
    s.on('error', function () { res.destroy(); });
    res.on('close', function () { s.destroy(); });
    res.writeHead(200, Object.assign(cab, CABECERAS));
    if (req.method === 'HEAD') { s.destroy(); return res.end(); }
    s.pipe(res);
  }
  function atender(req, res) {
    clearTimeout(req.socket.plazoPedido);
    var a = launcher.app(), u = String(req.url).split('?')[0].replace(/(.)\/$/, '$1'), ua = req.headers['user-agent'] || '', v = /Android (\d+)/.exec(ua), m;   // muchas tablets piden la versión de escritorio y no dicen Android
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, CABECERAS); return res.end(); }
    if ((m = /^\/apk\/(400|600)\.woff2$/.exec(u))) return archivo(req, res, path.join(FUENTES, 'inter-latin-' + m[1] + '-normal.woff2'), { 'Content-Type': 'font/woff2' });
    if (u !== '/apk' && u !== '/apk/' + NOMBRE + '.apk') { res.writeHead(404, CABECERAS); return res.end(); }
    if (!abierta() || !a) return pagina(res, 403, TX.t('Esta dirección está cerrada'), p(TX.t('En la PC, abrí Dockit y elegí «Instalar la app». Después, recargá esta página.')));
    if (u !== '/apk') {
      if (req.method === 'GET') log('WiFi: se descargó la app desde', req.socket.remoteAddress);
      return archivo(req, res, a.archivo, { 'Content-Type': 'application/vnd.android.package-archive', 'Content-Length': a.bytes, 'Content-Disposition': 'attachment; filename="' + NOMBRE + '.apk"' });
    }
    if (/iPhone|iPad|iPod/.test(ua)) return pagina(res, 200, TX.t('Dockit es para Android'), p(TX.t('Abrí esta dirección en la tablet o el celular donde lo vas a usar. Necesita Android 6 o más nuevo.')));
    if (v && +v[1] < 6) return pagina(res, 200, TX.t('Este Android es muy viejo'), p(TX.t('Tiene Android {0} y Dockit necesita Android 6 o más nuevo.', v[1])));
    pagina(res, 200, TX.t('Instalá Dockit'), p(TX.t('Versión {0} · {1} KB', a.version, Math.ceil(a.bytes / 1024))) + (v ? '' : p(TX.t('Abrí esta dirección en la tablet o el celular donde lo vas a usar. Necesita Android 6 o más nuevo.'))) + '<a href="/apk/' + encodeURIComponent(NOMBRE) + '.apk">' + H.esc(TX.t('Descargar')) + '</a><ol>' +
      [TX.t('Cuando termine la descarga, abrí el archivo.'), TX.t('Si Android lo pide, permití que el navegador instale apps. Lo pide porque Dockit no viene de Play Store.'), TX.t('Abrí Dockit y escribí el código que muestra la PC.')].map(function (x) { return '<li>' + H.esc(x) + '</li>'; }).join('') + '</ol>');
  }
  return {
    abrir: function () { hasta = Date.now() + ABIERTA_MS; },
    cerrar: function () { hasta = 0; },
    resta: function () { return abierta() ? Math.ceil((hasta - Date.now()) / 1000) : 0; },
    // Una conexión sin cifrar. srv no escucha en ningún puerto, así que Node no le pone límites: van acá. Un pedido por
    // conexión (Connection: close), con un plazo para hacerlo y otro para terminar.
    recibir: function (s) {
      var iguales = 0, total;
      conexiones.forEach(function (x) { if (x.ipDockit === s.ipDockit) iguales++; });
      if (iguales >= MAX_POR_IP || conexiones.size >= MAX) return s.destroy();
      conexiones.add(s);
      s.plazoPedido = setTimeout(function () { s.destroy(); }, PEDIDO_MS);
      total = setTimeout(function () { s.destroy(); }, TOTAL_MS);
      s.on('close', function () { clearTimeout(s.plazoPedido); clearTimeout(total); conexiones.delete(s); });
      srv.emit('connection', s);
    },
    apagar: function () { hasta = 0; conexiones.forEach(function (s) { s.destroy(); }); }
  };
}
module.exports = { crear: crear };
