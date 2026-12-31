'use strict';
// Qué puede hacer un celular conectado por WiFi. Es una lista cerrada: lo que no está acá, no se puede (por ejemplo,
// cambiar los accesos, que define qué programas se ejecutan, o conectar y desconectar cuentas).
// true: siempre. 'notificaciones' | 'energia' | 'control' | 'claude': solo con ese permiso, que se da por celular en la página de la PC.
var TX = require('../../idioma');
var path = require('path');
var RUTAS = {
  'GET /api/meta': true, 'GET /api/pc/stats': true, 'GET /api/thermals': true, 'GET /api/weather': true,
  'GET /api/settings': true, 'GET /api/interfaz': true,
  'GET /api/apps': true, 'GET /api/apps/icon': true, 'POST /api/apps/launch': true,
  'GET /api/auth/status': true, 'GET /api/img': true, 'GET /api/lyrics': true, 'GET /api/mfy': true, 'GET /api/mfy/playlist': true, 'POST /api/spotify/launch': true,
  'GET /api/mixer': true, 'GET /api/mixer/devices': true, 'POST /api/mixer/default': true, 'POST /api/mixer/volume': true, 'POST /api/mixer/mute': true,
  'GET /api/medios': true, 'GET /api/medios/tapa': true, 'POST /api/medios/accion': true,
  'GET /api/discord': true, 'POST /api/discord/voice': true, 'POST /api/discord/leave': true, 'POST /api/discord/persona': true, 'GET /api/discord/foto': true, 'GET /api/discord/soundboard': true, 'POST /api/discord/soundboard': true,
  'GET /api/claude': true, 'GET /api/claude/chat': true, 'GET /api/claude/uso': true, 'GET /api/claude/novedades': true, 'POST /api/claude/responder': 'claude', 'GET /api/notas': true, 'GET /api/notas/imagen': true, 'POST /api/notas/tilde': true, 'GET /api/bateria': true, 'GET /api/fotos/imagen': true,
  'GET /api/notificaciones': 'notificaciones', 'GET /api/notificaciones/logo': 'notificaciones', 'POST /api/pc/power': 'energia', 'GET /api/control': 'control'
};
var MOTIVO = { notificaciones: 'Este dispositivo no tiene permiso para leer las notificaciones de la PC. Se habilita en la PC.', energia: 'Este dispositivo no tiene permiso para apagar la PC. Se habilita en la PC.',
  control: 'Este dispositivo no tiene permiso para controlar la PC. Se habilita en la PC, en Dispositivos.', claude: 'Este dispositivo no tiene permiso para responderle a Claude. Se habilita en la PC, en Dispositivos.' };
var SOLO_PC = /^\/pc([.-]|$)/;

// null si se puede; si no, el motivo para mostrar.
function negar(metodo, ruta, permisos) {
  var r = RUTAS[metodo + ' ' + ruta];
  if (r === true || (r && permisos[r])) return null;
  if (r) return TX.t(MOTIVO[r]);
  if (ruta.indexOf('/api/s/') === 0) return null;   // API de Spotify: el proxy ya tiene su propia lista
  if ((metodo === 'GET' || metodo === 'HEAD') && ruta.indexOf('/api/') !== 0 && ruta !== '/login' && ruta !== '/callback' && !SOLO_PC.test(path.posix.normalize(ruta.replace(/[\/\\]+/g, '/')).toLowerCase())) return null;   // la interfaz
  return TX.t('Esto solo se puede hacer desde la PC o con el cable USB.');
}
module.exports = { negar: negar, MOTIVO: MOTIVO };
