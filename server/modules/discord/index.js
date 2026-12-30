'use strict';
// Discord por RPC local (rpc.js): micrófono, ensordecer, canal de voz, soundboard y las personas del canal. Opcional: cada usuario crea su app de
// Discord y pega sus datos en /pc (config.discord). Conectar, desconectar y los datos de la app, solo desde la PC o el cable.
var TX = require('../../idioma');
var crypto = require('crypto'), H = require('../../http'), rpcLib = require('./rpc');

function crear(ctx) {
  var json = H.json, E = process.env, log = ctx.log, discord, firma, fotos = new Map();
  // DISCORD_API_BASE, DISCORD_CDN_BASE, DISCORD_IPC_DIR y DISCORD_RETRY_MS son para las pruebas.
  function abrir() {
    var c = ctx.config.discord() || {};
    firma = JSON.stringify(c);
    discord = rpcLib.create({
      clientId: c.clientId, clientSecret: c.clientSecret,
      apiBase: E.DISCORD_API_BASE, ipcDir: E.DISCORD_IPC_DIR, dataDir: ctx.cfg.DATOS, retryMs: parseInt(E.DISCORD_RETRY_MS, 10) || 4000, log: log
    });
  }
  abrir();
  // Al cambiar la app de Discord se empieza de nuevo, sin reiniciar; al quitarla se borra también la autorización.
  ctx.config.alCambiar(function () {
    var c = ctx.config.discord();
    if (JSON.stringify(c || {}) === firma) return;
    discord.close();
    if (!c) discord.disconnect();
    abrir();
  });

  function conectar(req, res) {
    if (!discord.configured) return json(res, 400, { error: 'not_configured', reason: TX.t('Falta configurar Discord en la PC') });
    discord.authorize().catch(function (e) { log('Discord authorize:', e.message); });
    json(res, 202, discord.status());
  }
  async function sonidos(req, res) {
    var sid = null;
    if (req.method !== 'GET') {
      var sb = await H.leerJson(req, 200);
      if (!sb || typeof sb.id !== 'string' || !sb.id) return json(res, 400, { error: 'bad_sound' });
      sid = sb.id;
    }
    try { json(res, 200, sid ? await discord.playSound(sid) : await discord.soundboard()); }
    catch (e) {
      if (e.code === 'not_ready' || e.code === 'no_channel' || e.code === 'sound_unusable') return json(res, 409, { error: e.code, detail: e.message });
      json(res, 502, { error: e.code || 'discord_error', detail: e.message });
    }
  }
  async function voz(req, res) {
    var b = await H.leerJson(req, 1024);
    if (!b) return json(res, 400, { error: 'bad_json' });
    if ((b.mute !== undefined && typeof b.mute !== 'boolean') || (b.deaf !== undefined && typeof b.deaf !== 'boolean') || (b.mute === undefined && b.deaf === undefined)) return json(res, 400, { error: 'bad_voice' });
    try { json(res, 200, await discord.setVoice({ mute: b.mute, deaf: b.deaf })); }
    catch (e) {
      json(res, e.code === 'not_ready' ? 409 : e.code === 'timeout' ? 504 : 502, { error: e.code || 'discord_error', detail: e.message, state: discord.status().state });
    }
  }

  // { id, v?, ap? }: el volumen y el silencio de una persona, solo para uno.
  async function persona(req, res) {
    var b = await H.leerJson(req, 1024);
    if (!b || typeof b.id !== 'string' || (b.v === undefined && b.ap === undefined) || (b.ap !== undefined && typeof b.ap !== 'boolean') ||
      (b.v !== undefined && !(Number.isInteger(b.v) && b.v >= 0 && b.v <= 200))) return json(res, 400, { error: 'bad_persona' });
    try { json(res, 200, await discord.setPersona(b.id, { v: b.v, ap: b.ap })); }
    catch (e) { json(res, e.code === 'not_ready' || e.code === 'no_persona' ? 409 : e.code === 'timeout' ? 504 : 502, { error: e.code || 'discord_error', detail: e.message }); }
  }
  // La foto la baja la PC, que el dispositivo puede no tener internet: solo la de alguien que esté en el canal. h la distingue de la anterior.
  async function foto(res, id, h) {
    var f = discord.foto(id), k = id + '/' + f, b = fotos.get(k), r;
    if (!f || f !== h) return json(res, 404, { error: 'sin_foto' });
    if (!b) {
      try {
        r = await fetch((E.DISCORD_CDN_BASE || 'https://cdn.discordapp.com') + '/avatars/' + k + '.png?size=128', { signal: AbortSignal.timeout(10000), redirect: 'error' });
        b = r.ok && (r.headers.get('content-type') || '').indexOf('image/') === 0 ? Buffer.from(await r.arrayBuffer()) : null;
      } catch (e) { b = null; }
      if (!b || b.length > 524288) return json(res, 502, { error: 'bad_image' });
      fotos.set(k, b);
      if (fotos.size > 60) fotos.delete(fotos.keys().next().value);
    }
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=604800, immutable', 'Content-Length': b.length });
    res.end(b);
  }

  async function salir(req, res) {
    try { json(res, 200, await discord.leaveChannel()); }
    catch (e) { json(res, e.code === 'not_ready' ? 409 : e.code === 'timeout' ? 504 : 502, { error: e.code || 'discord_error', detail: e.message, state: discord.status().state }); }
  }

  return {
    rutas: {
      // Con v (la marca de la última respuesta) contesta recién cuando algo cambió, o a los 12 s. Con gente=1 trae las personas del canal, y mira más seguido: el aro
      // de quien habla no puede llegar tarde.
      'GET /api/discord': function (req, res, u) {
        var v = u.searchParams.get('v'), gente = u.searchParams.get('gente') === '1';
        H.esperar(req, res, !!v, function () {
          var d = discord.status(gente);
          return Object.assign({}, d, { v: crypto.createHash('sha1').update(JSON.stringify(d)).digest('hex').slice(0, 12) });
        }, function (d) { return d.v !== v; }, gente ? 120 : 0);
      },
      'POST /api/discord/connect': conectar,
      'POST /api/discord/voice': voz,
      'POST /api/discord/persona': persona,
      'GET /api/discord/foto': function (req, res, u) { return foto(res, String(u.searchParams.get('id') || ''), u.searchParams.get('h')); },
      'POST /api/discord/leave': salir,
      'GET /api/discord/soundboard': sonidos,
      'POST /api/discord/soundboard': sonidos
    },
    cerrar: function () { discord.close(); }
  };
}

module.exports = { crear: crear };
