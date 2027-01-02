'use strict';
// Discord RPC por IPC (named pipe en Windows) — módulo aislado: no toca Spotify ni el resto del servidor.
// Protocolo según https://docs.discord.com/developers/topics/rpc :
//   marco = [opcode int32 LE][largo int32 LE][JSON]; HANDSHAKE {v:1, client_id} -> READY; AUTHORIZE -> code -> /oauth2/token
//   -> AUTHENTICATE; GET_VOICE_SETTINGS / SET_VOICE_SETTINGS {mute, deaf}; SUBSCRIBE VOICE_SETTINGS_UPDATE.
// Las personas del canal salen de los voice_states de GET_SELECTED_VOICE_CHANNEL y, solo mientras alguien las mira, de los eventos
// DE_GENTE; su volumen, para uno solo, se cambia con SET_USER_VOICE_SETTINGS.
// Estados: not_configured | discord_closed | connecting | needs_auth | authorizing | scope_error | auth_error | error | ready
// Nunca se simula un estado: mute/deaf salen siempre de Discord (GET_VOICE_SETTINGS o el evento de actualización).
var TX = require('../../idioma'), plataforma = require('../../plataforma');
var net = require('net'), fs = require('fs'), path = require('path');
var OP = { HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 };
var DE_GENTE = ['VOICE_STATE_CREATE', 'VOICE_STATE_UPDATE', 'VOICE_STATE_DELETE', 'SPEAKING_START', 'SPEAKING_STOP'];
var SCOPES = ['rpc', 'rpc.voice.read', 'rpc.voice.write'];

function coded(code, msg, extra) { var e = new Error(msg || code); e.code = code; if (extra) e.extra = extra; return e; }

// Canal de voz para la tarjeta. Quiénes están va aparte (gente), solo para quien los muestra.
function shapeChannel(c, guildNames) {
  return { id: c.id ? String(c.id) : null, name: String(c.name || '?'), guild: (guildNames && c.guild_id && guildNames[c.guild_id]) || null };
}

// Una persona del canal. mic: con el micrófono apagado (por ella o por el servidor); ap: silenciada solo para uno.
function persona(x) {
  var u = (x && x.user) || {}, v = (x && x.voice_state) || {}, n = Math.round(x && x.volume);
  if (!u.id) return null;
  return { id: String(u.id), n: String(x.nick || u.global_name || u.username || '?'), f: /^\w+$/.test(u.avatar || '') ? u.avatar : '',
    mic: !!(v.mute || v.self_mute || v.suppress), ap: !!x.mute, v: n >= 0 && n <= 200 ? n : 100 };
}

function create(o) {
  var cfg = {
    id: String(o.clientId || ''), secret: String(o.clientSecret || ''), redirect: o.redirectUri || 'http://127.0.0.1',
    api: o.apiBase || 'https://discord.com/api', dir: o.ipcDir || null, data: o.dataDir, retry: o.retryMs || 4000, saludo: o.handshakeMs || 6000, mira: o.miraMs || 5000,
    log: o.log || function () { }
  };
  var configured = /^\d{17,20}$/.test(cfg.id) && cfg.secret.length >= 16;
  var S = { state: configured ? 'discord_closed' : 'not_configured', detail: '', mute: null, deaf: null, user: null, missing: [], busy: false, lastSync: 0, chan: null, chanId: null, guildId: null, chanReady: false, lastChan: 0, dead: {}, playV: {},
    yo: null, gente: [], habla: {} };   // gente: los demás del canal, siempre en el mismo orden; habla: id -> 1
  var sock = null, buf = Buffer.alloc(0), pend = {}, seq = 0, tokens = null, want = 0, retryT = null, connecting = false, chain = Promise.resolve(), readyCb = null, gen = 0;
  var guilds = null, guildTried = false, chanBusy = false;
  var oye = null, oyeT = null, mira = 0;   // oye: el canal de los eventos de personas; mira: cuándo se pidieron por última vez
  var lastSounds = {}; // id -> guild_id de la última lista recibida (para PLAY_SOUNDBOARD_SOUND)
  var TF = cfg.data ? path.join(cfg.data, 'discord.json') : null;
  var DF = cfg.data ? path.join(cfg.data, 'discord-sounds.json') : null;
  var deadAll = {}; // "<canal>|<sonido>" -> cuándo se descartó (sobrevive a reinicios y cambios de canal)
  var autorizando = false, closed = false;   // cerrado: lo que quedó a medias no abre otra conexión ni guarda nada

  // Solo valen los de esta misma app de Discord: con otro Client ID se vuelve a autorizar.
  function loadTokens() { try { tokens = JSON.parse(fs.readFileSync(TF, 'utf8')); if (!tokens || tokens.client_id !== cfg.id) tokens = null; } catch (e) { if (e.code === 'ENOENT') tokens = null; /* si está a medio escribir, se conserva lo anterior */ } }
  function saveTokens() { if (closed) throw coded('closed', TX.t('Discord cerró la conexión')); var tmp = TF + '.' + process.pid + '.tmp'; fs.mkdirSync(cfg.data, { recursive: true }); fs.writeFileSync(tmp, JSON.stringify(tokens), { mode: 0o600 }); fs.renameSync(tmp, TF); }
  function clearTokens() { tokens = null; try { fs.unlinkSync(TF); } catch (e) { /* no existía */ } }
  if (TF) loadTokens();
  // Descartes de sonidos por canal. El archivo es auxiliar: si no se puede leer o escribir, se sigue en memoria.
  function loadDead() {
    var o, ks, i;
    deadAll = {};
    if (!DF) return;
    try { o = JSON.parse(fs.readFileSync(DF, 'utf8')); } catch (e) { return; }
    if (!isObj(o)) return;
    ks = Object.keys(o);
    for (i = 0; i < ks.length; i++) { if (typeof o[ks[i]] === 'number' && isFinite(o[ks[i]])) deadAll[ks[i]] = o[ks[i]]; }
  }
  function saveDead() {
    if (!DF) return;
    try {
      fs.mkdirSync(cfg.data, { recursive: true });
      fs.writeFileSync(DF + '.tmp', JSON.stringify(deadAll));
      fs.renameSync(DF + '.tmp', DF);
    } catch (e) { cfg.log('discord-sounds.json no se pudo guardar: ' + e.message); }
  }
  // Tope de 2000 entradas: se van las más viejas por marca de tiempo.
  function trimDead() {
    var ks = Object.keys(deadAll), i, n = ks.length - 2000;
    if (n <= 0) return;
    ks.sort(function (a, b) { return deadAll[a] - deadAll[b]; });
    for (i = 0; i < n; i++) delete deadAll[ks[i]];
  }
  function chanDead(cid) {
    var out = {}, p = String(cid) + '|', ks = Object.keys(deadAll), i;
    for (i = 0; i < ks.length; i++) { if (ks[i].indexOf(p) === 0) out[ks[i]] = 1; }
    return out;
  }
  function markDead(id) {
    var key = S.chanId + '|' + id;
    S.dead[key] = 1;
    deadAll[key] = Date.now();
    trimDead(); saveDead();
    cfg.log('soundboard: ' + id + ' descartado en este canal');
  }
  if (DF) loadDead();

  function set(state, detail) {
    S.state = state; S.detail = detail || '';
    if (state !== 'ready') { S.mute = null; S.deaf = null; S.chan = null; S.chanId = null; S.guildId = null; S.chanReady = false; S.dead = {}; S.gente = []; S.habla = {}; oye = null; }
  }
  function snapshot(gente) {
    var r = { configured: configured, state: S.state, detail: S.detail, mute: S.mute, deaf: S.deaf, user: S.user, missing_scopes: S.missing.slice(), busy: S.busy, authorized: !!tokens, channel_ready: S.chanReady, channel: S.chan };
    if (gente) r.gente = S.gente.map(function (p) { return Object.assign({}, p, { h: !!S.habla[p.id] && !p.ap }); });
    return r;
  }
  // ---- transporte ----
  function pipePaths() {
    var i, out = [], dirs;
    if (cfg.dir) { for (i = 0; i < 10; i++) out.push(path.join(cfg.dir, 'discord-ipc-' + i)); return out; }
    if (process.platform === 'win32') { for (i = 0; i < 10; i++) out.push('\\\\?\\pipe\\discord-ipc-' + i); return out; }
    if (plataforma.LINUX) dirs = plataforma.linux.canalesDiscord();
    else dirs = [process.env.XDG_RUNTIME_DIR, process.env.TMPDIR, process.env.TMP, process.env.TEMP, '/tmp'].filter(Boolean);
    dirs.forEach(function (d) { for (i = 0; i < 10; i++) out.push(path.join(d, 'discord-ipc-' + i)); });
    return out;
  }
  function openPipe() {
    return new Promise(function (ok, no) {
      var ps = pipePaths(), i = 0;
      (function next() {
        if (i >= ps.length) return no(coded('no_pipe', TX.t('Discord no está abierto en la PC')));
        var s = net.createConnection(ps[i++]), done = false;
        s.once('connect', function () { done = true; ok(s); });
        s.once('error', function () { if (!done) { s.destroy(); next(); } });
      })();
    });
  }
  function write(op, obj) {
    var j = Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj), 'utf8'), h = Buffer.alloc(8);
    h.writeInt32LE(op, 0); h.writeInt32LE(j.length, 4);
    if (sock) sock.write(Buffer.concat([h, j]));
  }
  function rpc(cmd, args, ms, evt) {
    return new Promise(function (ok, no) {
      if (!sock) return no(coded('no_pipe', TX.t('Discord no está abierto en la PC')));
      var nonce = 'sd' + (++seq) + '-' + Date.now().toString(36), m = { cmd: cmd, args: args || {}, nonce: nonce };
      if (evt) m.evt = evt;
      pend[nonce] = { ok: ok, no: no, t: setTimeout(function () { delete pend[nonce]; no(coded('timeout', TX.t('Discord no respondió'))); }, ms || 8000) };
      write(OP.FRAME, m);
    });
  }
  function failAll(err) { var k; for (k in pend) { clearTimeout(pend[k].t); pend[k].no(err); } pend = {}; }
  function onFrame(op, body) {
    var m;
    if (op === OP.PING) { write(OP.PONG, body); return; }
    if (op === OP.CLOSE) { try { m = JSON.parse(body); } catch (e) { m = {}; } S.closeInfo = m; if (readyCb) { readyCb(coded('closed', (m.message || TX.t('Discord cerró la conexión')) + (m.code ? ' (' + m.code + ')' : ''))); } return; }
    if (op !== OP.FRAME) return;
    try { m = JSON.parse(body); } catch (e) { return; }
    if (m.cmd === 'DISPATCH' && m.evt === 'READY') { if (m.data && m.data.user) { S.user = m.data.user.global_name || m.data.user.username || null; S.yo = m.data.user.id ? String(m.data.user.id) : null; } if (readyCb) readyCb(null); return; }
    if (m.cmd === 'DISPATCH' && m.evt === 'VOICE_SETTINGS_UPDATE') {
      if (S.state !== 'ready') return;
      if (m.data && typeof m.data.mute === 'boolean' && typeof m.data.deaf === 'boolean') { S.mute = m.data.mute; S.deaf = m.data.deaf; S.lastSync = Date.now(); }
      else syncVoice().catch(function () { /* se reintenta en el próximo estado */ });
      return;
    }
    if (m.cmd === 'DISPATCH' && DE_GENTE.indexOf(m.evt) >= 0) { if (oye) deGente(m.evt, m.data || {}); return; }
    if (m.nonce && pend[m.nonce]) {
      var p = pend[m.nonce]; delete pend[m.nonce]; clearTimeout(p.t);
      if (m.evt === 'ERROR') p.no(coded('rpc_' + (m.data && m.data.code), (m.data && m.data.message) || TX.t('Error de Discord'), m.data)); else p.ok(m.data);
    }
  }
  function onClose(g) {
    if (g !== gen) return;
    var wasReady = S.state === 'ready';
    gen++;   // lo que siga pendiente de esta conexión ya no toca el estado
    if (readyCb) readyCb(coded('closed', TX.t('Discord cerró la conexión')));
    sock = null; buf = Buffer.alloc(0); connecting = false; failAll(coded('closed', TX.t('Discord cerró la conexión')));
    if (configured && S.state !== 'not_configured') { set('discord_closed', wasReady ? TX.t('Discord se cerró o se reinició') : ''); schedule(); }
  }
  function schedule(ms) {
    if (retryT || !configured) return;
    if (Date.now() - want > 120000) return; // nadie mira: no se reintenta
    retryT = setTimeout(function () { retryT = null; up(); }, ms || cfg.retry); if (retryT.unref) retryT.unref();
  }
  // ---- OAuth2 ----
  async function tokenCall(params) {
    var r;
    try { r = await fetch(cfg.api + '/oauth2/token', {
      method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(cfg.id + ':' + cfg.secret).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(), signal: AbortSignal.timeout(10000), redirect: 'error'
    }); } catch (e) { throw coded('sin_internet', TX.t('No se pudo comunicar con Discord: revisá la conexión a internet de la PC.')); }
    var j = {}; try { j = await r.json(); } catch (e) { /* sin cuerpo */ }
    if (!r.ok) throw coded('token_error', j.error_description || j.error || ('HTTP ' + r.status), { error: j.error });
    tokens = { client_id: cfg.id, access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + (j.expires_in || 3600) * 1000 - 60000, scope: j.scope };
    saveTokens();
  }
  async function authenticate() {
    if (tokens && Date.now() >= tokens.expires_at && tokens.refresh_token) { try { await tokenCall({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token }); } catch (e) { /* se intenta igual y se informa abajo */ } }
    var d;
    try { d = await rpc('AUTHENTICATE', { access_token: tokens.access_token }, 8000); }
    catch (e) {
      if (e.code === 'rpc_4006' && tokens.refresh_token) { await tokenCall({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token }); d = await rpc('AUTHENTICATE', { access_token: tokens.access_token }, 8000); }
      else throw e;
    }
    var got = (d && d.scopes) || [], missing = SCOPES.filter(function (s) { return got.indexOf(s) < 0; });
    S.missing = missing;
    if (d && d.user && !S.user) S.user = d.user.global_name || d.user.username || null;
    if (missing.length) { set('scope_error', TX.t('Discord no concedió: {0}', missing.join(', '))); return false; }
    return true;
  }
  async function syncVoice() {
    var d = await rpc('GET_VOICE_SETTINGS', {}, 6000);
    S.mute = !!d.mute; S.deaf = !!d.deaf; S.lastSync = Date.now();
  }
  // Nombres de servidor: una sola consulta por conexión; si falla, el gremio queda en null y no se reintenta.
  async function loadGuilds() {
    if (guilds) return guilds;
    if (guildTried) return null;
    guildTried = true;
    try {
      var d = await rpc('GET_GUILDS', {}, 6000), m = {}, i, a = Array.isArray(d) ? d : [];
      for (i = 0; i < a.length; i++) { if (a[i] && a[i].id) m[a[i].id] = String(a[i].name || ''); }
      guilds = m;
      return m;
    } catch (e) {
      return null; // p. ej. 4006: solo se pierde el nombre del servidor
    }
  }
  // ---- personas del canal ----
  // Alguien nuevo va al final y quien ya estaba conserva su lugar.
  function poner(p) {
    var i;
    if (!p || p.id === S.yo) return;
    for (i = 0; i < S.gente.length; i++) if (S.gente[i].id === p.id) { S.gente[i] = p; return; }
    S.gente.push(p);
  }
  function ponerTodos(l) {
    var hay = {};
    l = (Array.isArray(l) ? l : []).map(persona).filter(Boolean);
    l.forEach(function (p) { hay[p.id] = 1; });
    S.gente = S.gente.filter(function (p) { return hay[p.id]; });
    l.forEach(poner);
  }
  function deGente(evt, d) {
    var p, id;
    if (evt === 'SPEAKING_START') S.habla[d.user_id] = 1;
    else if (evt === 'SPEAKING_STOP') delete S.habla[d.user_id];
    else if (evt === 'VOICE_STATE_DELETE') { id = String((d.user && d.user.id) || ''); S.gente = S.gente.filter(function (x) { return x.id !== id; }); delete S.habla[id]; }
    else { p = persona(d); poner(p); if (p && p.mic) delete S.habla[p.id]; }
  }
  // Se escuchan solo con el panel abierto y las personas a la vista (mira), y en el canal de ahora. Sin permiso queda
  // la lista que trae el canal, sin el aro de quien habla; si Discord no contestó, se vuelve a probar.
  function atender() {
    var nuevo = S.state === 'ready' && sock && Date.now() - mira < cfg.mira ? S.chanId : null, viejo = oye;
    if (!nuevo && oyeT) { clearInterval(oyeT); oyeT = null; }
    if (nuevo === viejo) return;
    oye = nuevo; S.habla = {};
    if (viejo && sock) suscribir('UNSUBSCRIBE', viejo).catch(function () { /* ya no estaba */ });
    if (!nuevo) return;
    if (!oyeT) { oyeT = setInterval(atender, cfg.mira / 2); if (oyeT.unref) oyeT.unref(); }
    // La lista se vuelve a leer después de suscribirse: así no se pierde a quien entró o salió en el medio.
    suscribir('SUBSCRIBE', nuevo).then(syncChannel).catch(function (e) { cfg.log('Personas de Discord: ' + e.message); if (e.code === 'timeout' && oye === nuevo) oye = null; });
  }
  function suscribir(cmd, canal) { return Promise.all(DE_GENTE.map(function (e) { return rpc(cmd, { channel_id: canal }, 6000, e); })); }
  // Canal de voz actual. Un error solo deja los datos como estaban: no cambia 'ready' ni el mute y se reintenta en el próximo ciclo.
  async function syncChannel() {
    if (chanBusy) return;
    chanBusy = true;
    try {
      var c = await rpc('GET_SELECTED_VOICE_CHANNEL', {}, 6000);
      var nid = c ? (c.id || null) : null, ngid = c ? (c.guild_id || null) : null;
      if (nid !== S.chanId || ngid !== S.guildId) { S.dead = nid ? chanDead(nid) : {}; S.gente = []; } // otro canal: se recuperan sus descartes guardados
      ponerTodos(c && c.voice_states);
      if (!c) { S.chan = null; S.chanId = null; S.guildId = null; S.chanReady = true; }
      else { var g = await loadGuilds(); S.chan = shapeChannel(c, g); S.chanId = c.id || null; S.guildId = c.guild_id || null; S.chanReady = true; }
    } catch (e) { /* sin datos de canal */ }
    finally { S.lastChan = Date.now(); chanBusy = false; atender(); }
  }
  async function becomeReady() {
    set('ready', ''); // los datos de voz aparecen solo tras leerlos de Discord
    try { await syncVoice(); } catch (e) { if (!sock) return; if (!/^rpc_/.test(e.code)) { sock.destroy(); return; } /* no contestó: se reconecta solo */ set(e.code === 'rpc_4006' ? 'needs_auth' : 'scope_error', e.message); if (S.state === 'scope_error') S.missing = SCOPES.slice(1); return; }
    try { await rpc('SUBSCRIBE', {}, 6000, 'VOICE_SETTINGS_UPDATE'); } catch (e) { cfg.log('SUBSCRIBE VOICE_SETTINGS_UPDATE falló: ' + e.message); }
    try { await syncChannel(); } catch (e) { /* se refresca en el próximo status */ }
  }
  // ---- conexión ----
  async function up() {
    if (sock || connecting || !configured || closed) return;
    connecting = true; var g = ++gen; set('connecting', '');
    var s;
    try { s = await openPipe(); } catch (e) { connecting = false; set('discord_closed', ''); schedule(); return; }
    if (closed) { connecting = false; s.destroy(); return; }
    sock = s; buf = Buffer.alloc(0);
    guilds = null; guildTried = false; // conexión nueva: los nombres de servidor se vuelven a pedir una vez
    s.on('data', function (c) {
      if (g !== gen) return;
      buf = Buffer.concat([buf, c]);
      while (buf.length >= 8) {
        var op = buf.readInt32LE(0), len = buf.readInt32LE(4);
        if (len < 0 || len > 1048576) { s.destroy(); return; }
        if (buf.length < 8 + len) break;
        var body = buf.slice(8, 8 + len).toString('utf8'); buf = buf.slice(8 + len); onFrame(op, body);
      }
    });
    s.on('close', function () { onClose(g); }); s.on('error', function () { /* 'close' informa */ });
    try {
      await new Promise(function (ok, no) {
        var plazo = setTimeout(function () { fin(coded('timeout', TX.t('Discord no respondió'))); }, cfg.saludo);
        function fin(e) { clearTimeout(plazo); if (readyCb === fin) readyCb = null; if (e) no(e); else ok(); }
        readyCb = fin;
        write(OP.HANDSHAKE, { v: 1, client_id: cfg.id });
      });
    } catch (e) {
      if (g !== gen) return;   // se cortó: onClose ya programó el reintento
      connecting = false; gen++; try { s.destroy(); } catch (x) { /* ya cerrado */ } sock = null; set('error', /client id/i.test(e.message) ? TX.t('Discord no reconoce el Client ID: revisalo en la PC.') : e.message); schedule(30000); return;
    }
    connecting = false;
    if (TF) loadTokens();
    if (!tokens) { set('needs_auth', ''); return; }
    try { if (await authenticate()) await becomeReady(); }
    catch (e) { if (g === gen && S.state !== 'scope_error') set('needs_auth', e.code === 'rpc_4006' || e.code === 'token_error' ? TX.t('La autorización venció: volvé a autorizar') : e.message); }
  }
  function enqueue(fn) { var p = chain.then(fn, fn); chain = p.then(function () { }, function () { }); return p; }
  // ---- API pública ----
  // gente: con las personas del canal, para quien las muestra.
  function status(gente) {
    want = Date.now();
    if (gente) { mira = want; atender(); }
    if (configured && !sock && !connecting && !retryT) up();
    if (S.state === 'ready' && Date.now() - S.lastSync > 2000 && !S.busy) { S.lastSync = Date.now(); syncVoice().catch(function () { /* el estado previo se mantiene hasta el próximo ciclo */ }); }
    if (S.state === 'ready' && Date.now() - S.lastChan > 3000 && !chanBusy) syncChannel().catch(function () { /* el canal se conserva */ });
    return snapshot(gente);
  }
  // Los tropiezos más comunes al configurarlo, dichos para poder resolverlos; el resto, con el mensaje de Discord.
  function motivoAuth(e) {
    var err = e.extra && e.extra.error, m = String(e.message || '');
    if (err === 'invalid_client') return TX.t('Discord no reconoce el Client Secret: revisalo en la PC.');
    if (/redirect/i.test(m)) return TX.t('Falta agregar {0} en Redirects, en tu app de Discord.', cfg.redirect);
    return m + (e.extra && e.extra.code ? ' (' + TX.t('código {0}', e.extra.code) + ')' : '');
  }
  // Acción del usuario: Discord muestra un aviso de autorización en el cliente de escritorio.
  function authorize() {
    want = Date.now();
    if (autorizando) return Promise.resolve(snapshot());   // doble toque: ya hay un aviso en Discord
    autorizando = true;
    return enqueue(async function () {
      if (!configured) throw coded('not_configured', TX.t('Falta configurar Discord en la PC'));
      if (!sock) { await up(); }
      if (!sock) throw coded('discord_closed', TX.t('Discord no está abierto en la PC'));
      if (S.state === 'ready') return snapshot();
      set('authorizing', TX.t('Aceptá el aviso de Discord en la PC'));
      try {
        var a = await rpc('AUTHORIZE', { client_id: cfg.id, scopes: SCOPES }, 120000);
        await tokenCall({ grant_type: 'authorization_code', code: a.code, redirect_uri: cfg.redirect });
        if (await authenticate()) await becomeReady();
      } catch (e) {
        if (sock && S.state !== 'scope_error') {
          if (e.code === 'rpc_4002' && /already authenticated/i.test(e.message || '')) {
            set('auth_error', TX.t('La conexión con Discord quedó a medias: cerralo del todo, abrilo y volvé a probar.'));
          } else set('auth_error', motivoAuth(e));
        }
      }
      return snapshot();
    }).finally(function () { autorizando = false; });
  }
  // patch: { mute?: boolean, deaf?: boolean }. Solo devuelve éxito si Discord confirma el estado pedido.
  function setVoice(p) {
    want = Date.now();
    return enqueue(async function () {
      if (S.state !== 'ready' || !sock) throw coded('not_ready', TX.t('Discord no está listo.'));
      var args = {};
      if (p && typeof p.mute === 'boolean') args.mute = p.mute;
      if (p && typeof p.deaf === 'boolean') args.deaf = p.deaf;
      if (!Object.keys(args).length) throw coded('bad_request', TX.t('Nada que cambiar'));
      S.busy = true;
      try {
        await rpc('SET_VOICE_SETTINGS', args, 8000);
        await syncVoice();
        if ((args.mute !== undefined && S.mute !== args.mute) || (args.deaf !== undefined && S.deaf !== args.deaf)) throw coded('not_confirmed', TX.t('Discord no confirmó el cambio'));
        return snapshot();
      } catch (e) {
        if (e.code === 'rpc_4006') set('needs_auth', TX.t('La autorización venció: volvé a autorizar'));
        throw e;
      } finally { S.busy = false; }
    });
  }
  // El volumen (0 a 200) y el silencio de una persona, solo para uno: c = { v?, ap? }. Queda lo que confirma Discord.
  function setPersona(id, c) {
    want = Date.now();
    return enqueue(async function () {
      if (S.state !== 'ready' || !sock) throw coded('not_ready', TX.t('Discord no está listo.'));
      if (!S.gente.some(function (p) { return p.id === id; })) throw coded('no_persona', TX.t('Esa persona ya no está en el canal'));
      var args = { user_id: id }, d;
      if (c.v !== undefined) args.volume = c.v;
      if (c.ap !== undefined) args.mute = c.ap;
      try { d = await rpc('SET_USER_VOICE_SETTINGS', args, 8000) || {}; }
      catch (e) { if (e.code === 'rpc_4006') set('needs_auth', TX.t('La autorización venció: volvé a autorizar')); throw e; }
      S.gente.forEach(function (p) {
        if (p.id !== id) return;
        if (typeof d.volume === 'number') p.v = Math.round(d.volume);
        if (typeof d.mute === 'boolean') p.ap = d.mute;
      });
      return snapshot(true);
    });
  }
  // La foto que tiene puesta alguien del canal; de nadie más.
  function foto(id) { var p = S.gente.filter(function (x) { return x.id === id; })[0]; return (p && p.f) || null; }
  // Salir del canal de voz (GUIA-ESTILO.md §6): SELECT_VOICE_CHANNEL con channel_id null. Usa rpc.voice.write.
  function leaveChannel() {
    want = Date.now();
    return enqueue(async function () {
      if (S.state !== 'ready' || !sock) throw coded('not_ready', TX.t('Discord no está listo.'));
      S.busy = true;
      try {
        await rpc('SELECT_VOICE_CHANNEL', { channel_id: null, force: true }, 8000);
        // Discord puede tardar un instante en salir: se relee el canal hasta 3 veces antes de darlo por fallido.
        for (var i = 0; i < 3; i++) {
          while (chanBusy) await new Promise(function (r) { setTimeout(r, 50); });
          await syncChannel();
          if (!S.chan) break;
          await new Promise(function (r) { setTimeout(r, 300); });
        }
        if (S.chan) throw coded('not_confirmed', TX.t('Discord no confirmó la salida del canal'));
        return snapshot();
      } catch (e) {
        if (e.code === 'rpc_4006') set('needs_auth', TX.t('La autorización venció: volvé a autorizar'));
        throw e;
      } finally { S.busy = false; }
    });
  }
  // La respuesta de GET_SOUNDBOARD_SOUNDS varía: array directo o un objeto que envuelve la lista
  // ({ sounds }, { soundboard_sounds }, { soundboardSounds }, { data: { soundboardSounds } }, ...).
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function arrOfObj(v) { return Array.isArray(v) && (!v.length || isObj(v[0])); }
  // Busca la lista en las propiedades propias: primero los arrays de objetos con "sound" en la clave,
  // después cualquier otro; si no hay ninguno, un nivel más adentro.
  function sbFind(o) {
    var ks = Object.keys(o), i, k, soft = [], rest = [], inner;
    for (i = 0; i < ks.length; i++) {
      k = ks[i];
      if (!arrOfObj(o[k])) continue;
      if (k.toLowerCase().indexOf('sound') >= 0) soft.push(o[k]); else rest.push(o[k]);
    }
    if (soft.length) return soft[0];
    if (rest.length) return rest[0];
    for (i = 0; i < ks.length; i++) {
      if (!isObj(o[ks[i]])) continue;
      inner = sbFind(o[ks[i]]);
      if (inner) return inner;
    }
    return null;
  }
  function sbList(d) {
    if (Array.isArray(d)) return d;
    return isObj(d) ? sbFind(d) : null;
  }
  // Sonidos del soundboard del canal de voz actual. Solo lectura: no cambia mute ni el estado.
  function soundboard() {
    want = Date.now();
    return enqueue(async function () {
      if (S.state !== 'ready' || !sock) throw coded('not_ready', TX.t('Discord no está listo.'));
      if (!S.chanId || !S.guildId) throw coded('no_channel', TX.t('No estás en un canal de voz'));
      var d = await rpc('GET_SOUNDBOARD_SOUNDS', { guild_id: S.guildId, channel_id: S.chanId }, 6000);
      var a = sbList(d), out = [], i, s, id, gid, def = 0, gld = 0, ocultos = 0, ajenos = 0;
      if (!a) {
        cfg.log('soundboard: ' + (Array.isArray(d) ? 'length ' + d.length : isObj(d) ? 'claves ' + JSON.stringify(Object.keys(d)) : String(d)));
        return { channel: S.chan, sounds: out };
      }
      lastSounds = {};
      for (i = 0; i < a.length; i++) {
        s = a[i] || {};
        id = s.sound_id || s.soundId || s.id;
        if (!id) continue;
        id = String(id);
        gid = s.guild_id || s.guildId;
        gid = gid ? String(gid) : '';
        // Solo predeterminados y sonidos del servidor del canal: los de otros servidores fallan aquí.
        if (gid && gid !== '0' && gid !== S.guildId) { ajenos++; continue; }
        if (S.dead[S.chanId + '|' + id]) { ocultos++; continue; }
        if (!gid || gid === '0') def++; else gld++;
        lastSounds[id] = gid;
        out.push({ id: id, name: String(s.name || s.soundName || '') });
      }
      cfg.log('soundboard: ' + out.length + ' sonidos (' + def + ' por defecto, ' + gld + ' del servidor), ' + ocultos + ' ocultos, ' + ajenos + ' de otros servidores');
      return { channel: S.chan, sounds: out };
    });
  }
  // Variantes de argumentos de PLAY_SOUNDBOARD_SOUND, en orden: (a) el sonido con su guild real,
  // (b) guild "0" para sonidos por defecto o sin servidor conocido. El id va siempre como texto.
  function soundVars(id) {
    var gid = lastSounds[id], own = !!gid && gid !== '0', a = { sound_id: id }, vs;
    if (own) a.guild_id = gid;
    vs = [a];
    if (!own) vs.push({ sound_id: id, guild_id: '0' });
    return vs;
  }
  // Un fallo es "sonido inutilizable" solo cuando Discord dice que ese sonido no sirve en el canal.
  // Los errores de transporte o de autorización nunca descartan el sonido.
  var SB_HARD = { timeout: 1, no_pipe: 1, closed: 1, not_ready: 1, no_channel: 1, rpc_4006: 1, bad_sound: 1 };
  function sbBad(e) {
    if (!e || SB_HARD[e.code]) return false;
    return /invalid|not found|no disponible|unknown sound/i.test(String(e.message || '') + ' ' + String(e.detail || ''));
  }
  // Reproduce un sonido del soundboard en el canal actual; Discord confirma con la respuesta.
  // PLAY_SOUNDBOARD_SOUND no lleva channel_id; prueba las variantes y recuerda la que funcionó.
  function playSound(id) {
    want = Date.now();
    return enqueue(async function () {
      if (typeof id !== 'string' || !id) throw coded('bad_sound', TX.t('Sonido inválido'));
      if (S.state !== 'ready' || !sock) throw coded('not_ready', TX.t('Discord no está listo.'));
      if (!S.chanId || !S.guildId) throw coded('no_channel', TX.t('No estás en un canal de voz'));
      var vs = soundVars(id), seen = {}, first = null, i, v, k, n = 0;
      if (S.playV[id]) vs.unshift(S.playV[id]); // la que funcionó antes se prueba primero
      for (i = 0; i < vs.length; i++) {
        v = vs[i]; k = JSON.stringify(v);
        if (seen[k]) continue;
        seen[k] = 1; n++;
        try {
          await rpc('PLAY_SOUNDBOARD_SOUND', v, 8000);
          S.playV[id] = v;
          if (n > 1) cfg.log('soundboard: variante ' + n + ' para ' + id);
          return { ok: true };
        } catch (e) {
          if (!first) first = e;
          // Solo un fallo de sonido inválido se reintenta con otra variante; el resto se propaga.
          if (!sbBad(e)) throw e;
        }
      }
      if (!sbBad(first)) throw first;
      // Todas las variantes dicen que el sonido no sirve: se descarta para este canal, también en disco.
      if (S.chanId) markDead(id);
      throw coded('sound_unusable', TX.t('No disponible en este canal'));
    });
  }
  function disconnect() { clearTokens(); S.missing = []; if (sock && configured) set('needs_auth', ''); return snapshot(); }
  function close() { closed = true; gen++; if (retryT) { clearTimeout(retryT); retryT = null; } if (oyeT) { clearInterval(oyeT); oyeT = null; } if (sock) { try { sock.destroy(); } catch (e) { /* ya cerrado */ } sock = null; } var e = coded('closed', TX.t('Discord cerró la conexión')); if (readyCb) readyCb(e); failAll(e); }
  return { status: status, authorize: authorize, setVoice: setVoice, setPersona: setPersona, foto: foto, leaveChannel: leaveChannel, soundboard: soundboard, playSound: playSound, disconnect: disconnect, close: close, configured: configured, SCOPES: SCOPES };
}
module.exports = { create: create };
