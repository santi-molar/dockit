'use strict';
// Mezclador de audio de Windows (ayudante mixer.ps1 vía mixer.js).
// Corrección (AUDITORIA.md §2.3): las salidas de audio quedan bajo /api/mixer/devices y /api/mixer/default,
// la ruta que pedía el frontend viejo (el servidor viejo las tenía en /api/audio/*, por eso nunca aparecía la salida).
var H = require('../../http'), mixer = require('./mixer'), plataforma = require('../../plataforma');

var CLAVE = /^[^\u0000-\u001f"\\]{1,80}$/, DISPOSITIVO = plataforma.LINUX ? /^[\w.:+@~{}\-]{3,200}$/ : /^\{[0-9A-Fa-f.\-]+\}\.\{[0-9A-Fa-f\-]+\}$/;

function crear() {
  var json = H.json, LISTA = { t: 0, body: null };
  function error(res, e) { json(res, 503, { error: e.code || 'mixer_error', detail: e.message }); }

  // Caché de 600 ms: un sondeo no encola un 'list' detrás de cada cambio de volumen.
  async function lista(req, res) {
    if (!mixer.supported()) return json(res, 200, { supported: false, reason: mixer.reason() });
    if (LISTA.body && Date.now() - LISTA.t < 600) return json(res, 200, LISTA.body);
    try {
      var r = await mixer.request('list');
      if (!r.ok) return json(res, 503, { error: 'mixer_error', detail: r.error });
      delete r.id; r.supported = true; LISTA.body = r; LISTA.t = Date.now(); json(res, 200, r);
    } catch (e) { error(res, e); }
  }
  async function salidas(req, res) {
    if (!mixer.supported()) return json(res, 200, { supported: false, reason: mixer.reason() });
    try {
      var r = await mixer.request('devices');
      if (!r.ok) return json(res, 503, { error: 'mixer_error', detail: r.error });
      delete r.id; r.supported = true; json(res, 200, r);
    } catch (e) { error(res, e); }
  }
  async function salidaPredeterminada(req, res) {
    var b = await H.leerJson(req, 2048);
    if (!b) return json(res, 400, { error: 'bad_json' });
    if (typeof b.id !== 'string' || !DISPOSITIVO.test(b.id)) return json(res, 400, { error: 'bad_id' });
    try {
      var r = await mixer.request('setdefault', { key: b.id });
      if (!r.ok) return json(res, r.code === 'not_found' ? 404 : 502, { error: r.code || 'mixer_error', detail: r.error });
      json(res, 200, { ok: true, default: r.default });
    } catch (e) { error(res, e); }
  }
  function cambiar(op) {
    return async function (req, res) {
      var b = await H.leerJson(req, 2048);
      if (!b) return json(res, 400, { error: 'bad_json' });
      if (typeof b.key !== 'string' || !CLAVE.test(b.key)) return json(res, 400, { error: 'bad_key' });
      if (op === 'volume' && !(typeof b.volume === 'number' && isFinite(b.volume) && b.volume >= 0 && b.volume <= 100)) return json(res, 400, { error: 'bad_volume' });
      if (op === 'mute' && typeof b.mute !== 'boolean') return json(res, 400, { error: 'bad_mute' });
      try {
        var r = await mixer.request(op, { key: b.key, volume: b.volume, mute: b.mute });
        if (!r.ok) return json(res, r.code === 'not_found' ? 404 : 502, { error: r.code || 'mixer_error', detail: r.error });
        LISTA.body = null; // la próxima lectura refleja el cambio
        json(res, 200, { ok: true });
      } catch (e) { error(res, e); }
    };
  }

  return {
    rutas: {
      'GET /api/mixer': lista,
      'GET /api/mixer/devices': salidas,
      'POST /api/mixer/default': salidaPredeterminada,
      'POST /api/mixer/volume': cambiar('volume'),
      'POST /api/mixer/mute': cambiar('mute')
    },
    calentar: function () { mixer.warm(); }
  };
}

module.exports = { crear: crear };
