'use strict';
// Pruebas del widget de fotos: la configuración y las imágenes, con el servidor. La limpieza es la misma de las notas (test-notas.js).
var fs = require('fs'), os = require('os'), path = require('path');
var Q = require('../web/nucleo/cuadricula'), permisos = require('../server/modules/wifi/permisos'), testSrv = require('./test-server'), ok = 0, mal = 0;
function t(n, c, d) { if (c) { ok++; console.log('  OK   ' + n); } else { mal++; console.log('  FALLA ' + n + (d ? ': ' + d : '')); } }

async function servidor() {
  var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dockit-fotos-')), dir = path.join(tmp, 'fotos'), arch = path.join(tmp, 'config.json'), JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]), base, s, r, a, b, v, i;
  async function abrir() { s = await testSrv.start({ DOCKIT_DATA_DIR: tmp, DOCKIT_MIXER_HELPER: path.join(__dirname, 'mocks', 'mock-mixer.js') }); base = 'http://127.0.0.1:' + testSrv.guard(s.port); }
  async function poner(f) { var x = await fetch(base + '/api/config', { method: 'POST', headers: { 'X-Dockit': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ interfaz: { fotos: f } }) }); return { s: x.status, j: await x.json() }; }
  async function subir(c) { var x = await fetch(base + '/api/fotos/imagen', { method: 'POST', headers: { 'X-Dockit': '1' }, body: c }); return { s: x.status, j: await x.json() }; }
  async function interfaz() { return (await fetch(base + '/api/interfaz')).json(); }
  function foto(n, x) { return { i: n, x: x === undefined ? 50 : x, y: 50 }; }
  function envejecer() { fs.readdirSync(dir).forEach(function (f) { fs.utimesSync(path.join(dir, f), 1e9, 1e9); }); }
  try {
    fs.writeFileSync(arch, JSON.stringify({ interfaz: { tema: 'rosa', pomodoro: { foco: 50, corto: 10, rondas: 2 } } }));
    await abrir();
    r = await interfaz(); v = r.v; t('una configuración de antes sigue valiendo, sin fotos', r.tema === 'rosa' && r.pomodoro.foco === 50 && JSON.stringify(r.fotos) === '{"l":[],"forma":"cuadro","cada":300}', JSON.stringify(r.fotos));
    r = await subir(Buffer.from('<svg onload=alert(1)>')); t('subir algo que no es JPEG → 400', r.s === 400 && r.j.reason);
    r = await subir(Buffer.concat([JPG, Buffer.alloc(3200000)])); t('más de 3 MB → 400', r.s === 400);
    a = (await subir(JPG)).j.img; b = (await subir(Buffer.concat([JPG, JPG]))).j.img; t('subir', /^[a-f0-9]{16}$/.test(a) && a !== b && (await subir(JPG)).j.img === a);
    r = await fetch(base + '/api/fotos/imagen?h=' + a); t('se sirve como JPEG y queda en el dispositivo', r.status === 200 && r.headers.get('content-type') === 'image/jpeg' && /immutable/.test(r.headers.get('cache-control')) && Buffer.from(await r.arrayBuffer()).equals(JPG));
    r = await fetch(base + '/api/fotos/imagen?h=' + encodeURIComponent('../config')); t('no se sale de su carpeta', r.status === 404); await r.text();
    r = await poner({ l: [foto(b, 0), Object.assign(foto(a), { de: 'más' })], forma: 'galleta', cada: 86400, otro: 1 });
    t('la lista se guarda con lo justo, en su orden', r.s === 200 && JSON.stringify(r.j.interfaz.fotos) === JSON.stringify({ l: [foto(b, 0), foto(a)], forma: 'galleta', cada: 86400 }), JSON.stringify(r.j.interfaz && r.j.interfaz.fotos));
    r = await interfaz(); t('y los dispositivos se enteran solos', r.v !== v && r.fotos.l.length === 2);
    for (i of [null, { l: [foto(a)] }, { l: [foto(a), foto(a)], forma: 'cuadro', cada: 300 }, { l: [foto('../x')], forma: 'cuadro', cada: 300 }, { l: [foto(a, 101)], forma: 'cuadro', cada: 300 }, { l: [foto(a, 1.5)], forma: 'cuadro', cada: 300 }, { l: [], forma: 'rombo', cada: 300 }, { l: [], forma: 'cuadro', cada: 1 }]) { r = await poner(i); if (r.s !== 400) break; }
    t('repetidas, fuera de rango o mal armadas → 400', r.s === 400, JSON.stringify(i));
    v = []; for (i = 0; i < 21; i++) v.push(foto((await subir(Buffer.concat([JPG, Buffer.from([i])]))).j.img));
    r = await poner({ l: v.slice(0, 20), forma: 'cuadro', cada: 30 }); t('hasta 20', r.s === 200 && r.j.interfaz.fotos.l.length === 20 && (await poner({ l: v, forma: 'cuadro', cada: 30 })).s === 400);
    r = await poner({ l: [foto('0123456789abcdef'), foto(a)], forma: 'cuadro', cada: 300 }); t('una que ya no está en el disco no vuelve', r.s === 200 && r.j.interfaz.fotos.l.length === 1 && r.j.interfaz.fotos.l[0].i === a);
    await poner({ l: [foto(a)], forma: 'cuadro', cada: 300 }); s.kill(); envejecer(); await abrir();
    t('al abrir se borran las que ya no se usan, y las demás quedan', fs.readdirSync(dir).join() === a + '.jpg' && (await interfaz()).fotos.l[0].i === a);
    s.kill(); fs.writeFileSync(arch, '{roto "i": "' + a + '"'); await abrir(); await poner({ l: [], forma: 'cuadro', cada: 300 }); s.kill(); envejecer(); await abrir();
    t('con la configuración rota no se pierde ninguna', fs.existsSync(path.join(dir, a + '.jpg')) && fs.existsSync(arch + '.roto'));
    t('por WiFi se ven, pero no se suben ni se cambian', !permisos.negar('GET', '/api/fotos/imagen', {}) && !!permisos.negar('POST', '/api/fotos/imagen', {}) && !!permisos.negar('POST', '/api/config', {}));
  } finally { if (s) s.kill(); setTimeout(function () { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* lo borra Windows */ } }, 300); }
}
(async function () {
  console.log('Fotos');
  t('los mismos tres tamaños en la tablet y en el celular', JSON.stringify(Q.tamanos('fotos')) === JSON.stringify(Q.tamanos('fotos', Q.CEL)) && JSON.stringify(Q.tamanos('fotos')) === '{"m":[2,2],"a":[2,4],"v":[3,2]}');
  await servidor();
  console.log('\n' + ok + ' OK, ' + mal + ' fallas');
  setTimeout(function () { process.exit(mal ? 1 : 0); }, 400);
})().catch(function (e) { console.error(e); process.exit(1); });
