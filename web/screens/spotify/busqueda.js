// Spotify › búsqueda (frame 14). Espera 400 ms al escribir (Enter busca ya),
// un contador descarta respuestas viejas, "Todo" pide 8 de cada tipo y elige el mejor resultado por coincidencia del
// nombre (exacto, empieza, contiene); cada filtro pide 10 de su tipo y el primero es el mejor resultado.
(function () {
  'use strict';
  var SK = window.SK, SP = SK.sp, e = SP.e;
  var TIPOS = {
    todo: null,
    canciones: { k: 'tracks', api: 'track', titulo: SK.t('Canciones') }, artistas: { k: 'artists', api: 'artist', titulo: SK.t('Artistas') },
    albumes: { k: 'albums', api: 'album', titulo: SK.t('Álbumes') }, playlists: { k: 'playlists', api: 'playlist', titulo: 'Playlists' },
    podcasts: { k: 'shows', api: 'show', titulo: 'Podcasts' }
  };
  var B = { filtro: 'todo', gen: 0, t: 0, q: '' };

  SP.registrar('busqueda', {
    crear: function (el) {
      B.chips = SK.chips([
        { valor: 'todo', texto: SK.t('Todo') }, { valor: 'canciones', texto: SK.t('Canciones') }, { valor: 'artistas', texto: SK.t('Artistas') },
        { valor: 'albumes', texto: SK.t('Álbumes') }, { valor: 'playlists', texto: 'Playlists' }, { valor: 'podcasts', texto: 'Podcasts' }
      ], 'todo', function (v) { B.filtro = v; buscar(true); }, SK.t('Filtrar resultados'));
      B.chips.el.classList.add('sp-chips');
      el.appendChild(B.chips.el);
      B.vacio = el.appendChild(SK.texto('p', 'sp-nota sp-b-vacio', SK.t('Escribí para buscar canciones, artistas, álbumes, playlists o podcasts.')));
      B.mejor = el.appendChild(SK.el('div', 'tarjeta sp-mejor'));
      B.res = el.appendChild(SK.el('div', 'tarjeta sp-res'));
      B.resT = B.res.appendChild(SK.texto('h3', 'sp-res-t', SK.t('Canciones')));
      B.lista = B.res.appendChild(SK.el('div', 'sp-res-l'));
      pintarVacio(true);
    },
    mostrar: function (d, volviendo) {
      if (!volviendo) { try { SP.el.q.focus(); } catch (er) { /* sin foco */ } }
      if (SP.el.q.value.trim() !== B.q) buscar(true);
      else SP.marcar(B.res);
    },
    ocultar: function () { clearTimeout(B.t); }
  });

  SK.on('sesion', function () { B.q = null; B.gen++; });
  SK.on('sp-escribe', function (ya) {
    clearTimeout(B.t);
    if (SP.vista !== 'busqueda') return;
    if (ya) buscar(true); else B.t = setTimeout(function () { buscar(false); }, 400);
  });

  function pintarVacio(si) {
    B.vacio.classList.toggle('oculto', !si);
    B.mejor.classList.toggle('oculto', si);
    B.res.classList.toggle('oculto', si);
  }
  function buscar(forzar) {
    var q = SP.el.q.value.trim(), g, t;
    clearTimeout(B.t);
    if (!forzar && q === B.q) return;
    g = ++B.gen;
    if (!q) { B.q = q; return pintarVacio(true); }
    if (SK.estado.spotify !== true) {   // sin sesión: aviso en la lista (sin un toast por tecla); al reconectar se vuelve a buscar
      B.q = null;
      pintarVacio(false);
      pintarMejor(null);
      B.resT.textContent = SK.t('Resultados');
      return SP.nota(B.lista, SK.rep.motivo());
    }
    B.q = q;
    pintarVacio(false);
    B.mejor.classList.add('cargando'); B.res.classList.add('cargando');
    t = TIPOS[B.filtro];
    if (!t) {
      SP.get('/search?type=track,artist,album,playlist,show&limit=8&q=' + e(q), 120, function (s, d) {
        var tr, ar, al, pl, sh, mejor;
        if (g !== B.gen) return;
        if (s !== 200 || !d) return fallo(s);
        tr = items(d.tracks); ar = items(d.artists); al = items(d.albums); pl = items(d.playlists); sh = items(d.shows);
        mejor = elegir(q, [tr, ar, al, pl, sh]) || tr[0] || ar[0] || al[0] || pl[0] || sh[0] || null;
        pintarMejor(mejor);
        if (tr.length) lista(tr.slice(0, 6), SK.t('Canciones'));
        else if (ar.length) lista(ar, SK.t('Artistas'));
        else if (al.length) lista(al, SK.t('Álbumes'));
        else if (pl.length) lista(pl, 'Playlists');
        else lista(sh, 'Podcasts');
      });
    } else {
      SP.get('/search?type=' + t.api + '&limit=10&q=' + e(q), 120, function (s, d) {
        var l;
        if (g !== B.gen) return;
        if (s !== 200 || !d) return fallo(s);
        l = items(d[t.k]);
        pintarMejor(l[0] || null);
        lista(l, t.titulo);
      });
    }
  }
  function items(x) { return ((x && x.items) || []).filter(function (o) { return o && o.id; }); }
  function elegir(q, grupos) {
    var nq = SP.norm(q), mejor = null, puntos = -1, i, j, n, p;
    for (i = 0; i < grupos.length; i++) {
      for (j = 0; j < grupos[i].length; j++) {
        n = SP.norm(grupos[i][j].name);
        p = n === nq ? 3 : n.indexOf(nq) === 0 ? 2 : n.indexOf(nq) >= 0 ? 1 : 0;
        if (p > puntos) { puntos = p; mejor = grupos[i][j]; }
      }
      if (puntos === 3) break;
    }
    return puntos > 0 ? mejor : null;
  }
  function fallo(s) {
    B.mejor.classList.remove('cargando'); B.res.classList.remove('cargando');
    pintarMejor(null);
    B.resT.textContent = SK.t('Resultados');
    SP.nota(B.lista, s ? SK.msg(s) : SK.t('No se pudieron cargar los resultados.'));
  }
  var TIPO = { track: SK.t('Canción'), artist: SK.t('Artista'), album: SK.t('Álbum'), playlist: 'Playlist', show: 'Podcast' };
  function pintarMejor(o) {
    var m = B.mejor, art, tap, play;
    m.textContent = '';
    m.classList.remove('cargando');
    m.appendChild(SK.texto('div', 'sp-mejor-k', SK.t('Mejor resultado')));
    if (!o) { m.appendChild(SK.texto('p', 'sp-nota', SK.t('Sin resultados.'))); return; }
    art = o.type === 'artist';
    tap = m.appendChild(SK.el('button', 'btn sp-mejor-abrir'));
    tap.setAttribute('aria-label', SK.t('Abrir {0}', o.name));
    tap.appendChild(SP.tapa(o, 300, 'sp-t180' + (art ? ' redonda' : '')));
    tap.appendChild(SK.texto('span', 'sp-mejor-n', o.name));
    tap.appendChild(SK.texto('span', 'sp-mejor-s', TIPO[o.type] + (art ? '' : ' · ' + (o.type === 'track' || o.type === 'album' ? SK.artistas(o) : o.type === 'show' ? o.publisher || 'Spotify' : (o.owner && o.owner.display_name) || 'Spotify'))));
    tap.addEventListener('click', function () { SP.abrir(o); });
    play = m.appendChild(SK.el('button', 'btn sp-fab', SK.icono('reproducir', 28)));
    play.setAttribute('aria-label', SK.t('Reproducir {0}', o.name));
    play.addEventListener('click', function () { if (o.type === 'track') SP.tocar(o, null); else SP.reproducirTodo(o, false); });
  }
  function lista(l, titulo) {
    var ctx = l.length && l[0].type === 'track' ? { uris: l.map(function (t) { return t.uri; }) } : null;
    B.res.classList.remove('cargando');
    B.resT.textContent = titulo;
    B.lista.textContent = '';
    B.lista.scrollTop = 0;
    if (!l.length) return SP.nota(B.lista, SK.t('Sin resultados.'));
    l.forEach(function (o) {
      B.lista.appendChild(o.type === 'track' ? SP.filaTema(o, null, function () { SP.tocar(o, ctx); }) : SP.filaObjeto(o, function () { SP.abrir(o); }));
    });
    SP.marcar(B.res);
  }
})();
