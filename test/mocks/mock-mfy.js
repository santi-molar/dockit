'use strict';
// Spotify simulado para Made For You: cuentas (/api/token), Web API (/v1) y Pathfinder (/pathfinder/v2/query).
var http = require('http');
var CLIENTE = '65b708073fc0480ea92a077233ca87bd', DJ = '37i9dQZF1EYkqdzj48dyYq';
function id(n) { return ('0000000000000000000000' + n).slice(-22); }
function tarjeta(pid, nombre, extra) { return { content: { data: Object.assign({ __typename: 'Playlist', uri: 'spotify:playlist:' + pid, name: nombre, description: 'Con <a href="spotify:x">Banda</a> &amp; m&#xe1;s&#39;', images: { items: [{ sources: [{ url: 'https://i.scdn.co/image/' + pid, width: 300, height: 300 }] }] } }, extra || {}) } }; }
function secciones(l) { return { data: { homeSections: { sections: [{ sectionItems: { items: l } }] } } }; }

// st: lo que se puede cambiar desde la prueba. st.modo: '' | 'cambio' | 'limite' | 'caido' | 'raro'.
function start() {
  var st = { modo: '', mixesCaidos: false, demora: 0, rechazar: false, n: 0, valido: '', renueva: 0, secciones: 0, listas: 0, idioma: '', pedido: null };
  var srv = http.createServer(function (req, res) {
    var u = new URL(req.url, 'http://x'), body = '';
    req.on('data', function (c) { body += c; });
    req.on('end', function () { if (st.demora) setTimeout(atender, st.demora); else atender(); });
    function atender() {
      function send(s, o, h) { res.writeHead(s, Object.assign({ 'Content-Type': 'application/json' }, h || {})); res.end(JSON.stringify(o)); }
      var f, q, l;
      if (u.pathname === '/api/token') {
        f = new URLSearchParams(body);
        if (f.get('client_id') !== CLIENTE) return send(200, { access_token: 'WEB', refresh_token: 'RWEB', expires_in: 3600, scope: 'x' });
        if (f.get('grant_type') === 'refresh_token') { st.renueva++; if (st.rechazar || f.get('refresh_token') !== 'R' + st.n) return send(400, { error: 'invalid_grant' }); }
        else if (f.get('code') !== 'bien' || !/^[\w-]{43,128}$/.test(f.get('code_verifier') || '')) return send(400, { error: 'invalid_grant' });
        st.n++; st.valido = 'MFY' + st.n;
        return send(200, { access_token: st.valido, refresh_token: 'R' + st.n, expires_in: 3600 });
      }
      if (u.pathname === '/v1/me') return send(200, { id: 'yo', display_name: 'Tester' });
      if (u.pathname === '/v1/me/playlists') return send(200, { items: [1, 2, 3, 4].map(function (n) { return { type: 'playlist', id: id('p' + n), uri: 'spotify:playlist:' + id('p' + n), name: 'Mía ' + n, owner: { id: 'yo' }, images: [] }; }), next: null });
      if (u.pathname !== '/pathfinder/v2/query') return send(404, {});
      if (req.headers.authorization !== 'Bearer ' + st.valido) return send(401, {});
      if (st.modo === 'limite') return send(429, {}, { 'Retry-After': '1' });
      if (st.modo === 'caido') return send(503, {});
      if (st.modo === 'cambio') return send(200, { errors: [{ message: 'PersistedQueryNotFound' }] });
      if (st.modo === 'raro') return send(200, { data: { homeSections: null, playlistV2: { content: { items: 7 } } } });
      q = JSON.parse(body); st.pedido = q; st.idioma = req.headers['accept-language'];
      if (q.operationName === 'homeSection') {
        st.secciones++;
        if (/DAnM3/.test(q.variables.uri)) return st.mixesCaidos ? send(503, {}) : send(200, secciones([tarjeta(id(20), 'Mix de rock'), tarjeta(id(1), 'Repetida'), tarjeta(id(21), 'Mix de los 2000')]));
        l = [tarjeta(id(1), 'Descubrimiento semanal'), tarjeta(DJ, 'DJ'), tarjeta('corta', 'Inválida'), { content: { data: { __typename: 'NotFound' } } }, { content: null }, null];
        for (var i = 2; i < 6; i++) l.push(tarjeta(id(i), 'Mix diario ' + (i - 1)));
        l.push(tarjeta(id(9), 'Sin tapa', { images: { items: [{ sources: [{ url: 'http://inseguro/x' }] }] }, description: null }));
        return send(200, secciones(l));
      }
      st.listas++;
      l = [];
      for (var k = 1; k <= 30; k++) l.push({ itemV2: { data: { __typename: 'Track', uri: 'spotify:track:' + id('t' + k), name: 'Tema ' + k, trackDuration: { totalMilliseconds: 180000 }, artists: { items: [{ profile: { name: 'Banda ' + k } }] }, albumOfTrack: { name: 'Disco', uri: 'spotify:album:x', coverArt: { sources: [{ url: 'https://i.scdn.co/image/a', width: 64, height: 64 }] } } } } });
      l.push({ itemV2: { data: { __typename: 'Episode', uri: 'spotify:episode:' + id('e1'), name: 'Un podcast' } } }, null);
      send(200, { data: { playlistV2: { content: { totalCount: 32, items: l } } } });
    }
  });
  return new Promise(function (ok) { srv.listen(0, '127.0.0.1', function () { ok({ st: st, url: 'http://127.0.0.1:' + srv.address().port, cerrar: function () { srv.close(); } }); }); });
}
module.exports = { start: start, id: id, DJ: DJ };
