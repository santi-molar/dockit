'use strict';
// Atajos de teclado, los de los accesos (tipo "teclas", modules/sistema/apps.js) y el de la nota rápida: modificadores y una tecla, con su código de tecla virtual de Windows.
var MODS = { ctrl: 0x11, alt: 0x12, shift: 0x10, win: 0x5B }, MOD_ORDEN = ['ctrl', 'alt', 'shift', 'win'];
var TECLAS = { espacio: 0x20, enter: 0x0D, esc: 0x1B, tab: 0x09, retroceso: 0x08, supr: 0x2E, insert: 0x2D, inicio: 0x24,
  fin: 0x23, repag: 0x21, avpag: 0x22, arriba: 0x26, abajo: 0x28, izquierda: 0x25, derecha: 0x27, imppant: 0x2C, pausa: 0x13,
  reproducir: 0xB3, siguiente: 0xB0, anterior: 0xB1, silencio: 0xAD, 'vol+': 0xAF, 'vol-': 0xAE };
(function () {
  var i;
  for (i = 0; i < 26; i++) TECLAS[String.fromCharCode(97 + i)] = 0x41 + i;
  for (i = 0; i < 10; i++) TECLAS[String(i)] = 0x30 + i;
  for (i = 1; i <= 24; i++) TECLAS['f' + i] = 0x6F + i;
})();
// Valida y ordena un atajo: modificadores sin repetir (en orden fijo) y una sola tecla al final. Texto si no sirve.
function atajo(l) {
  if (!Array.isArray(l) || l.length < 1 || l.length > 5) return '"teclas" debe ser una lista de 1 a 5 teclas';
  var m = {}, tecla = null, i, k;
  for (i = 0; i < l.length; i++) {
    k = typeof l[i] === 'string' ? l[i].toLowerCase() : '';
    if (MODS[k]) { if (m[k]) return '"teclas": "' + k + '" repetida'; m[k] = 1; }
    else if (TECLAS[k]) { if (tecla) return '"teclas": una sola tecla además de Ctrl, Alt, Shift o Win'; tecla = k; }
    else return '"teclas": tecla desconocida "' + l[i] + '"';
  }
  if (!tecla) return '"teclas": falta la tecla (además de Ctrl, Alt, Shift o Win)';
  return MOD_ORDEN.filter(function (x) { return m[x]; }).concat([tecla]);
}
function codigos(t) { return t.map(function (k) { return MODS[k] || TECLAS[k]; }); }
// Un atajo que Dockit escucha con cualquier programa abierto se lo saca a los demás: por eso lleva al menos dos modificadores
// (con uno solo, elegir Ctrl + C dejaría a la PC sin copiar). Devuelve la lista ordenada, o null si no sirve.
function global(l) { var a = atajo(l); return Array.isArray(a) && a.length > 2 ? a : null; }

module.exports = { atajo: atajo, codigos: codigos, global: global };
