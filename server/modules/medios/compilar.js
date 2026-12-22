'use strict';
// Compila ayudante.cs con el csc de .NET Framework 4.8 (viene con Windows 10 y 11) contra los metadatos de WinRT del
// sistema. El .exe queda en la carpeta de datos con el hash del código en el nombre: se recompila solo si cambió
// ayudante.cs, y las versiones viejas se borran. Tarda un par de segundos, una sola vez.
var fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process');

var FUENTE = path.join(__dirname, 'ayudante.cs');
var WINMD = ['Windows.Foundation', 'Windows.Media', 'Windows.Storage', 'Windows.UI', 'Windows.ApplicationModel'];
var enCurso = null;

function rutas() {
  var win = process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows', fw = path.join(win, 'Microsoft.NET', 'Framework64', 'v4.0.30319');
  return { csc: path.join(fw, 'csc.exe'), fw: fw, meta: path.join(win, 'System32', 'WinMetadata') };
}

// cb(error, rutaDelExe). Varios pedidos a la vez comparten la misma compilación.
function compilar(dirDatos) {
  if (enCurso) return enCurso;
  enCurso = new Promise(function (ok, no) {
    var src, h, dir = path.join(dirDatos, 'bin'), exe, r = rutas(), args;
    try { src = fs.readFileSync(FUENTE); } catch (e) { return no(new Error('No se encontró ayudante.cs')); }
    h = crypto.createHash('sha1').update(src).digest('hex').slice(0, 12);
    exe = path.join(dir, 'dockit-medios-' + h + '.exe');
    if (fs.existsSync(exe)) return ok(exe);
    if (!fs.existsSync(r.csc)) return no(new Error('No se encontró el compilador de .NET Framework 4.8 (' + r.csc + ').'));
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { return no(e); }
    args = ['-nologo', '-optimize', '-target:exe', '-out:' + exe + '.tmp.exe',
      '-r:' + path.join(r.fw, 'System.Runtime.dll'), '-r:' + path.join(r.fw, 'System.Runtime.WindowsRuntime.dll')]
      .concat(WINMD.map(function (n) { return '-r:' + path.join(r.meta, n + '.winmd'); })).concat([FUENTE]);
    cp.execFile(r.csc, args, { windowsHide: true, timeout: 60000 }, function (e, out) {
      if (e) return no(new Error('No se pudo compilar el ayudante de medios: ' + String(out || e.message).replace(/\s+/g, ' ').trim().slice(0, 400)));
      try { fs.renameSync(exe + '.tmp.exe', exe); } catch (e2) { return no(e2); }
      fs.readdirSync(dir).forEach(function (n) {   // las versiones anteriores ya no sirven
        if (/^dockit-medios-[0-9a-f]{12}\.exe$/.test(n) && path.join(dir, n) !== exe) { try { fs.unlinkSync(path.join(dir, n)); } catch (e3) { /* en uso: queda para la próxima */ } }
      });
      ok(exe);
    });
  });
  enCurso.catch(function () { setTimeout(function () { enCurso = null; }, 60000).unref(); });   // si falló, se reintenta al minuto
  return enCurso;
}

module.exports = { compilar: compilar };
