'use strict';
// Iniciar con Windows: el valor de HKCU\…\Run que abre la app en la bandeja. Lo pone el instalador y se cambia en /pc.
// El Administrador de tareas puede apagarlo sin borrarlo (StartupApproved): también cuenta como apagado.
var cp = require('child_process'), path = require('path');
var BASE = process.env.DOCKIT_RUN_BASE || 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion';
var RUN = BASE + '\\Run', APROBADO = BASE + '\\Explorer\\StartupApproved\\Run';
var REG = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');

function reg(args) { return new Promise(function (si) { cp.execFile(REG, args, { windowsHide: true, timeout: 5000 }, function (e, so) { si(e ? null : String(so || '')); }); }); }
// exe: Dockit.exe. Se compara solo el nombre: reg.exe no devuelve bien los acentos de una ruta.
function crear(nombre, exe) {
  var visto = null, cuando = 0;
  async function leer() {
    var v, a;
    if (visto !== null && Date.now() - cuando < 30000) return visto;
    v = await reg(['query', RUN, '/v', nombre]);
    v = !!v && v.toLowerCase().indexOf('\\' + path.basename(exe).toLowerCase() + '" --bandeja') > 0;
    a = v && await reg(['query', APROBADO, '/v', nombre]);
    // El primer byte es impar cuando está apagado.
    if (a && /REG_BINARY\s+[0-9A-F][13579BDF]/i.test(a)) v = false;
    visto = v; cuando = Date.now();
    return v;
  }
  async function poner(si) {
    var r;
    if (si) {
      r = await reg(['add', RUN, '/v', nombre, '/t', 'REG_SZ', '/d', '"' + exe + '" --bandeja', '/f']);
      await reg(['delete', APROBADO, '/v', nombre, '/f']);
    } else r = await reg(['delete', RUN, '/v', nombre, '/f']);
    visto = null;
    return r !== null || (await leer()) === si;
  }
  return { leer: leer, poner: poner };
}
module.exports = { crear: crear };
