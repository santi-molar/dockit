'use strict';
// Cómo se instaló Dockit en Linux. Lo dice el archivo «paquete» de la carpeta del programa, que deja linux/paquetes/armar.sh:
// deb, rpm, tar (en la carpeta del usuario) o aur. Sin él se está usando desde el código, y no se busca ni se instala nada.
var fs = require('fs'), path = require('path');
// El archivo publicado de cada uno. De AUR no se baja nada: lo actualiza su gestor de paquetes. La app arma la misma ruta (linux/paquetes/actualizar.sh).
var ARCHIVO = {
  deb: function (n, v) { return n + '_' + v + '_amd64.deb'; },
  rpm: function (n, v) { return n + '-' + v + '-1.x86_64.rpm'; },
  tar: function (n, v) { return n + '-' + v + '-linux-x86_64.tar.xz'; },
  aur: null
};
function leer(raiz) { var s = ''; try { s = fs.readFileSync(path.join(raiz, 'paquete'), 'utf8').trim(); } catch (e) { /* desde el código */ } return Object.prototype.hasOwnProperty.call(ARCHIVO, s) ? s : null; }
// Mientras Linux sea una beta, sus versiones salen como preliminares y el actualizador también las mira. En la 1.0 pasa a false, junto con
// SK.beta (web/idiomas/pc-linux.js).
var BETA = true;
module.exports = { leer: leer, ARCHIVO: ARCHIVO, BETA: BETA };
