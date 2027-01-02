'use strict';
// Idioma de Dockit: uno solo para la PC y todos los dispositivos. Se elige en /pc (config.idioma):
// 'es', 'en' o 'auto', que sigue al sistema (español si está en español; si no, inglés).
// Los textos que llegan a la pantalla se escriben en español y pasan por t(); las traducciones están en server/idiomas/.
// t() se llama al responder, no al cargar el módulo: el idioma puede cambiar sin reiniciar.
// El registro de la consola queda en español.
var cp = require('child_process'), config = require('./config'), plataforma = require('./plataforma');
var IDIOMAS = { en: require('./idiomas/en.json') };
var LINUX = require('./idiomas/linux.json');   // los que en Linux son otros, en los dos idiomas

// El idioma de la interfaz de Windows, no el de la región (Intl da la región): el que eligió el usuario, el de la sesión
// o el de instalación, que viene como LANGID (su byte bajo 0A es español). Fuera de Windows, o si falla, el de Intl.
var CLAVES = [['HKCU\\Control Panel\\Desktop', 'PreferredUILanguages'], ['HKCU\\Control Panel\\Desktop\\MuiCached', 'MachinePreferredUILanguages'],
  ['HKLM\\SYSTEM\\CurrentControlSet\\Control\\Nls\\Language', 'InstallLanguage']];
function registro(clave, valor) {
  if (process.platform !== 'win32') return '';
  try { return cp.execFileSync('reg', ['query', clave, '/v', valor], { windowsHide: true, timeout: 3000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); }
  catch (e) { return ''; }   // no está
}
function deWindows(consultar) {
  var i, m;
  for (i = 0; i < CLAVES.length; i++) {
    m = /REG_(?:MULTI_)?SZ\s+(\S+)/.exec(consultar(CLAVES[i][0], CLAVES[i][1]));
    if (m) return /^es\b|^[0-9a-f]{2}0a$/i.test(m[1]) ? 'es' : 'en';
  }
  return /^es\b/i.test(Intl.DateTimeFormat().resolvedOptions().locale) ? 'es' : 'en';
}
var AUTO = '';   // se averigua una vez, la primera que hace falta
// El idioma en uso: 'es' o 'en'.
function actual() { var v = config.get().idioma; return v === 'es' || v === 'en' ? v : AUTO || (AUTO = plataforma.LINUX ? plataforma.linux.idioma(process.env) : deWindows(registro)); }
function en(id, s) { var m = IDIOMAS[id]; return m && Object.prototype.hasOwnProperty.call(m, s) ? m[s] : s; }
// t('No se encontró {0} en la PC', nombre)
function t(s) {
  var a = arguments, v = actual(), r = plataforma.LINUX && Object.prototype.hasOwnProperty.call(LINUX[v], s) ? LINUX[v][s] : en(v, s);
  return a.length < 2 ? r : r.replace(/\{(\d)\}/g, function (x, n) { var v = a[+n + 1]; return v == null ? '' : String(v); });
}
// Textos de los ayudantes de Windows (mixer.cs): enteros, "motivo: detalle", "motivo (HRESULT…)" o "3 cosas".
function deAyudante(s) {
  var r;
  if (typeof s !== 'string') return s;
  if ((r = t(s)) !== s) return r;
  if ((r = /^Proceso (\d+)$/.exec(s))) return t('Proceso {0}', r[1]);
  return s.replace(/^(\d+ )?(.+?)(?=: | \(HRESULT|$)/, function (x, n, txt) { return (n || '') + t(txt); });
}
// Verdadero si s es ese texto en cualquiera de los idiomas (los nombres que Dockit pone solo se guardan en el del momento).
function esAlguno(s, texto) { return s === texto || Object.keys(IDIOMAS).some(function (id) { return s === en(id, texto); }); }

module.exports = { t: t, actual: actual, deAyudante: deAyudante, esAlguno: esAlguno, deWindows: deWindows };
