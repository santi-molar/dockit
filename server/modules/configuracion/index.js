'use strict';
// Configuración desde la página de la PC (/pc): leerla, cambiarla y buscar la ciudad del clima.
// Solo la PC o el cable, menos GET /api/interfaz, que es lo que un dispositivo necesita para dibujarse (wifi/permisos.js).
var TX = require('../../idioma');
var H = require('../../http'), config = require('../../config');

var GEO = process.env.DOCKIT_GEO_BASE || 'https://geocoding-api.open-meteo.com';

function crear(ctx) {
  var json = H.json;

  // Ciudades por nombre con el buscador de Open-Meteo (sin clave). Devuelve hasta 8, ya listas para guardar.
  async function ciudades(res, u) {
    var q = String(u.searchParams.get('q') || '').trim().slice(0, 80), r, d;
    if (q.length < 2) return json(res, 200, { resultados: [] });
    try {
      r = await fetch(GEO + '/v1/search?' + new URLSearchParams({ name: q, count: '8', language: TX.actual(), format: 'json' }), { signal: AbortSignal.timeout(6000), redirect: 'error' });
      if (!r.ok) throw new Error('http ' + r.status);
      d = await r.json();
    } catch (e) { return json(res, 502, { error: 'geo_unavailable', reason: TX.t('No se pudo buscar la ciudad: revisá la conexión a internet de la PC.') }); }
    // Lo que llega de afuera se valida: texto acotado y coordenadas en rango.
    function txt(v) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80) : ''; }
    json(res, 200, {
      resultados: (d && Array.isArray(d.results) ? d.results : []).filter(function (x) {
        return x && typeof x.latitude === 'number' && typeof x.longitude === 'number' && Math.abs(x.latitude) <= 90 && Math.abs(x.longitude) <= 180 && txt(x.name);
      }).map(function (x) {
        return { ciudad: txt(x.name), zona: [txt(x.admin1), txt(x.country)].filter(Boolean).join(', '), lat: x.latitude, lon: x.longitude };
      })
    });
  }

  function estado() {
    var c = config.get();
    c.spotify.redirect = 'http://' + ctx.cfg.HOST + ':' + ctx.cfg.PUERTO + '/callback';
    c.idiomaEnUso = TX.actual();
    c.version = ctx.version;
    return c;
  }

  return {
    rutas: {
      'GET /api/interfaz': function (req, res) { json(res, 200, config.interfaz()); },
      'GET /api/config': function (req, res) { json(res, 200, estado()); },
      'POST /api/config': async function (req, res) {
        var b = await H.leerJson(req, 131072), r;   // los diseños guardados van todos juntos
        if (!b) return json(res, 400, { error: 'bad_json' });
        r = config.set(b);
        if (r.error) return json(res, r.error === 'save_failed' ? 500 : 400, { error: r.error });
        json(res, 200, estado());
      },
      'GET /api/config/ciudades': function (req, res, u) { return ciudades(res, u); }
    }
  };
}

module.exports = { crear: crear };
