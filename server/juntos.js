'use strict';
// La página del dispositivo tiene unos 60 archivos entre código y estilos: en web/ están sueltos, para trabajar, y acá se entregan juntos,
// porque abrirlos de a uno es buena parte de lo que tarda en arrancar una tablet vieja. Cada tanda seguida de <script src> o de
// <link rel="stylesheet"> de index.html pasa a ser un archivo solo, en el mismo orden. /pc sigue con los sueltos.
var fs = require('fs'), path = require('path');
var TANDAS = [
  // Los estilos, en /styles: sus rutas (../assets/…) son relativas. Uno de otra carpeta con url() tiene que ir en styles/.
  { re: /(?:<link rel="stylesheet" href="[^"]+">\s*){2,}/g, uno: /href="([^"]+)"/g, nombres: ['/styles/todo.css'], une: '\n', pone: function (u) { return '<link rel="stylesheet" href="' + u.slice(1) + '">\n'; } },
  { re: /(?:<script src="[^"]+"><\/script>\s*){2,}/g, uno: /src="([^"]+)"/g, nombres: ['/antes.js', '/todo.js'], une: '\n;\n', pone: function (u) { return '<script src="' + u.slice(1) + '"></script>\n'; } }
];

// → { ver() }: { archivos: { ruta: Buffer }, sueltos: { ruta: 1 }, firma }. Se rearma solo si cambió alguno.
function crear(web) {
  var J = null;
  function firma(l) { return l.map(function (u) { var s = fs.statSync(path.join(web, u)); return s.size + '-' + s.mtimeMs; }).join(); }
  function ver() {
    if (J && firma(J.lista) === J.firma) return J;
    var html = fs.readFileSync(path.join(web, 'index.html'), 'utf8'), r = { archivos: {}, sueltos: {}, lista: ['/index.html'] };
    TANDAS.forEach(function (t) {
      var n = 0;
      html = html.replace(t.re, function (tanda) {
        var u = t.nombres[n++], l = [];
        if (!u) return tanda;   // una tanda de más queda suelta
        tanda.replace(t.uno, function (x, a) { l.push('/' + a); });
        r.archivos[u] = Buffer.from(l.map(function (a) { r.sueltos[a] = 1; return fs.readFileSync(path.join(web, a), 'utf8'); }).join(t.une));
        r.lista = r.lista.concat(l);
        return t.pone(u);
      });
    });
    r.archivos['/index.html'] = Buffer.from(html);
    r.firma = firma(r.lista);
    return J = r;
  }
  return { ver: ver };
}
module.exports = { crear: crear };
