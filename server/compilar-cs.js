'use strict';
// Compila los ayudantes en C# con el csc de .NET Framework 4.8 (viene con Windows 10 y 11), así no se distribuye un .exe.
// El .exe queda en la carpeta de datos con el hash del código en el nombre: se recompila solo si cambió la fuente, y las
// versiones viejas se borran. Tarda un par de segundos, una sola vez.
var fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process');
var enCurso = {};

function rutas() {
  var win = process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows', fw = path.join(win, 'Microsoft.NET', 'Framework64', 'v4.0.30319');
  return { csc: path.join(fw, 'csc.exe'), fw: fw, meta: path.join(win, 'System32', 'WinMetadata') };
}

// compilar(nombre, fuente, refs(rutas) → [dll o winmd], carpeta de datos) → promesa con la ruta del .exe. Varios pedidos a la vez comparten la misma compilación.
function compilar(nombre, fuente, refs, dirDatos) {
  if (enCurso[nombre]) return enCurso[nombre];
  var p = enCurso[nombre] = new Promise(function (ok, no) {
    var src, h, dir = path.join(dirDatos, 'bin'), exe, r = rutas(), args, viejos = new RegExp('^dockit-' + nombre + '-[0-9a-f]{12}\\.exe$');
    try { src = fs.readFileSync(fuente); } catch (e) { return no(new Error('No se encontró ' + path.basename(fuente))); }
    h = crypto.createHash('sha1').update(src).digest('hex').slice(0, 12);
    exe = path.join(dir, 'dockit-' + nombre + '-' + h + '.exe');
    if (fs.existsSync(exe)) return ok(exe);
    if (!fs.existsSync(r.csc)) return no(new Error('No se encontró el compilador de .NET Framework 4.8 (' + r.csc + ').'));
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { return no(e); }
    args = ['-nologo', '-optimize', '-target:exe', '-out:' + exe + '.tmp.exe'].concat(refs(r).map(function (x) { return '-r:' + x; })).concat([fuente]);
    cp.execFile(r.csc, args, { windowsHide: true, timeout: 60000 }, function (e, out) {
      if (e) return no(new Error('No se pudo compilar el ayudante (' + nombre + '): ' + String(out || e.message).replace(/\s+/g, ' ').trim().slice(0, 400)));
      try { fs.renameSync(exe + '.tmp.exe', exe); } catch (e2) { return no(e2); }
      fs.readdirSync(dir).forEach(function (n) {   // las versiones anteriores ya no sirven
        if (viejos.test(n) && path.join(dir, n) !== exe) { try { fs.unlinkSync(path.join(dir, n)); } catch (e3) { /* en uso: queda para la próxima */ } }
      });
      ok(exe);
    });
  });
  // Lista, se vuelve a mirar cada vez (un antivirus puede borrar el .exe); si falló, se reintenta al minuto.
  p.then(function () { delete enCurso[nombre]; }, function () { setTimeout(function () { delete enCurso[nombre]; }, 60000).unref(); });
  return p;
}

module.exports = { compilar: compilar };
