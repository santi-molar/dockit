'use strict';
// En lugar de suspender la PC: anota cuándo y qué pantallas ya estaban apagadas, en DOCKIT_MOCK_ADB + '.suspendida'.
var fs = require('fs'), f = process.env.DOCKIT_MOCK_ADB, p = '';
try { p = fs.readFileSync(f + '.pantalla', 'utf8').trim().split('\n').sort().join(); } catch (e) { /* ninguna */ }
fs.appendFileSync(f + '.suspendida', JSON.stringify({ t: Date.now(), p: p }) + '\n');
