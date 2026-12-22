'use strict';
// Made For You contra un Spotify SIMULADO: autorización, listas, canciones, renovación y qué pasa cuando Spotify falla.
var http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
var T = require('./test-server'), M = require('./mocks/mock-mfy'), mfy = require('../server/modules/spotify/mfy');
var ENV, pass = 0, fail = 0, srv, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dockit-mfy-'));
function t(n, c) { if (c) { pass++; console.log('  OK   ' + n); } else { fail++; console.log('  FALLA ' + n); } }
function pedir(url, metodo, cab) {
  return new Promise(function (ok, no) {
    var r = http.request(url, { method: metodo || 'GET', headers: cab || {} }, function (p) { var b = ''; p.on('data', function (c) { b += c; }); p.on('end', function () { var j = null; try { j = JSON.parse(b); } catch (e) { /* no JSON */ } ok({ s: p.statusCode, b: b, j: j, h: p.headers }); }); });
    r.on('error', no); r.end();
  });
}
function api(p, metodo) { return pedir('http://127.0.0.1:' + T.guard(srv.port) + p, metodo, { 'X-Dockit': '1' }); }
function archivo(n) { try { return JSON.parse(fs.readFileSync(path.join(tmp, n), 'utf8')); } catch (e) { return null; } }
// Reinicia Dockit con los archivos cambiados: así se prueban vencimientos sin esperar.
async function reiniciar(cambiar) { srv.kill(); await new Promise(function (ok) { srv.child.on('exit', ok); }); if (cambiar) cambiar(); srv = await T.start(ENV); }
function espera(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
// Con listas guardadas, Dockit contesta enseguida y consulta por detrás: se espera a que termine.
async function listas() { var r = await api('/api/mfy'); await espera(400); r.despues = await api('/api/mfy'); r.nuevas = (archivo('mfy-listas.json') || {}).t > 1; return r; }
function editar(n, o) { var a = archivo(n); Object.assign(a, o); fs.writeFileSync(path.join(tmp, n), JSON.stringify(a)); }


(async function () {
  var m = await M.start(), puerto = await T.freePort(), r, u, st = m.st, vuelta = 'http://127.0.0.1:' + puerto;
  ENV = { DOCKIT_DATA_DIR: tmp, SPOTIFY_ACCOUNTS_BASE: m.url, SPOTIFY_API_BASE: m.url + '/v1', DOCKIT_MFY_BASE: m.url, DOCKIT_MFY_PUERTO: String(puerto) };
  async function conectar() { u = new URL((await api('/api/mfy/login')).h.location); return pedir(vuelta + '/login?code=bien&state=' + u.searchParams.get('state')); }
  try {
    srv = await T.start(ENV);
    console.log('Sin conectar');
    r = await api('/api/mfy'); t('apagado de fábrica: sin listas', r.s === 200 && r.j.items.length === 0 && st.secciones === 0);
    r = await api('/api/mfy/estado'); t('estado: sin conectar', r.j.conectado === false && r.j.vencida === false);
    t('el puerto de la vuelta está cerrado', await pedir(vuelta + '/login').then(function () { return false; }, function () { return true; }));

    console.log('Autorización');
    r = await api('/api/mfy/login'); u = new URL(r.h.location); var primero = u.searchParams.get('state');
    t('manda a Spotify con PKCE y el permiso mínimo', r.s === 302 && u.pathname === '/authorize' && u.searchParams.get('scope') === 'streaming' && u.searchParams.get('code_challenge_method') === 'S256' && u.searchParams.get('redirect_uri') === vuelta + '/login');
    r = await pedir(vuelta + '/login?code=bien&state=otro'); t('un state ajeno se rechaza', r.s === 400);
    r = await pedir(vuelta + '/otra'); t('la vuelta no atiende otra cosa', r.s === 404);
    r = await pedir(vuelta + '/login?code=bien&state=' + u.searchParams.get('state'), 'GET', { Host: 'evil.com' }); t('ni otro Host', r.s === 404);
    r = await Promise.all([api('/api/mfy/login'), api('/api/mfy/login')]); t('dos pedidos seguidos no chocan', r[0].s === 302 && r[1].s === 302);
    r = await pedir(vuelta + '/login?error=access_denied&state=' + new URL((await api('/api/mfy/login')).h.location).searchParams.get('state')); t('cancelar no conecta', r.s === 400 && (await api('/api/mfy/estado')).j.conectado === false);
    r = await pedir(vuelta + '/login?code=mal&state=' + primero); t('la primera pestaña sigue valiendo; un código inválido no conecta', r.s === 400 && /rechaz/.test(r.b) && (await api('/api/mfy/estado')).j.conectado === false);
    r = await conectar(); t('autorizar conecta', r.s === 200 && /Made For You conectado/.test(r.b));
    t('y cierra el puerto', await pedir(vuelta + '/login').then(function () { return false; }, function () { return true; }));

    console.log('Listas y canciones');
    r = await api('/api/mfy'); var l = r.j.items;
    t('junta las dos secciones, sin repetidas, inválidas ni DJ', l.length === 8 && l[0].name === 'Descubrimiento semanal' && !l.some(function (p) { return p.id === M.DJ || p.name === 'Repetida'; }));
    t('descripción sin HTML y tapas solo https', l[0].description === "Con Banda & más'" && l[0].images[0].width === 300 && l.filter(function (p) { return p.name === 'Sin tapa'; })[0].images.length === 0);
    t('pide en el idioma de Dockit', /^es-AR/.test(st.idioma));
    await api('/api/mfy'); t('la segunda vez sale de memoria', st.secciones === 2);
    r = await api('/api/mfy/playlist?id=' + M.id(1)); t('canciones de la playlist, sin podcasts', r.s === 200 && r.j.items.length === 30 && r.j.total === 30 && r.j.items[0].artists[0].name === 'Banda 1' && r.j.items[0].duration_ms === 180000);
    await api('/api/mfy/playlist?id=' + M.id(1)); t('también quedan en memoria', st.listas === 1);
    r = await api('/api/mfy/playlist?id=' + M.id(99)); t('solo las de esas listas', r.s === 404 && st.listas === 1);
    t('los tokens no salen por la API', !/MFY\d|R\d"/.test(JSON.stringify([(await api('/api/mfy')).j, (await api('/api/mfy/estado')).j])));

    console.log('Renovación');
    await reiniciar(function () { editar('mfy.json', { expires_at: 1 }); editar('mfy-listas.json', { t: 1 }); });
    r = await listas(); t('renueva el token vencido una sola vez y guarda el nuevo', r.nuevas && r.j.items.length === 8 && st.renueva === 1 && archivo('mfy.json').refresh_token === 'R2');
    await reiniciar(function () { editar('mfy.json', { access_token: 'viejo' }); editar('mfy-listas.json', { t: 1 }); });
    r = await listas(); t('un 401 también lo renueva', r.nuevas && st.renueva === 2);

    console.log('Cuando Spotify falla');
    var casos = [['cambio', /esperaba/], ['raro', /esperaba/], ['caido', /No se pudo consultar/], ['limite', /limitó/]];
    for (var i = 0; i < casos.length; i++) {
      st.modo = casos[i][0];
      await reiniciar(function () { editar('mfy-listas.json', { t: 1 }); });
      r = await listas(); u = await api('/api/mfy/estado');
      t(casos[i][0] + ': quedan las últimas guardadas y se avisa en la PC', r.s === 200 && !r.nuevas && r.despues.j.items.length === 8 && casos[i][1].test(u.j.error));
      r = await api('/api/mfy/playlist?id=' + M.id(1)); t(casos[i][0] + ': las canciones dan error, sin frenar a la Web API (429)', r.s === 502);
    }
    st.modo = ''; i = st.secciones; await api('/api/mfy'); t('no insiste enseguida', st.secciones === i);
    r = await api('/api/mfy/playlist?id=' + M.id(1)); await espera(1100);
    r = await api('/api/mfy/playlist?id=' + M.id(1)); t('las canciones vuelven apenas termina el límite', r.s === 200);
    st.mixesCaidos = true; await reiniciar(function () { editar('mfy-listas.json', { t: 1 }); });
    r = await listas(); t('si solo fallan los mixes, están las demás', r.nuevas && r.despues.j.items.length === 6); st.mixesCaidos = false;
    st.rechazar = true; await reiniciar(function () { editar('mfy.json', { expires_at: 1 }); editar('mfy-listas.json', { t: 1 }); });
    r = await listas(); u = await api('/api/mfy/estado');
    t('autorización vencida: lo guardado sigue y la PC pide volver a conectar', r.despues.j.items.length === 6 && u.j.vencida && !u.j.conectado && !archivo('mfy.json').refresh_token);
    st.rechazar = false; await conectar(); r = await api('/api/mfy'); t('volver a conectar la recupera', r.j.items.length === 8);
    await reiniciar(function () { fs.writeFileSync(path.join(tmp, 'mfy.json'), '{roto'); });
    r = await api('/api/mfy'); t('un archivo roto queda como sin conectar, sin listas', r.s === 200 && r.j.items.length === 0);

    console.log('Quitar');
    await conectar(); await api('/api/mfy'); r = await api('/api/mfy/logout', 'POST');
    t('quitar borra la autorización y las listas', r.s === 200 && !archivo('mfy.json') && !archivo('mfy-listas.json') && (await api('/api/mfy')).j.items.length === 0);
    st.demora = 500; r = conectar(); await espera(250); await api('/api/mfy/logout', 'POST'); r = await r; st.demora = 0;
    t('quitar mientras se autoriza la cancela', r.s === 400 && !archivo('mfy.json') && (await api('/api/mfy/estado')).j.conectado === false);
    await conectar(); await listas(); await reiniciar(function () { editar('mfy-listas.json', { t: 1 }); });
    st.demora = 500; st.mixesCaidos = true; await api('/api/mfy'); await espera(150); await api('/api/mfy/logout', 'POST'); await espera(700); st.demora = 0; st.mixesCaidos = false;
    t('y mientras se consultan las listas, no vuelven', !archivo('mfy-listas.json') && (await api('/api/mfy')).j.items.length === 0);
    await conectar(); await api('/api/auth/logout', 'POST'); t('desconectar Spotify también lo quita', !archivo('mfy.json') && (await api('/api/mfy/estado')).j.conectado === false);

    t('respuestas con otra forma no rompen', [null, {}, { data: null }, { data: { homeSections: { sections: 3 } } }].every(function (x) { return mfy.aPlaylists(x) === null && mfy.aCanciones(x) === null; }) && mfy.plano(null) === '');
  } catch (e) { fail++; console.log('  FALLA ' + e.stack); }
  if (srv) srv.kill();
  m.cerrar();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* queda en temporales */ }
  console.log('\n' + pass + ' OK, ' + fail + ' fallas');
  process.exit(fail ? 1 : 0);
})();
