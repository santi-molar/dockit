'use strict';
// Letras desde LRCLIB (abierto, sin clave):
// búsqueda exacta por título, artista, álbum y duración; si no aparece, búsqueda con tolerancia de ±3 s.
var TX = require('../../idioma');
var H = require('../../http');

var UA = 'Dockit/1.0';

function parecido(a, b) { a = String(a).toLowerCase(); b = String(b).toLowerCase(); return a === b || a.indexOf(b) === 0 || b.indexOf(a) === 0; }

// "[mm:ss.xx] texto" -> [[ms, texto], ...] ordenado. null si no hay marcas suficientes.
function sincronizada(src) {
  if (!src) return null;
  var out = [];
  src.split(/\r?\n/).forEach(function (l) {
    var tags = [], m, re = /\[(\d{1,3}):(\d{2}(?:[.:]\d{1,3})?)\]/g, txt = l.replace(/^(\s*\[[^\]]*\])+/, '').trim();
    while ((m = re.exec(l)) && m.index < 60) tags.push(Math.round((parseInt(m[1], 10) * 60 + parseFloat(m[2].replace(':', '.'))) * 1000));
    if (txt) tags.forEach(function (t) { out.push([t, txt.slice(0, 300)]); });
  });
  out.sort(function (a, b) { return a[0] - b[0]; });
  return out.length >= 3 ? out : null;
}

function crear() {
  var BASE = process.env.LRCLIB_BASE || 'https://lrclib.net', CACHE = new Map();

  async function lr(p) {
    var r = await fetch(BASE + p, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000), redirect: 'error' });
    if (r.status === 404 || r.status === 400) return null;
    if (!r.ok) throw new Error('lrclib ' + r.status);
    return r.json();
  }
  async function buscar(tr, ar, al, du) {
    var q = new URLSearchParams({ track_name: tr, artist_name: ar }), d, l, i;
    if (al) q.set('album_name', al);
    if (du) q.set('duration', du);
    d = await lr('/api/get?' + q);
    if (!d) {
      l = await lr('/api/search?' + new URLSearchParams({ track_name: tr, artist_name: ar }));
      if (l) for (i = 0; i < l.length; i++) if ((!du || Math.abs(l[i].duration - du) <= 3) && parecido(l[i].trackName, tr)) { d = l[i]; break; }
    }
    if (!d) return { text: TX.t('No se encontró la letra de esta canción en LRCLIB.'), synced: null, found: false };
    if (d.instrumental) return { text: TX.t('Tema instrumental (sin letra).'), synced: null, instrumental: true, found: false };
    var sy = sincronizada(d.syncedLyrics);
    var t = (d.plainLyrics || (d.syncedLyrics || '').replace(/^(\[[^\]]*\])+\s*/gm, '')).replace(/\s+$/, '');
    return { text: t || TX.t('No se encontró la letra de esta canción en LRCLIB.'), synced: sy, found: !!t };
  }
  async function ruta(res, u) {
    var g = function (k) { return (u.searchParams.get(k) || '').slice(0, 200); };
    var tr = g('track'), ar = g('artist'), al = g('album'), du = parseInt(u.searchParams.get('duration'), 10) || 0;
    if (!tr) return H.json(res, 400, { error: 'missing_track' });
    var key = [tr, ar, al, du].join('|'), c = CACHE.get(key);
    if (!c) {
      try { c = await buscar(tr, ar, al, du); } catch (e) { return H.json(res, 502, { error: 'upstream_error' }); }
      CACHE.set(key, c); if (CACHE.size > 200) CACHE.delete(CACHE.keys().next().value);
    }
    H.json(res, 200, c);
  }
  return { ruta: ruta };
}

module.exports = { crear: crear, sincronizada: sincronizada };
