'use strict';
// Iniciar con la sesión en Linux: ~/.config/autostart/app.dockit.Dockit.desktop, que abre la app en la bandeja. Se cambia en /pc.
// Los ajustes de algunos escritorios lo apagan sin borrarlo (Hidden, X-GNOME-Autostart-enabled): también cuenta como apagado.
var fs = require('fs'), os = require('os'), path = require('path');
var ID = 'app.dockit.Dockit';

// Una ruta dentro de Exec, entre comillas: primero las reglas de la orden y después las del archivo.
function comillas(s) { return '"' + s.replace(/["`$\\]/g, '\\$&').replace(/\\/g, '\\\\').replace(/%/g, '%%') + '"'; }
function crear(nombre, exe) {
  var base = process.env.XDG_CONFIG_HOME, dir = path.join(base && path.isAbsolute(base) ? base : path.join(os.homedir(), '.config'), 'autostart'), f = path.join(dir, ID + '.desktop');
  var ORDEN = 'Exec=' + comillas(exe) + ' --bandeja';   // el de otra instalación (se pasó del .deb al .tar.xz) no vale
  function leer() {
    var s;
    try { s = fs.readFileSync(f, 'utf8'); } catch (e) { return Promise.resolve(false); }
    return Promise.resolve(!/^\s*(Hidden\s*=\s*true|X-GNOME-Autostart-enabled\s*=\s*false)\s*$/mi.test(s) && s.split('\n').indexOf(ORDEN) >= 0);
  }
  function poner(si) {
    try {
      if (si) {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(f, '[Desktop Entry]\nType=Application\nName=' + nombre + '\nIcon=' + ID + '\nTryExec=' + exe + '\n' + ORDEN + '\nX-GNOME-Autostart-enabled=true\n');
      } else fs.rmSync(f, { force: true });
    } catch (e) { return Promise.resolve(false); }
    return Promise.resolve(true);
  }
  return { leer: leer, poner: poner };
}
module.exports = { crear: crear };
