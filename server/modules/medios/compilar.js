'use strict';
// ayudante.cs va contra los metadatos de WinRT del sistema (server/compilar-cs.js).
var path = require('path'), cs = require('../../compilar-cs');
var WINMD = ['Windows.Foundation', 'Windows.Media', 'Windows.Storage', 'Windows.UI', 'Windows.ApplicationModel'];

function compilar(dirDatos) {
  return cs.compilar('medios', path.join(__dirname, 'ayudante.cs'), function (r) {
    return [path.join(r.fw, 'System.Runtime.dll'), path.join(r.fw, 'System.Runtime.WindowsRuntime.dll')].concat(WINMD.map(function (n) { return path.join(r.meta, n + '.winmd'); }));
  }, dirDatos);
}

module.exports = { compilar: compilar };
