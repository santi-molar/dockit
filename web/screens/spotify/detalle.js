// Spotify › detalle (frame 15): playlist, álbum, artista (con la foto redonda, GUIA-ESTILO.md §9) y Tus Me Gusta.
// Rutas y textos de error de cada tipo, Me Gusta se reproduce como lista armada con las filas cargadas, la duración total aparece recién con todas las
// canciones leídas, y Me gusta de la playlist o el álbum (/me/library). Las páginas siguientes (de a 50) se piden al
// acercarse al final de la lista.
(function () {
  'use strict';
  var SK = window.SK, SP = SK.sp, e = SP.e;
  var D = { gen: 0, o: null, items: [], total: 0, sig: null, vuelo: 0, uris: null };
  SK.on('sesion', function () { D.gen++; D.o = null; });

  SP.registrar('detalle', {
    crear: function (el) {
      var bt;
      D.izq = el.appendChild(SK.el('div', 'tarjeta sp-izq sp-det-izq'));
      D.tapa = D.izq.appendChild(SK.el('div', 'sp-det-tapa'));
      D.nombre = D.izq.appendChild(SK.el('div', 'sp-det-n'));
      D.meta = D.izq.appendChild(SK.el('div', 'sp-det-m'));
      bt = D.izq.appendChild(SK.el('div', 'sp-det-bt'));
      D.play = bt.appendChild(SK.el('button', 'btn sp-fab', SK.icono('reproducir', 28)));
      D.play.setAttribute('aria-label', SK.t('Reproducir'));
      D.play.addEventListener('click', function () { todo(false); });
      D.alea = bt.appendChild(SK.el('button', 'btn sp-redondo sp-r3', SK.icono('aleatorio', 24)));
      D.alea.setAttribute('aria-label', SK.t('Reproducir en aleatorio'));
      D.alea.addEventListener('click', function () { todo(true); });
      D.gusta = bt.appendChild(SK.el('button', 'btn sp-redondo sp-r3'));
      D.gusta.addEventListener('click', alternarGusta);
      D.der = el.appendChild(SK.el('div', 'tarjeta sp-der sp-det-der'));
      D.lista = D.der.appendChild(SK.el('div', 'sp-det-l'));
      D.lista.addEventListener('scroll', function () {
        if (D.sig && !D.vuelo && Date.now() >= SK.estado.bloqueoHasta && D.lista.scrollTop + D.lista.clientHeight > D.lista.scrollHeight - 400) pagina();
      }, { passive: true });
    },
    mostrar: function (o, volviendo) {
      if (volviendo && D.o === o) return SP.marcar(D.lista);
      abrir(o);
    }
  });

  function tipo(o) { return o.type === 'artist' ? SK.t('Artista') : o.type === 'album' ? SK.t('Álbum') : 'Playlist'; }
  function url(o) {
    return o.type === 'album' ? '/albums/' + o.id + '/tracks?limit=50' : o.type === 'playlist' ? '/playlists/' + o.id + '/items?limit=50' :
      o.type === 'artist' ? '/artists/' + o.id + '/albums?include_groups=album,single&limit=10' : '/me/tracks?limit=50';
  }
  // Cada respuesta se lleva a una lista de canciones (o de álbumes, para un artista).
  function aItems(o, d) {
    var l = (d && d.items) || [];
    if (o.source === 'mfy') return l;
    if (o.type === 'playlist') l = l.map(function (x) { return x && (x.item || x.track); }).filter(function (t) { return t && t.type === 'track' && t.uri; });
    else if (o.type === 'liked') l = l.map(function (x) { return x && x.track; }).filter(function (t) { return t && t.uri; });
    else if (o.type === 'album') l = l.map(function (t) { if (t && !t.album) t.album = { name: o.name, images: o.images, uri: o.uri }; return t; }).filter(Boolean);
    else l = l.filter(function (x) { return x && x.id; });
    return l;
  }

  function abrir(o) {
    var art = o.type === 'artist', g = ++D.gen;
    D.o = o; D.items = []; D.total = 0; D.sig = null; D.vuelo = 0; D.uris = o.type === 'liked' ? [] : null;
    D.tapa.textContent = '';
    D.tapa.className = 'sp-det-tapa' + (art ? ' redonda' : '');
    D.tapa.appendChild(o.type === 'liked' ? SP.tapaMeGusta(110, 'sp-det-img') : SP.tapa(o, 640, 'sp-det-img'));
    D.nombre.textContent = o.type === 'liked' ? SK.t('Canciones que te gustan') : o.name;   // frame 15
    D.meta.textContent = metaBase(o);
    D.play.setAttribute('aria-label', SK.t('Reproducir {0}', o.name));
    D.gusta.classList.add('oculto');
    if ((o.type === 'playlist' || o.type === 'album') && o.uri) verGusta(o, g);
    D.lista.textContent = '';
    D.lista.scrollTop = 0;
    SP.nota(D.lista, SK.t('Cargando…'));
    D.vuelo = 1;
    if (o.source === 'mfy') return mfy(o, g);
    SP.get(url(o), 300, function (s, d) { recibir(g, s, d, true); });
  }
  function pagina() {
    var g = D.gen;
    D.vuelo = 1;
    SK.req('GET', D.sig, null, function (s, d) { recibir(g, s, d, false); });
  }
  function recibir(g, s, d, primera) {
    var o = D.o, l;
    if (g !== D.gen) return;
    D.vuelo = 0;
    if (s !== 200 || !d) {
      if (primera) { SP.nota(D.lista, error(o, s)); D.sig = null; }
      else SK.toast(SK.msg(s));   // una página siguiente que falla se reintenta en el próximo desplazamiento
      return;
    }
    if (primera) D.lista.textContent = '';
    l = aItems(o, d);
    D.total = d.total != null ? d.total : o.type === 'album' ? o.total_tracks || 0 : D.total;
    D.sig = d.next || null;
    agregar(l);
    if (primera && !l.length && !D.sig) SP.nota(D.lista, o.type === 'artist' ? SK.t('Este artista no tiene álbumes.') : o.type === 'liked' ? SK.t('Todavía no tenés canciones con Me gusta.') : SK.t('Esta playlist está vacía.'));
    meta();
  }
  // Made For You: un solo pedido, sin páginas.
  function mfy(o, g) {
    SK.lx('GET', '/api/mfy/playlist?id=' + e(o.id), null, function (s, d) {
      if (g !== D.gen) return;
      if (s === 200 && d && d.items && d.items.length) return recibir(g, s, d, true);
      D.vuelo = 0;
      SP.nota(D.lista, s === 0 ? SK.msg(s) : SK.t('No se pudieron leer las canciones de esta playlist. Podés reproducirla completa con el botón.'));
    });
  }
  function error(o, s) {
    if (o.type === 'playlist') return s === 404 ? SK.t('La playlist ya no existe.') : s === 403 ? SK.t('Spotify solo deja listar las canciones de playlists propias o colaborativas. Podés reproducirla completa con el botón.') : SK.msg(s);
    return SK.msg(s);
  }
  function agregar(l) {
    var o = D.o, ctx = D.uris ? { uris: D.uris } : o.uri ? { uri: o.uri } : null, fr = document.createDocumentFragment();
    l.forEach(function (x) {
      var n = D.items.push(x);
      if (o.type === 'artist') return fr.appendChild(SP.filaObjeto(x, function () { SP.ir('detalle', x); }));
      if (D.uris) D.uris.push(x.uri);
      fr.appendChild(SP.filaTema(x, n, function () { SP.tocar(x, ctx); }));
    });
    D.lista.appendChild(fr);
    SP.marcar(D.lista);
  }

  function metaBase(o) {
    var n;
    if (o.type === 'artist') return o.followers && o.followers.total ? (SK.movil ? '' : SK.t('Artista') + ' · ') + SK.t('{0} seguidores', SP.mil(o.followers.total)) : SK.t('Artista');
    if (o.type === 'liked') return 'Playlist';
    n = (o.tracks && o.tracks.total) || (o.items && o.items.total) || o.total_tracks || 0;
    return datos(o, n);
  }
  // "Álbum · Artista · 12 canciones"; en el celular entra una línea corta: solo las canciones.
  function datos(o, n) {
    if (SK.movil && n) return canciones(n);
    return tipo(o) + (o.type === 'album' && SK.artistas(o) ? ' · ' + SK.artistas(o) : '') + (n ? ' · ' + canciones(n) : '');
  }
  function canciones(n) { return SK.t(n === 1 ? '{0} canción' : '{0} canciones', SP.mil(n)); }
  function duracion(ms) {
    var m = Math.round(ms / 60000);
    return m < 1 ? '< 1 min' : m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min';
  }
  // "Playlist · 128 canciones · 7 h 32 min": la duración solo con todas las canciones leídas.
  function meta() {
    var o = D.o, n = D.total || D.items.length, suma = 0;
    if (o.type === 'artist') return;
    D.items.forEach(function (t) { suma += t.duration_ms || 0; });
    D.meta.textContent = datos(o, n) +
      (n && D.items.length >= n && suma ? ' · ' + duracion(suma) : '');
  }

  function todo(aleatorio) {
    var o = D.o;
    if (!o) return;
    if (o.type === 'liked') {
      if (!D.uris || !D.uris.length) return SK.toast(SK.t('Esperá a que cargue la lista'));
      return SP.reproducirTodo(o, aleatorio, D.uris);
    }
    SP.reproducirTodo(o, aleatorio);
  }

  // Me gusta de la playlist o el álbum (se guarda en tu biblioteca de Spotify).
  function pintarGusta(si) {
    D.gusta.classList.remove('oculto');
    D.gusta.setAttribute('aria-pressed', si ? 'true' : 'false');
    D.gusta.setAttribute('aria-label', si ? SK.t('Quitar de tu biblioteca') : SK.t('Guardar en tu biblioteca'));
    D.gusta.innerHTML = SK.icono(si ? 'me-gusta' : 'me-gusta-no', 24);
  }
  function verGusta(o, g) {
    SK.req('GET', '/me/library/contains?uris=' + e(o.uri), null, function (s, d) {
      if (g !== D.gen) return;
      if (s === 200 && d && d.length != null) pintarGusta(!!d[0]);
    });
  }
  function alternarGusta() {
    var o = D.o, si = D.gusta.getAttribute('aria-pressed') !== 'true', g = D.gen;
    if (!o || !o.uri) return;
    pintarGusta(si);
    SK.req(si ? 'PUT' : 'DELETE', '/me/library?uris=' + e(o.uri), null, function (s) {
      if (s >= 200 && s < 300) { SK.toast(si ? SK.t('Se guardó en tu biblioteca') : SK.t('Se quitó de tu biblioteca')); return; }
      if (g === D.gen) pintarGusta(!si);
      SK.toast(s === 403 ? SK.t('Falta el permiso de biblioteca: reconectá Spotify desde la PC') : SK.msg(s));
    });
  }
})();
