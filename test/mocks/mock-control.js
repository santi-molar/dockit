'use strict';
// Simulador del ayudante del control remoto (solo para las pruebas): anota cada orden con su hora en DOCKIT_MOCK_CONTROL. No mueve nada.
var fs = require('fs'), A = process.env.DOCKIT_MOCK_CONTROL || '';
process.stdout.write('listo\n');
require('readline').createInterface({ input: process.stdin }).on('line', function (l) { if (A) fs.appendFileSync(A, Date.now() + ' ' + l + '\n'); })
  .on('close', function () { if (A) fs.appendFileSync(A, Date.now() + ' fin\n'); });
