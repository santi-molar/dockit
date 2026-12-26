'use strict';
// Pruebas del control remoto (server/ws.js y server/modules/control), con el ayudante simulado: no mueven el mouse de la PC.
var fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), crypto = require('crypto');
var testSrv = require('./test-server'), P = 0, pass = 0, fail = 0;
var DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dk-ctl-')), ANOTADO = path.join(DIR, 'ordenes.txt');
function t(n, c) { if (c) { pass++; console.log('  OK   ' + n); } else { fail++; console.log('  FALLA ' + n); } }
function sleep(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
function ordenes() { try { return fs.readFileSync(ANOTADO, 'utf8').trim().split('\n').map(function (l) { return l.replace(/^\d+ /, ''); }); } catch (e) { return []; } }
async function hasta(fn) { for (var i = 0; i < 60; i++) { if (fn()) return true; await sleep(50); } return false; }
function trama(txt, op) {
  var d = Buffer.from(txt), m = crypto.randomBytes(4), c = d.length < 126 ? Buffer.from([0x80 | (op || 1), 0x80 | d.length]) : Buffer.from([0x80 | (op || 1), 0x80 | 126, d.length >> 8, d.length & 255]);
  return Buffer.concat([c, m, d.map(function (x, i) { return x ^ m[i & 3]; })]);
}
// Abre un canal: { estado, textos, codigo (de cierre), mandar, s }.
function abrir(ruta, h) {
  testSrv.guard(P);
  return new Promise(function (ok) {
    var s = net.connect(P, '127.0.0.1'), b = Buffer.alloc(0), w = { estado: 0, textos: [], codigo: 0, cortado: false, s: s, mandar: function (x, op) { s.write(trama(x, op)); } };
    var cab = Object.assign({ Host: '127.0.0.1:' + P, Origin: 'http://127.0.0.1:' + P, Upgrade: 'websocket', Connection: 'Upgrade', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==' }, h);
    s.write('GET ' + ruta + ' HTTP/1.1\r\n' + Object.keys(cab).filter(function (k) { return cab[k]; }).map(function (k) { return k + ': ' + cab[k] + '\r\n'; }).join('') + '\r\n');
    s.on('error', function () { /* cortada */ });
    s.on('close', function () { w.cortado = true; ok(w); });
    s.on('data', function (d) {
      var i, n;
      b = Buffer.concat([b, d]);
      if (!w.estado) {
        i = b.indexOf('\r\n\r\n');
        if (i < 0) return;
        w.cabeza = b.subarray(0, i).toString(); w.estado = +w.cabeza.split(' ')[1]; b = b.subarray(i + 4);
        setTimeout(ok, 20, w);
      }
      while (w.estado === 101 && b.length >= 2 && b.length >= 2 + (n = b[1])) {
        if ((b[0] & 15) === 8) w.codigo = b.readUInt16BE(2); else w.textos.push(b.subarray(2, 2 + n).toString());
        b = b.subarray(2 + n);
      }
    });
  });
}

(async function () {
  var S = await testSrv.start({ DOCKIT_DATA_DIR: DIR, DOCKIT_MOCK_CONTROL: ANOTADO }), a, b, l, i, f;
  P = S.port;
  try {
    console.log('Control remoto');
    l = [['otra página web', '/api/control', { Origin: 'https://ejemplo.com' }], ['sin origen', '/api/control', { Origin: '' }], ['otro host', '/api/control', { Host: 'ejemplo.com' }], ['otra ruta', '/api/meta', {}], ['una ruta rara', '/toString', {}], ['sin clave', '/api/control', { 'Sec-WebSocket-Key': '' }]];
    for (i = 0, f = []; i < l.length; i++) if ((await abrir(l[i][1], l[i][2])).estado !== 403) f.push(l[i][0]);
    t('no abre desde otra página, sin origen, con otro host ni en otra ruta' + (f.length ? ': ' + f.join(', ') : ''), !f.length);
    t('y no llegó a abrir el ayudante', !ordenes().length);
    a = await abrir('/api/control');
    t('abre desde la interfaz', a.estado === 101 && /s3pPLMBiTxaQ9kYGzzhZRbK\+xOo=/.test(a.cabeza));
    await sleep(600);   // el simulador arranca
    a.mandar('p,123.4');
    ['m,3,-2', 'r,-120', 'b,i,1', 'b,i,0', 'b,d,1', 'b,d,0'].forEach(function (x) { a.mandar(x); });
    t('las órdenes llegan en orden', await hasta(function () { return ordenes().length >= 6; }) && ordenes().join('|') === 'm 3 -2|r -120|b i 1|b i 0|b d 1|b d 0');
    t('avisa cuando está lista y la marca de tiempo vuelve igual', a.textos.join('|') === 'l|p,123.4');
    i = ordenes().length;
    ['m,1', 'm,a,b', 'm,1.5,2', 'm,99999,0', 'm,1,2\nb i 1', 'b,z,1', 'b,i,2', 'r,', 'k,13', '', 'm,NaN,1'].forEach(function (x) { a.mandar(x); });
    a.mandar('m,7,7');
    await hasta(function () { return ordenes().slice(-1)[0] === 'm 7 7'; });
    l = ordenes().slice(i);
    t('lo inválido se ignora: ' + l.join('|'), l.filter(function (x) { return x !== 'r 0'; }).join('|') === 'm 7 7');
    i = ordenes().length;
    ['k,ctrl,c', 'k,win,shift,s', 'k,f4,alt', 'k,retroceso', 'e,Hola, ñandú 👍', 'e,uno\ndos\t', 'e,\u0007'].forEach(function (x) { a.mandar(x); });
    a.mandar('m,8,8');
    await hasta(function () { return ordenes().slice(-1)[0] === 'm 8 8'; });
    l = ordenes().slice(i, -1).map(function (x) { return x.charAt(0) === 'u' ? 'u ' + x.slice(2).match(/.{4}/g).map(function (h) { return String.fromCharCode(parseInt(h, 16)); }).join('') : x; });
    t('teclas y texto: ' + l.join('|'), l.join('|') === 't 17 67|t 16 91 83|t 18 115|t 8|u Hola, ñandú 👍|u uno|t 13|u dos|t 9');
    i = ordenes().length;
    ['k,ctrl', 'k,a,b', 'k,ctrl,ctrl,c', 'k,toString', 'k', 'e', 'e,'].forEach(function (x) { a.mandar(x); });
    a.mandar('m,9,9');
    await hasta(function () { return ordenes().slice(-1)[0] === 'm 9 9'; });
    t('combinaciones incompletas o desconocidas se ignoran', ordenes().slice(i).join('|') === 'm 9 9');
    a.mandar('b,i,1');
    b = await abrir('/api/control');
    t('un dispositivo a la vez: el primero se corta y se le avisa', b.estado === 101 && a.codigo === 4001);
    b.mandar('m,1,1');
    await hasta(function () { return ordenes().slice(-1)[0] === 'm 1 1'; });
    t('y lo que tenía apretado se suelta', ordenes().slice(-3).join('|') === 'b i 1|x|m 1 1');
    b.mandar('b,i,1');
    await sleep(100);
    b.s.destroy();
    t('si se corta la conexión, suelta los botones', await hasta(function () { return ordenes().slice(-1)[0] === 'x'; }));
    a = await abrir('/api/control'); a.mandar('b,i,1');
    for (i = 0; i < 6; i++) { await sleep(500); a.mandar('p,1'); }
    t('mientras late, sigue abierto', !a.cortado);
    await sleep(5400);
    t('si se calla sin cerrar (sin señal), se corta y suelta el botón', a.cortado && ordenes().slice(-1)[0] === 'x');
    a = await abrir('/api/control');
    a.mandar(new Array(2000).join('x'));
    t('un mensaje enorme cierra el canal', await hasta(function () { return a.codigo === 1009; }));
    a = await abrir('/api/control');
    a.s.write(Buffer.from([0x81, 1, 65]));
    t('uno sin máscara, también', await hasta(function () { return a.codigo === 1002; }));
    a = await abrir('/api/control');
    l = Buffer.concat([trama('m,5,5'), trama('hola', 9), trama('m,6,6')]);
    a.s.write(l.subarray(0, 4)); await sleep(60); a.s.write(l.subarray(4, 20)); await sleep(60); a.s.write(l.subarray(20));
    t('los mensajes pueden llegar partidos o pegados', await hasta(function () { return ordenes().slice(-2).join('|') === 'm 5 5|m 6 6'; }));
  } catch (e) { t('sin errores: ' + e.stack, false); }
  S.kill();
  console.log('\n' + pass + ' OK, ' + fail + ' fallas');
  setTimeout(function () { process.exit(fail ? 1 : 0); }, 100);
})();
