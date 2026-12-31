'use strict';
// Simulador de la batería (DOCKIT_BATERIA_HELPER): imprime lo que haya en bateria-mock.json, de la carpeta de datos de la prueba:
// { bluetooth: [renglones de ayudante.cs], auriculares: lo de HeadsetControl }. Cuenta las lecturas en bateria-mock.n.
var fs = require('fs'), path = require('path'), dir = process.env.DOCKIT_DATA_DIR, que = process.argv[2], o = {};
try { o = JSON.parse(fs.readFileSync(path.join(dir, 'bateria-mock.json'), 'utf8')); } catch (e) { /* sin dispositivos */ }
if (que === 'bluetooth') { fs.appendFileSync(path.join(dir, 'bateria-mock.n'), '.'); console.log((o.bluetooth || []).join('\n')); } else console.log(JSON.stringify(o.auriculares || {}));
