// Spotify: widget de Inicio (GUIA-ESTILO.md §13). En el celular, siempre medio (y en 2 × 2, 3 canciones). Medio: las 4 que siguen, para mirar. Ancho:
// Cola (al tocar una, se salta hasta ella) y Playlists (las 4 elegidas en la PC, config.interfaz.playlists; sin elegir,
// las primeras). Se lee con el widget a la vista: al cambiar de canción, al agregar algo a la cola y cada 30 s.
(function () {
  'use strict';
  var SK = window.SK, R = SK.rep, E = SK.estado, el = {}, reloj = 0, CADA = 30000, MAX = 4;
  var M = { ver: 'cola', ancho: null, cola: null, nota: '', vuelo: 0, firma: '', saltando: false, pls: null, plsAt: 0, plsNota: '', gen: 0, lectura: 0 };

  function activo() { return SK.lugares.fijo('spotify') && SK.widgets.visible() && !el.raiz.classList.contains('tapado'); }

  // ---------- Datos ----------
  function leer() {
    var n;
    clearTimeout(reloj);
    if (!activo()) return;
    reloj = setTimeout(leer, CADA);
    if (E.spotify !== true) return pintar();
    if (M.ancho && M.ver === 'pls') return leerPlaylists();
    if (M.saltando || Date.now() < E.bloqueoHasta) return;
    if (M.vuelo && Date.now() - M.vuelo < 6000) { clearTimeout(reloj); reloj = setTimeout(leer, 1000); return; }
    M.vuelo = Date.now(); n = ++M.lectura;
    SK.req('GET', '/me/player/queue', null, function (s, d) {
      if (n !== M.lectura) return;   // salió antes de saltar o de cambiar de cuenta
      M.vuelo = 0;
      if (s === 200 || s === 204) {
        M.cola = temas(d).slice(0, MAX);
        M.nota = '';
      } else if (!M.cola) M.nota = SK.msg(s);   // un fallo suelto no borra lo que se ve
      pintar();
    });
  }
  function temas(d) { return ((d && d.queue) || []).filter(function (t) { return t && t.uri; }); }
  function leerPlaylists() {
    var ids = SK.interfaz().playlists || [], g, todas = [];
    if (M.pls && Date.now() - M.plsAt < 600000) return pintar();
    g = ++M.gen;
    (function pagina(u, n) {
      SK.req('GET', u, null, function (s, d) {
        var faltan;
        if (g !== M.gen) return;
        if (s !== 200) { if (!M.pls) M.plsNota = SK.msg(s); return pintar(); }
        todas = todas.concat(((d && d.items) || []).filter(function (p) { return p && p.id && p.uri; }));
        faltan = ids.some(function (id) { return !todas.some(function (p) { return p.id === id; }); });
        if (faltan && d.next && n < 20) return pagina(d.next.replace(/^https:\/\/api\.spotify\.com\/v1/, ''), n + 1);
        M.pls = ids.map(function (id) { return todas.filter(function (p) { return p.id === id; })[0]; }).filter(Boolean);
        if (!M.pls.length) M.pls = todas.slice(0, MAX);   // sin elegir, o las elegidas ya no están
        M.plsAt = Date.now(); M.plsNota = '';
        pintar();
      });
    })('/me/playlists?limit=50', 1);
  }

  // La API no deja elegir una canción de la cola: se pasa a la siguiente las veces que haga falta, y así el resto queda
  // igual. Antes se relee la cola, porque lo dibujado puede estar viejo. i: el lugar en que se veía, por si está repetida.
  function saltar(uri, i) {
    var n;
    if (M.saltando || !SK.sp.listo()) return;
    M.saltando = true; M.lectura++; M.vuelo = 0;
    function fin(s) {
      M.saltando = false;
      if (s < 200 || s >= 300) SK.toast(SK.msg(s));
      setTimeout(R.sondear, 400);
      setTimeout(leer, 900);
    }
    function otra() { SK.req('POST', '/me/player/next', null, function (s) { if (s >= 200 && s < 300 && --n > 0) otra(); else fin(s); }); }
    SK.req('GET', '/me/player/queue', null, function (s, d) {
      var l = temas(d), k = -1;
      if (s !== 200) return fin(s);
      l.forEach(function (t, j) { if (t.uri === uri && (k < 0 || Math.abs(j - i) < Math.abs(k - i))) k = j; });
      n = k + 1;
      if (n) otra(); else fin(200);   // ya no está: solo se actualiza la lista
    });
  }

  // ---------- Dibujo: solo si cambió algo ----------
  function pintar() {
    var ancho = !el.raiz.classList.contains('medio'), pls = ancho && M.ver === 'pls', l = pls ? M.pls : M.cola, nota, firma;
    if (!SK.lugares.fijo('spotify')) return;
    nota = E.spotify !== true ? (E.spotify === null ? SK.t('Cargando…') : R.motivo()) : pls && M.plsNota || !pls && M.nota ||
      (!l ? SK.t('Cargando…') : !l.length ? (pls ? SK.t('No tenés playlists.') : SK.t('No hay canciones en la cola.')) : '');
    firma = JSON.stringify([ancho, M.ver, nota, nota ? 0 : l.map(function (o) { return [o.uri, o.name, SK.imagen(o, 300)]; })]);
    M.ancho = ancho;
    if (firma === M.firma) return;
    M.firma = firma;
    el.cola.setAttribute('aria-pressed', pls ? 'false' : 'true');
    el.pls.setAttribute('aria-pressed', pls ? 'true' : 'false');
    el.lista.className = 'mu-lista' + (pls && !nota ? ' mu-cuadros' : '');
    if (nota) return SK.sp.nota(el.lista, nota);
    el.lista.textContent = '';
    l.forEach(function (o, i) { el.lista.appendChild(pls ? cuadro(o) : fila(o, i, ancho)); });
  }
  function fila(t, i, ancho) {
    var f = SK.el(ancho ? 'button' : 'div', ancho ? 'btn mu-fila' : 'mu-fila'), tx;
    f.appendChild(SK.sp.tapa(t, 64, 'mu-tapa'));
    tx = f.appendChild(SK.el('span', 'mu-tx'));
    tx.appendChild(SK.texto('span', 'mu-n', t.name));
    tx.appendChild(SK.texto('span', 'mu-a', SK.artistas(t)));
    if (!ancho) return f;
    f.appendChild(SK.texto('span', 'mu-dur', SK.mt(t.duration_ms)));
    f.setAttribute('aria-label', SK.t('Reproducir {0}', t.name));
    f.addEventListener('click', function () { saltar(t.uri, i); });
    return f;
  }
  function cuadro(p) {
    var b = SK.el('button', 'btn mu-cuadro');
    b.appendChild(SK.sp.tapa(p, 300, 'mu-portada'));
    b.appendChild(SK.texto('span', 'mu-cn', p.name));
    b.setAttribute('aria-label', SK.t('Reproducir {0}', p.name));
    b.addEventListener('click', function () { SK.sp.reproducirTodo(p, false); });
    return b;
  }
  function solapa(caja, ver, texto) {
    var b = caja.appendChild(SK.texto('button', 'btn chip', texto));
    b.addEventListener('click', function () { if (M.ver === ver) return; M.ver = ver; pintar(); leer(); });
    return b;
  }

  // Lo llama inicio.js al ubicar los widgets, y los cambios de pantalla.
  function latir() {
    clearTimeout(reloj);
    if (!activo()) return;
    pintar();
    reloj = setTimeout(leer, M.cola ? SK.ENTRADA : 0);
  }
  SK.wgSpotify = { latir: latir, crear: function (raiz) {
    var c;
    el.raiz = raiz;
    raiz.classList.add('tarjeta');
    raiz.setAttribute('role', 'group');
    raiz.setAttribute('aria-label', 'Spotify');
    raiz.appendChild(SK.texto('div', 'mu-tit', SK.t('A continuación')));
    c = raiz.appendChild(SK.el('div', 'mu-solapas'));
    el.cola = solapa(c, 'cola', SK.t('Cola'));
    el.pls = solapa(c, 'pls', 'Playlists');
    el.lista = raiz.appendChild(SK.el('div', 'mu-lista'));
    ['pantalla', 'suspension'].forEach(function (n) { SK.on(n, latir); });
    document.addEventListener('visibilitychange', latir);
    SK.on('sesion', function (si) { if (!si) { M.cola = M.pls = null; M.gen++; M.lectura++; M.vuelo = 0; } latir(); });
    SK.on('cancion', function () { if (activo() && !M.saltando) { clearTimeout(reloj); reloj = setTimeout(leer, 600); } });
    SK.on('sp-cola', function () { if (activo()) leer(); });
    SK.on('preferencias', function (k) { if (k === 'playlists') { M.pls = null; M.gen++; latir(); } });
  } };
})();
