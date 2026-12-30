'use strict';
// Pruebas de Discord contra uno SIMULADO (mismo protocolo IPC/RPC): el módulo server/modules/discord/rpc.js y, al final,
// el servidor con la configuración de /pc. No usa Discord real.
process.env.DOCKIT_LANG = 'es';
var http = require('http'), testSrv = require('./test-server');
var fs = require('fs'), os = require('os'), path = require('path');
var mockLib = require('./mocks/mock-discord'), create = require('../server/modules/discord/rpc').create;
var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dkdc-')), ipc = process.platform === 'win32' ? '\\\\.\\pipe\\dkdc-' + process.pid : path.join(tmp, 'ipc'), data = path.join(tmp, 'data');
if (process.platform !== 'win32') fs.mkdirSync(ipc);
var ID = '123456789012345678', SECRET = 'c'.repeat(32), pass = 0, fail = 0;
function t(n, c) { if (c) { pass++; console.log('  OK   ' + n); } else { fail++; console.log('  FALLA ' + n); } }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
async function until(fn, ms) { var t0 = Date.now(); while (Date.now() - t0 < (ms || 3000)) { if (fn()) return true; await sleep(30); } return false; }
async function rejects(p) { try { await p; return null; } catch (e) { return e; } }

function pedir(port, m, p, cuerpo) {
  return new Promise(function (ok, no) {
    var q = http.request({ host: '127.0.0.1', port: testSrv.guard(port), method: m, path: p, headers: { 'Content-Type': 'application/json', 'X-Dockit': '1' } }, function (res) {
      var b = ''; res.on('data', function (c) { b += c; }); res.on('end', function () { var j = null; try { j = JSON.parse(b); } catch (e) { /* no es JSON */ } ok({ s: res.statusCode, j: j, txt: b }); });
    });
    q.on('error', no); q.end(cuerpo ? JSON.stringify(cuerpo) : undefined);
  });
}
async function servidor() {
  var dir = path.join(tmp, 'srv'), mock = mockLib.start({ dir: ipc, apiPort: 4002, clientId: ID, secret: SECRET }), r, i;
  fs.mkdirSync(dir);
  await new Promise(function (ok) { mock.listen(ok); });
  var s = await testSrv.start({ DOCKIT_DATA_DIR: dir, DISCORD_API_BASE: 'http://127.0.0.1:4002', DISCORD_CDN_BASE: 'http://127.0.0.1:4002', DISCORD_IPC_DIR: ipc, DISCORD_RETRY_MS: '150' });
  function api(m, p, c) { return pedir(s.port, m, p, c); }
  async function hasta(estado) { for (i = 0; i < 60; i++) { r = await api('GET', '/api/discord'); if (r.j.state === estado) return true; await sleep(50); } return false; }
  try {
    r = await api('GET', '/api/discord'); t('de fábrica: sin configurar', r.j.state === 'not_configured' && !r.j.configured);
    r = await api('POST', '/api/discord/connect'); t('sin configurar no se puede autorizar', r.s === 400 && !!r.j.reason);
    r = await api('POST', '/api/config', { discord: { clientId: '123', clientSecret: SECRET } }); t('Client ID inválido: no se guarda', r.s === 400 && r.j.error === 'bad_discord_id');
    r = await api('POST', '/api/config', { discord: { clientId: ID, clientSecret: 'corta' } }); t('Client Secret inválido: no se guarda', r.s === 400 && r.j.error === 'bad_discord_secret');
    r = await api('POST', '/api/config', { discord: { clientId: ID, clientSecret: SECRET } });
    t('al guardar, la respuesta trae el Client ID y nunca la clave', r.s === 200 && r.j.discord.clientId === ID && r.txt.indexOf(SECRET) < 0);
    r = await api('GET', '/api/config'); t('la configuración tampoco la devuelve', r.j.discord.clientId === ID && r.txt.indexOf(SECRET) < 0);
    t('empieza a andar sin reiniciar', await hasta('needs_auth'));
    r = await api('POST', '/api/discord/connect'); t('autorizar responde enseguida', r.s === 202);
    t('autorizado: listo', await hasta('ready'));
    r = await api('POST', '/api/discord/voice', { mute: true }); t('silenciar desde la API', r.s === 200 && r.j.mute === true && mock.st.mute === true);
    mock.st.chan = { id: 'c1', name: 'Voz', guild_id: 'g1', voice_states: [mock.persona('21', 'Ana', { avatar: 'abc123' }), mock.persona('22', 'Bruno')] };
    for (i = 0; i < 100; i++) { r = await api('GET', '/api/discord?gente=1'); if (r.j.channel) break; await sleep(50); }
    t('las personas llegan solo a quien las pide', r.j.gente.length === 2 && (await api('GET', '/api/discord')).j.gente === undefined);
    r = await api('GET', '/api/discord?gente=1'); await sleep(200);
    var espera = api('GET', '/api/discord?gente=1&v=' + (await api('GET', '/api/discord?gente=1')).j.v), t0 = Date.now(); mock.evento('SPEAKING_START', { user_id: '22' });
    r = await espera; t('quien habla llega enseguida', r.j.gente[1].h === true && Date.now() - t0 < 1000);
    r = await api('POST', '/api/discord/persona', { id: '21', v: 40 }); t('volumen de una persona desde la API', r.s === 200 && r.j.gente[0].v === 40);
    t('volúmenes inválidos: se rechazan', (await api('POST', '/api/discord/persona', { id: '21', v: 201 })).s === 400 && (await api('POST', '/api/discord/persona', { id: '21' })).s === 400 && (await api('POST', '/api/discord/persona', { id: '21', ap: 1 })).s === 400);
    t('quien no está: 409', (await api('POST', '/api/discord/persona', { id: '9', v: 1 })).s === 409);
    r = await api('GET', '/api/discord/foto?id=21&h=abc123'); t('la foto la baja la PC', r.s === 200 && r.txt === 'foto de 21');
    t('solo las del canal', (await api('GET', '/api/discord/foto?id=9&h=abc123')).s === 404 && (await api('GET', '/api/discord/foto?id=21&h=otra')).s === 404 && (await api('GET', '/api/discord/foto?id=22&h=')).s === 404);
    r = await api('POST', '/api/discord/voice', { mute: 'si' }); t('un valor inválido se rechaza', r.s === 400);
    r = await api('POST', '/api/config', { idioma: 'es', mezclador: false }); r = await api('GET', '/api/discord'); t('otro cambio de configuración no corta la conexión', r.j.state === 'ready');
    await api('POST', '/api/config', { discord: { clientId: '999999999999999999', clientSecret: SECRET } });
    t('con otro Client ID no se usa la autorización anterior', await hasta('error') && r.j.authorized === false);
    await api('POST', '/api/config', { discord: { clientId: ID, clientSecret: SECRET } }); await hasta('ready');
    r = await api('POST', '/api/config', { discord: null });
    t('al quitarlo se borran la clave y la autorización', r.j.discord === null && !fs.existsSync(path.join(dir, 'discord.json')) && fs.readFileSync(path.join(dir, 'config.json'), 'utf8').indexOf(SECRET) < 0);
    r = await api('GET', '/api/discord'); t('y queda sin configurar', r.j.state === 'not_configured');
    var P = require('../server/modules/wifi/permisos');
    t('por WiFi se usa pero no se configura ni se autoriza', !P.negar('POST', '/api/discord/voice', {}) && !P.negar('POST', '/api/discord/persona', {}) && !P.negar('GET', '/api/discord/foto', {}) && !P.negar('GET', '/api/discord', {}) && !!P.negar('POST', '/api/discord/connect', {}) && !!P.negar('POST', '/api/config', {}));
  } finally { s.kill(); await new Promise(function (ok) { mock.close(ok); }); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* lo borra Windows */ } }
}

(async function () {
  console.log('Configuración');
  var nc = create({ dataDir: data });
  t('sin credenciales: not_configured y sin controles', nc.status().state === 'not_configured' && !nc.configured);
  t('sin credenciales: no se puede cambiar el micrófono', (await rejects(nc.setVoice({ mute: true }))).code === 'not_ready');
  t('sin credenciales: autorizar falla con mensaje claro', (await rejects(nc.authorize())).code === 'not_configured');
  nc.close();

  var mock = mockLib.start({ dir: ipc, apiPort: 4002, clientId: ID, secret: SECRET });
  var logs = [];
  var d = create({ clientId: ID, clientSecret: SECRET, ipcDir: ipc, dataDir: data, apiBase: 'http://127.0.0.1:4002', retryMs: 150, miraMs: 800, log: function (m) { logs.push(String(m)); } });
  var S = function () { return d.status(); };
  console.log('Conexión y autorización');
  t('Discord cerrado: estado discord_closed', await until(function () { return S().state === 'discord_closed'; }));
  t('sin Discord no hay controles ni estado inventado', S().mute === null && S().deaf === null);
  await new Promise(function (ok) { mock.listen(ok); });
  t('al abrir Discord se detecta solo y pide autorización', await until(function () { return S().state === 'needs_auth'; }, 4000));
  t('el usuario sale del READY de Discord', S().user === 'Tester D');
  await d.authorize();
  t('tras autorizar: ready con estado real (mic activo, sonido activo)', S().state === 'ready' && S().mute === false && S().deaf === false);
  t('el flujo OAuth2 usó el endpoint de Discord (código → token)', mock.st.authorizeCalls === 1 && !!mock.st.valid);
  t('tokens guardados solo en la carpeta de datos de la PC', fs.existsSync(path.join(data, 'discord.json')));
  if (process.platform !== 'win32') t('archivo de tokens solo legible por el usuario (0600)', (fs.statSync(path.join(data, 'discord.json')).mode & 0o777) === 0o600);
  t('el estado público nunca expone tokens ni secretos', !/DT\d|RT1|access_token|refresh_token|ccccc/.test(JSON.stringify(S())));

  console.log('Mute y deafen (confirmados por Discord)');
  var r = await d.setVoice({ mute: true }); t('mutear: confirmado por Discord', r.mute === true && mock.st.mute === true);
  r = await d.setVoice({ mute: false }); t('activar micrófono: confirmado', r.mute === false && mock.st.mute === false);
  r = await d.setVoice({ deaf: true }); t('ensordecer: confirmado (Discord también mutea)', r.deaf === true && mock.st.deaf === true && r.mute === true);
  r = await d.setVoice({ mute: false, deaf: false }); t('quitar ensordecimiento y mute juntos', r.deaf === false && r.mute === false);
  t('parche vacío o inválido rechazado', (await rejects(d.setVoice({}))).code === 'bad_request' && (await rejects(d.setVoice({ mute: 'si' }))).code === 'bad_request');
  mock.st.stubborn = true;
  var e = await rejects(d.setVoice({ mute: true }));
  t('si Discord no aplica el cambio: not_confirmed (no se da por hecho)', e && e.code === 'not_confirmed' && S().mute === false);
  mock.st.stubborn = false;

  console.log('Salir del canal');
  var chan0 = mock.st.chan;
  mock.st.chan = chan0 || { id: 'c9', name: 'General', guild_id: null, voice_states: [] };
  mock.st.stubborn = true;
  e = await rejects(d.leaveChannel());
  t('salir: si Discord sigue en el canal, not_confirmed', e && e.code === 'not_confirmed');
  mock.st.stubborn = false;
  r = await d.leaveChannel();
  t('salir: SELECT_VOICE_CHANNEL null deja el estado sin canal', r && r.channel === null && mock.st.chan === null);
  mock.st.chan = chan0;

  console.log('Sincronización con cambios hechos en Discord');
  mock.userChange(true, false); t('evento con datos: la interfaz refleja el mute al instante', await until(function () { return S().mute === true; }, 1000));
  mock.st.eventFields = false; mock.userChange(false, true);
  t('evento sin datos: se vuelve a consultar GET_VOICE_SETTINGS', await until(function () { return S().deaf === true && S().mute === false; }, 1500));
  mock.st.eventFields = true; mock.userChange(false, false); await until(function () { return S().deaf === false; }, 1000);
  mock.st.noSubscribe = true; mock.kick(); await until(function () { return S().state === 'ready'; }, 3000); await sleep(100);
  mock.st.userMuteSilent = true; mock.st.mute = true;
  t('sin suscripción a eventos: la consulta periódica mantiene el estado', await until(function () { return S().mute === true; }, 4000));
  mock.st.noSubscribe = false; mock.userChange(false, false);

  console.log('Personas del canal');
  var E = mock.evento, P = mock.persona, gente = function () { return d.status(true).gente; }, uno = function (id) { return gente().filter(function (p) { return p.id === id; })[0]; };
  mock.st.chan = { id: 'c7', name: 'Charla', guild_id: 'g1', voice_states: [P('1', 'Tester D'), P('21', 'Ana', { nick: 'Anita', avatar: 'abc123' }), P('22', 'Bruno', { mic: true, volume: 130 })] };
  t('sin pedirlas, el estado no trae personas ni se suscribe', await until(function () { return S().channel && S().channel.id === 'c7'; }, 5000) && S().gente === undefined && !mock.st.subs.length);
  t('los demás del canal, sin uno mismo, con apodo, foto, micrófono y volumen', gente().length === 2 && JSON.stringify(gente()[0]) === JSON.stringify({ id: '21', n: 'Anita', f: 'abc123', mic: false, ap: false, v: 100, h: false }) && uno('22').mic && uno('22').v === 130);
  t('al mirarlas se suscribe a los cinco eventos de ese canal', await until(function () { return mock.st.subs.length === 5 && mock.st.subs.every(function (x) { return /:c7$/.test(x); }); }, 1000));
  await sleep(100);
  E('SPEAKING_START', { user_id: '21' }); t('habla', await until(function () { return uno('21').h; }, 500));
  E('SPEAKING_STOP', { user_id: '21' }); t('deja de hablar', await until(function () { return !uno('21').h; }, 500));
  mock.st.chan.voice_states.splice(1, 0, P('23', 'Cami')); E('VOICE_STATE_CREATE', P('23', 'Cami'));
  t('quien entra va al final: los demás no se mueven', await until(function () { return gente().map(function (p) { return p.id; }).join() === '21,22,23'; }, 500));
  E('VOICE_STATE_UPDATE', P('21', 'Ana', { mic: true })); t('apaga el micrófono', await until(function () { return uno('21').mic; }, 500));
  mock.st.chan.voice_states = mock.st.chan.voice_states.filter(function (x) { return x.user.id !== '22'; }); E('VOICE_STATE_DELETE', { user: { id: '22' } });
  t('quien sale se va', await until(function () { return !uno('22'); }, 500));
  r = await d.setPersona('21', { v: 170, ap: true }); t('volumen y silencio, confirmados por Discord', r.gente[0].v === 170 && r.gente[0].ap && mock.st.chan.voice_states.some(function (x) { return x.user.id === '21' && x.volume === 170 && x.mute; }));
  t('de alguien que no está: no se manda nada', (await rejects(d.setPersona('99', { v: 50 }))).code === 'no_persona' && mock.st.persona === 1);
  mock.st.chan = { id: 'c8', name: 'Otra', guild_id: 'g1', voice_states: [P('31', 'Dante')] };
  t('al cambiar de canal se renuevan los eventos y las personas', await until(function () { return gente().length === 1 && !!uno('31') && mock.st.subs.length === 5 && mock.st.subs.every(function (x) { return /:c8$/.test(x); }); }, 5000));
  t('si nadie las mira, deja de escuchar', await until(function () { return !mock.st.subs.length; }, 2500));
  mock.st.noGente = true;
  t('sin eventos, la lista del canal igual llega', gente().length === 1); await sleep(100);
  t('y Discord sigue listo', S().state === 'ready');
  mock.st.noGente = false; mock.st.chan = chan0;

  console.log('Reconexión');
  var before = mock.st.authorizeCalls; mock.kick();
  t('si Discord se reinicia: pasa a discord_closed', await until(function () { return S().state === 'discord_closed' || S().state === 'connecting'; }, 1000));
  t('reconecta sola con el token guardado (sin volver a autorizar)', await until(function () { return S().state === 'ready'; }, 4000) && mock.st.authorizeCalls === before);
  await new Promise(function (ok) { mock.stopListening(ok); });
  t('Discord cerrado de verdad: discord_closed y sin controles', await until(function () { return S().state === 'discord_closed'; }, 2000) && S().mute === null);
  await new Promise(function (ok) { mock.startListening(ok); });
  t('al volver a abrir Discord reconecta', await until(function () { return S().state === 'ready'; }, 4000));
  mock.expireToken(); var rf = mock.st.refreshCalls; mock.kick();
  t('token vencido: se renueva con el refresh token y sigue', await until(function () { return S().state === 'ready' && mock.st.refreshCalls > rf; }, 5000));

  console.log('Errores de autorización');
  mock.st.scopes = ['rpc', 'rpc.voice.read']; mock.kick();
  t('permiso faltante: scope_error con la lista exacta', await until(function () { return S().state === 'scope_error'; }, 4000) && S().missing_scopes.join() === 'rpc.voice.write');
  t('con permiso faltante no se puede operar', (await rejects(d.setVoice({ mute: true }))).code === 'not_ready' && S().mute === null);
  mock.st.scopes = ['rpc', 'rpc.voice.read', 'rpc.voice.write']; d.disconnect();
  t('desconectar borra los tokens', !fs.existsSync(path.join(data, 'discord.json')) && S().authorized === false);
  t('tras desconectar vuelve a pedir autorización', S().state === 'needs_auth');
  mock.st.denyAuthorize = 'User declined / app not approved for scope rpc.voice.write';
  await d.authorize();
  t('Discord rechaza la autorización: auth_error con su mensaje', S().state === 'auth_error' && /declined/.test(S().detail) && /5000/.test(S().detail));
  mock.st.denyAuthorize = 'OAuth2 Error: invalid_request: Missing "redirect_uri" in request.'; await d.authorize();
  t('falta la dirección de vuelta en la app de Discord: dice cuál agregar', S().state === 'auth_error' && S().detail.indexOf('http://127.0.0.1') > 0 && /Redirects/.test(S().detail));
  mock.st.denyAuthorize = null; await d.authorize();
  t('reintentar tras aceptar: ready', S().state === 'ready');

  console.log('Soundboard: descarte persistente por canal');
  mock.st.chan = { id: 'c1', guild_id: 'g1', name: 'Voz Uno', voice_states: [] };
  mock.st.sounds = [{ sound_id: '501', name: 'Uno', guild_id: '0' }, { sound_id: '502', name: 'Dos', guild_id: 'g1' }];
  mock.kick();
  t('soundboard: canal de voz con dos sonidos', await until(function () { var s = S(); return s.state === 'ready' && s.channel && s.channel.name === 'Voz Uno'; }, 6000));
  var sbl = await d.soundboard();
  t('soundboard: lista los sonidos del canal', sbl.sounds.length === 2);
  mock.st.playFail = { code: 4000, message: 'Unknown sound 501' };
  var pe = await rejects(d.playSound('501'));
  t('sonido inutilizable en todas las variantes: sound_unusable', !!pe && pe.code === 'sound_unusable' && pe.message === 'No disponible en este canal');
  var df1 = path.join(data, 'discord-sounds.json'), jd = null;
  try { jd = JSON.parse(fs.readFileSync(df1, 'utf8')); } catch (e) { jd = null; }
  t('el descarte queda guardado en disco', !!jd && typeof jd['c1|501'] === 'number');
  t('cfg.log corto al descartar', logs.some(function (l) { return l.indexOf('501') >= 0 && l.length < 80; }));
  sbl = await d.soundboard();
  t('el sonido descartado ya no aparece en la lista', sbl.sounds.length === 1 && sbl.sounds[0].id === '502');
  mock.st.playFail = { code: 4006, message: 'Not authenticated or invalid access token.' };
  var re = await rejects(d.playSound('502'));
  t('otro error se propaga sin descartar', !!re && re.code === 'rpc_4006' && !JSON.parse(fs.readFileSync(df1, 'utf8'))['c1|502']);
  mock.st.playFail = null; mock.st.hangPlay = true;
  var te = await rejects(d.playSound('502'));
  t('timeout: se propaga y no escribe nada', !!te && te.code === 'timeout' && !JSON.parse(fs.readFileSync(df1, 'utf8'))['c1|502']);
  mock.st.hangPlay = false;

  console.log('Soundboard: reinicio y cambio de canal');
  d.close();
  var d3 = create({ clientId: ID, clientSecret: SECRET, ipcDir: ipc, dataDir: data, apiBase: 'http://127.0.0.1:4002', retryMs: 150, log: function () { } });
  var S3 = function () { return d3.status(); };
  t('tras reiniciar: reconecta con el token guardado', await until(function () { return S3().state === 'ready'; }, 6000));
  var s3 = await d3.soundboard();
  t('tras reiniciar: el descarte del canal sigue vigente', s3.sounds.length === 1 && s3.sounds[0].id === '502');
  mock.st.chan = { id: 'c2', guild_id: 'g1', name: 'Voz Dos', voice_states: [] };
  mock.kick();
  t('otro canal: entra al nuevo canal', await until(function () { var s = S3(); return s.state === 'ready' && s.channel && s.channel.name === 'Voz Dos'; }, 6000));
  s3 = await d3.soundboard();
  t('otro canal: el sonido descartado vuelve a aparecer', s3.sounds.length === 2);
  mock.st.chan = { id: 'c1', guild_id: 'g1', name: 'Voz Uno', voice_states: [] };
  mock.kick();
  t('al volver al canal: entra de nuevo', await until(function () { var s = S3(); return s.state === 'ready' && s.channel && s.channel.name === 'Voz Uno'; }, 6000));
  s3 = await d3.soundboard();
  t('al volver al canal: el sonido sigue descartado', s3.sounds.length === 1 && s3.sounds[0].id === '502');
  d3.close();

  console.log('Soundboard: tope de entradas');
  var data4 = path.join(tmp, 'data4'), seed = {}, si;
  fs.mkdirSync(data4);
  for (si = 1; si <= 2005; si++) seed['zz' + si + '|y'] = si;
  fs.writeFileSync(path.join(data4, 'discord-sounds.json'), JSON.stringify(seed));
  var d4 = create({ clientId: ID, clientSecret: SECRET, ipcDir: ipc, dataDir: data4, apiBase: 'http://127.0.0.1:4002', retryMs: 150, log: function () { } });
  d4.status();
  t('tope: el módulo nuevo pide autorización', await until(function () { return d4.status().state === 'needs_auth'; }, 5000));
  await d4.authorize();
  t('tope: listo y en el canal', await until(function () { var s = d4.status(); return s.state === 'ready' && !!s.channel; }, 5000));
  mock.st.playFail = { code: 4000, message: 'Unknown sound 501' };
  var pe4 = await rejects(d4.playSound('501'));
  t('tope: se descarta otro sonido', !!pe4 && pe4.code === 'sound_unusable');
  mock.st.playFail = null;
  var j4 = JSON.parse(fs.readFileSync(path.join(data4, 'discord-sounds.json'), 'utf8')), k4 = Object.keys(j4), old4 = 0;
  k4.forEach(function (k) { if (/^zz[1-6]\|y$/.test(k)) old4++; });
  t('tope de 2000: se descartan las entradas más viejas', k4.length === 2000 && old4 === 0 && !!j4['zz7|y'] && !!j4['c1|501']);
  d4.close();

  await new Promise(function (ok) { mock.close(ok); });

  console.log('Client ID incorrecto');
  var mock2 = mockLib.start({ dir: ipc, apiPort: 4002, clientId: '999999999999999999', secret: SECRET });
  await new Promise(function (ok) { mock2.listen(ok); });
  var d2 = create({ clientId: ID, clientSecret: SECRET, ipcDir: ipc, dataDir: path.join(tmp, 'data2'), apiBase: 'http://127.0.0.1:4002', retryMs: 150 });
  d2.status(); t('Discord rechaza el handshake: estado error con el motivo', await until(function () { return d2.status().state === 'error'; }, 4000) && /no reconoce el Client ID/.test(d2.status().detail));
  d2.close(); await new Promise(function (ok) { mock2.close(ok); });

  console.log('Cortes durante el saludo');
  var mock5 = mockLib.start({ dir: ipc, apiPort: 4002, clientId: ID, secret: SECRET });
  await new Promise(function (ok) { mock5.listen(ok); });
  mock5.st.cortar = true;
  var d5 = create({ clientId: ID, clientSecret: SECRET, ipcDir: ipc, dataDir: path.join(tmp, 'data5'), apiBase: 'http://127.0.0.1:4002', retryMs: 100, handshakeMs: 500 });
  d5.status(); await until(function () { return mock5.st.saludos >= 2; }); mock5.st.cortar = false;
  t('si se corta a mitad del saludo, reintenta sola', await until(function () { return d5.status().state === 'needs_auth'; }));
  var saludos = mock5.st.saludos; await sleep(900);
  t('el plazo del saludo cortado no toca la conexión nueva', d5.status().state === 'needs_auth' && mock5.st.saludos === saludos);
  await Promise.all([d5.authorize(), d5.authorize()]);
  t('un doble toque en Autorizar pide un solo aviso', d5.status().state === 'ready' && mock5.st.authorizeCalls === 1);
  d5.close(); await new Promise(function (ok) { mock5.close(ok); });

  console.log('Con el servidor: configuración desde /pc');
  await servidor();
  console.log('\n' + pass + ' correctas, ' + fail + ' con fallas'); process.exit(fail ? 1 : 0);
})();
