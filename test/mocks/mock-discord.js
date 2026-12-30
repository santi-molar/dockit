'use strict';
// Simulador de Discord Desktop para las pruebas: servidor IPC (socket local) + endpoint OAuth2 /oauth2/token.
// Habla el mismo protocolo de marcos que Discord real (ver server/modules/discord/rpc.js); NO es Discord.
var net = require('net'), fs = require('fs'), path = require('path'), http = require('http');

function start(o) {
  var sockPath = path.join(o.dir, 'discord-ipc-0'), conns = [], srv = null, tokenN = 0;
  var st = { saludos: 0, cortar: false, mute: false, deaf: false, valid: null, authorizeCalls: 0, refreshCalls: 0, authCalls: 0, closeHandshake: false,
    scopes: ['rpc', 'rpc.voice.read', 'rpc.voice.write'], denyAuthorize: null, stubborn: false, eventFields: true, noSubscribe: false,
    chan: null, sounds: [], playFail: null, hangPlay: false, subs: [], noGente: false, persona: 0 };
  function frame(c, op, obj) { var j = Buffer.from(JSON.stringify(obj)), h = Buffer.alloc(8); h.writeInt32LE(op, 0); h.writeInt32LE(j.length, 4); if (!c.destroyed) c.write(Buffer.concat([h, j])); }
  function reply(c, m, data) { frame(c, 1, { cmd: m.cmd, data: data, evt: null, nonce: m.nonce }); }
  function error(c, m, code, msg) { frame(c, 1, { cmd: m.cmd, data: { code: code, message: msg }, evt: 'ERROR', nonce: m.nonce }); }
  function voice() { return { mute: st.mute, deaf: st.deaf, input: { volume: 50 }, output: { volume: 90 } }; }
  function broadcast() {
    conns.forEach(function (c) {
      if (!c.sub) return;
      var d = voice(); if (!st.eventFields) { delete d.mute; delete d.deaf; }
      frame(c, 1, { cmd: 'DISPATCH', evt: 'VOICE_SETTINGS_UPDATE', data: d });
    });
  }
  function onMsg(c, op, body) {
    var m = JSON.parse(body);
    if (op === 3) return frame(c, 4, m);
    if (op === 0) {
      st.saludos++;
      if (st.cortar) return c.destroy();   // se corta sin avisar, a mitad del saludo
      if (st.closeHandshake || m.client_id !== o.clientId) return frame(c, 2, { code: 4000, message: 'Invalid Client ID' });
      return frame(c, 1, { cmd: 'DISPATCH', evt: 'READY', data: { v: 1, user: { id: '1', username: 'testerd', global_name: 'Tester D' } } });
    }
    if (m.cmd === 'AUTHORIZE') {
      st.authorizeCalls++;
      if (st.denyAuthorize) return error(c, m, 5000, st.denyAuthorize);
      return reply(c, m, { code: 'CODE1' });
    }
    if (m.cmd === 'AUTHENTICATE') {
      st.authCalls++;
      if (m.args.access_token !== st.valid) return error(c, m, 4006, 'Not authenticated or invalid access token.');
      c.authed = true; return reply(c, m, { application: { id: o.clientId }, scopes: st.scopes, user: { username: 'testerd', global_name: 'Tester D' } });
    }
    if (!c.authed) return error(c, m, 4006, 'Not authenticated or invalid access token.');
    if (m.cmd === 'GET_VOICE_SETTINGS') return reply(c, m, voice());
    if (m.cmd === 'GET_SELECTED_VOICE_CHANNEL') return reply(c, m, st.chan);
    if (m.cmd === 'GET_SOUNDBOARD_SOUNDS') return reply(c, m, { soundboard_sounds: st.sounds });
    if (m.cmd === 'PLAY_SOUNDBOARD_SOUND') {
      if (st.hangPlay) return; // simula que Discord no responde (timeout del cliente)
      if (st.playFail) return error(c, m, st.playFail.code || 4000, st.playFail.message);
      return reply(c, m, { sound_id: m.args.sound_id });
    }
    if (m.cmd === 'SELECT_VOICE_CHANNEL') {
      if (st.stubborn) return reply(c, m, st.chan);
      if (m.args.channel_id === null) st.chan = null;
      return reply(c, m, null);
    }
    if (m.cmd === 'SET_VOICE_SETTINGS') {
      if (!st.stubborn) { if (m.args.mute !== undefined) st.mute = m.args.mute; if (m.args.deaf !== undefined) { st.deaf = m.args.deaf; if (m.args.deaf) st.mute = true; } }
      reply(c, m, voice()); if (!st.stubborn) broadcast(); return;
    }
    if ((m.cmd === 'SUBSCRIBE' || m.cmd === 'UNSUBSCRIBE') && m.args.channel_id) {
      if (st.noGente || !st.chan) return error(c, m, 4005, 'Invalid channel');
      var k = m.evt + ':' + m.args.channel_id;
      st.subs = st.subs.filter(function (x) { return x !== k; });
      if (m.cmd === 'SUBSCRIBE') st.subs.push(k);
      return reply(c, m, { evt: m.evt });
    }
    if (m.cmd === 'SET_USER_VOICE_SETTINGS') {
      var p = st.chan && st.chan.voice_states.filter(function (x) { return x.user.id === m.args.user_id; })[0];
      if (!p) return error(c, m, 4000, 'Invalid user');
      st.persona++;
      if (m.args.volume !== undefined) p.volume = m.args.volume;
      if (m.args.mute !== undefined) p.mute = m.args.mute;
      return reply(c, m, { user_id: p.user.id, volume: p.volume, mute: p.mute });
    }
    if (m.cmd === 'SUBSCRIBE') { if (st.noSubscribe) return error(c, m, 4000, 'no'); c.sub = true; return reply(c, m, { evt: m.evt }); }
    error(c, m, 4002, 'Unknown command');
  }
  function onConn(c) {
    var buf = Buffer.alloc(0); conns.push(c);
    c.on('data', function (d) {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 8) { var op = buf.readInt32LE(0), len = buf.readInt32LE(4); if (buf.length < 8 + len) break; var b = buf.slice(8, 8 + len).toString(); buf = buf.slice(8 + len); onMsg(c, op, b); }
    });
    c.on('close', function () { conns = conns.filter(function (x) { return x !== c; }); }); c.on('error', function () { });
  }
  function listen(cb) { try { fs.unlinkSync(sockPath); } catch (e) { /* no existía */ } srv = net.createServer(onConn).listen(sockPath, cb); }
  var api = http.createServer(function (req, res) {
    var b = ''; req.on('data', function (x) { b += x; });
    req.on('end', function () {
      var p = new URLSearchParams(b), basic = 'Basic ' + Buffer.from(o.clientId + ':' + o.secret).toString('base64');
      function send(s, j) { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); }
      var f = /^\/avatars\/(\d+)\/\w+\.png/.exec(req.url);
      if (f) { res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(st.foto ? st.foto(f[1]) : 'foto de ' + f[1]); }
      if (req.url !== '/oauth2/token' || req.headers.authorization !== basic) return send(401, { error: 'invalid_client' });
      if (/json/.test(req.headers['content-type'] || '')) return send(400, { error: 'invalid_request' });
      if (p.get('grant_type') === 'authorization_code') { if (p.get('code') !== 'CODE1' || p.get('redirect_uri') !== (o.redirect || 'http://127.0.0.1')) return send(400, { error: 'invalid_grant', error_description: 'Invalid code or redirect' }); }
      else if (p.get('grant_type') === 'refresh_token') { st.refreshCalls++; if (p.get('refresh_token') !== 'RT1') return send(400, { error: 'invalid_grant' }); }
      else return send(400, { error: 'unsupported_grant_type' });
      st.valid = 'DT' + (++tokenN); send(200, { access_token: st.valid, refresh_token: 'RT1', expires_in: 604800, scope: 'rpc rpc.voice.read rpc.voice.write', token_type: 'Bearer' });
    });
  });
  return {
    st: st,
    // Una persona del canal, como la manda Discord; y un evento suyo, que llega solo a quien esté suscripto en ese canal.
    persona: function (id, nombre, x) {
      x = x || {};
      return { user: { id: id, username: nombre.toLowerCase(), global_name: nombre, avatar: x.avatar || null }, nick: x.nick || null, volume: x.volume === undefined ? 100 : x.volume, mute: !!x.mute,
        voice_state: { mute: false, deaf: false, self_mute: !!x.mic, self_deaf: false, suppress: false } };
    },
    evento: function (evt, data) { if (st.chan && st.subs.indexOf(evt + ':' + st.chan.id) >= 0) conns.forEach(function (c) { frame(c, 1, { cmd: 'DISPATCH', evt: evt, data: data }); }); },
    listen: function (cb) { api.listen(o.apiPort, '127.0.0.1', function () { listen(cb); }); },
    stopListening: function (cb) { conns.forEach(function (c) { c.destroy(); }); srv.close(function () { try { fs.unlinkSync(sockPath); } catch (e) { /* ya no está */ } if (cb) cb(); }); },
    startListening: listen,
    kick: function () { conns.forEach(function (c) { c.destroy(); }); },   // simula que Discord se reinicia
    expireToken: function () { st.valid = 'EXPIRADO'; },
    userChange: function (mute, deaf) { st.mute = mute; st.deaf = deaf; broadcast(); }, // cambio hecho desde Discord mismo
    close: function (cb) { conns.forEach(function (c) { c.destroy(); }); try { srv.close(); } catch (e) { /* no estaba abierto */ } api.close(); try { fs.unlinkSync(sockPath); } catch (e) { /* ya no está */ } if (cb) cb(); }
  };
}
module.exports = { start: start };
