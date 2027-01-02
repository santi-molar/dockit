'use strict';
// adb de mentira: responde "devices" con el texto del archivo DOCKIT_MOCK_ADB y anota los túneles en el mismo archivo + '.tuneles' (uno por puerto
// del dispositivo, como el real). NOPROPIO solo acepta el túnel de siempre, de un puerto al mismo.
var fs = require('fs'), f = process.env.DOCKIT_MOCK_ADB, a = process.argv.slice(2), tun = f + '.tuneles', serie = '';
function hechos() { try { return fs.readFileSync(tun, 'utf8').split('\n').filter(Boolean); } catch (e) { return []; } }
if (a[0] === '-s') { serie = a[1]; a = a.slice(2); }
// La app: DOCKIT_MOCK_ADB + '.app' tiene el versionCode instalado; '.falla', el error de la próxima instalación.
function leer(x) { try { return fs.readFileSync(f + x, 'utf8'); } catch (e) { return ''; } }
if (a[0] === 'shell' && /^dumpsys package/.test(a[1])) { if (serie === 'R52' && leer('.app')) console.log('    versionCode=' + leer('.app') + ' minSdk=21'); console.log('listo'); }
// La pantalla encendida y qué muestra: '.apagada' si está apagada y '.frente' si se ve la app.
else if (a[0] === 'shell' && /^dumpsys power \| grep mWakefulness/.test(a[1])) { fs.appendFileSync(f + '.miradas', serie + '\n'); console.log('mWakefulness=' + (fs.existsSync(f + '.apagada') ? 'Asleep' : 'Awake') + '\nmCurrentFocus=Window{1 u0 ' + (fs.existsSync(f + '.frente') ? require('../../producto.json').idAndroid + '/app.dockit.launcher.Principal}' : 'com.otra/.Otra}') + '\nlisto'); }
// CUELGA no contesta nunca y RECHAZA no acepta la orden.
else if (a[0] === 'shell' && serie === 'CUELGA') setTimeout(function () { }, 20000);
else if (a[0] === 'shell' && serie === 'RECHAZA') { console.error('error: closed'); process.exit(1); }
// La pantalla: CEL es un celular, y muestra la app si existe '.frente'; los demás son tablets. Lo hecho queda en '.pantalla'.
else if (a[0] === 'shell' && /keyevent 22[34]/.test(a[1])) {
  if (/223/.test(a[1]) && leer('.lento')) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, +leer('.lento'));   // tarda en apagarla
  if (serie !== 'CEL' || !/^case/.test(a[1]) || (/223/.test(a[1]) && fs.existsSync(f + '.frente'))) { fs.appendFileSync(f + '.pantalla', serie + ' ' + /keyevent (\d+)/.exec(a[1])[1] + '\n'); console.log('hecho'); }
}
else if (a[0] === 'shell') fs.appendFileSync(f + '.shell', a.slice(1).join(' ') + '\n');
else if (a[0] === 'install') { fs.appendFileSync(f + '.instaladas', serie + '\n'); if (leer('.falla')) { console.error('adb: failed to install: Failure [' + leer('.falla') + ']'); process.exit(1); } fs.writeFileSync(f + '.app', String(JSON.parse(fs.readFileSync(a[2].replace(/apk$/, 'json'), 'utf8')).codigo)); console.log('Performing Streamed Install\nSuccess'); }
else if (a[0] === 'devices') console.log('List of devices attached\n' + fs.readFileSync(f, 'utf8'));
else if (a[0] === 'reverse' && a[1] === '--list') hechos().forEach(function (x) { if (x.indexOf(serie + ' ') === 0) console.log('UsbFfs ' + x.slice(serie.length + 1)); });
else if (a[0] === 'reverse') { if (serie === 'FALLA') { console.error('error: closed\n@dockit {"instalar":"9.9.9"}'); process.exit(1); } if (serie === 'NOPROPIO' && a[1] !== a[2]) { console.error('error: closed'); process.exit(1); } fs.appendFileSync(f + '.ordenes', serie + ' ' + a[1] + ' ' + a[2] + '\n'); fs.writeFileSync(tun, hechos().filter(function (x) { return x.indexOf(serie + ' ' + a[1] + ' ') !== 0; }).concat(serie + ' ' + a[1] + ' ' + a[2], '').join('\n')); }
