'use strict';
// Discord por RPC local (rpc.js): micrófono, ensordecer, canal de voz y soundboard. Opcional: cada usuario crea su app de
// Discord y pega sus datos en /pc (config.discord). Conectar, desconectar y los datos de la app, solo desde la PC o el cable.
var TX = require('../../idioma');
var crypto = require('crypto'), H = require('../../http'), rpcLib = require('./rpc');

function crear(ctx) {
  var json = H.json, E = process.env, log = ctx.log, discord, firma;
  // DISCORD_API_BASE, DISCORD_IPC_DIR y DISCORD_RETRY_MS son para las pruebas.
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

  async function salir(req, res) {
    try { json(res, 200, await discord.leaveChannel()); }
    catch (e) { json(res, e.code === 'not_ready' ? 409 : e.code === 'timeout' ? 504 : 502, { error: e.code || 'discord_error', detail: e.message, state: discord.status().state }); }
  }

  return {
    rutas: {
      // Con v (la marca de la última respuesta) contesta recién cuando algo cambió, o a los 12 s.
      'GET /api/discord': function (req, res, u) {
        var v = u.searchParams.get('v');
        H.esperar(req, res, !!v, function () {
          var d = discord.status();
          return Object.assign({}, d, { v: crypto.createHash('sha1').update(JSON.stringify(d)).digest('hex').slice(0, 12) });
        }, function (d) { return d.v !== v; });
      },
      'POST /api/discord/connect': conectar,
      'POST /api/discord/voice': voz,
      'POST /api/discord/leave': salir,
      'GET /api/discord/soundboard': sonidos,
      'POST /api/discord/soundboard': sonidos
    },
    cerrar: function () { discord.close(); }
  };
}

module.exports = { crear: crear };
