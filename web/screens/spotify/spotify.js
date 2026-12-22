// Spotify (frames 13–17). Esta parte arma la pantalla: barra de arriba (Volver, búsqueda, Cola, Dispositivos), la pila
// de vistas internas (inicio, busqueda, detalle, cola) y lo que comparten (filas, portadas, reproducir, agregar a la
// cola). Las vistas se registran con SK.sp.registrar(nombre, { crear(el), mostrar(dato, volviendo), ocultar() }).
// Lógica:
// - una canción se reproduce dentro de su contexto (playlist, álbum) desde ella; si Spotify lo rechaza, sola;
// - una canción suelta apaga el aleatorio y suena sin el resto del álbum;
// - "Tus playlists": /me/playlists de a 50, solo las propias (la API ya no deja leer las seguidas);
// - "Recomendado para vos" es Made For You (/api/mfy, opcional); si no hay, la sección no se muestra.
(function () {
  'use strict';
  var SK = window.SK, E = SK.estado, R = SK.rep;
  var SP = SK.sp = { vista: null, dato: null, pila: [], el: {}, vistas: {}, oculta: 0 };
  var e = SP.e = encodeURIComponent;

  // ---------- utilidades ----------
  SP.norm = function (s) {
    s = String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    return s.replace(/\s+/g, ' ').trim();
  };
  SP.mil = SK.miles;
  SP.listo = function () { return !R.sinSesion(); };

  // GET a Spotify con memoria corta en la tablet (volver atrás no espera a la red) y un solo pedido en vuelo por URL.
  var MEMO = {}, VUELO = {}, NMEMO = 0;
  SP.get = function (u, ttl, cb) {
    var m = MEMO[u];
    if (m && Date.now() - m.t < ttl * 1000) return cb(200, m.d);
    if (VUELO[u]) return VUELO[u].push(cb);
    VUELO[u] = [cb];
    SK.req('GET', u, null, function (s, d) {
      var l = VUELO[u];
      delete VUELO[u];
      if (s === 200 && d) {
        if (++NMEMO > 80) { MEMO = {}; NMEMO = 0; }
        MEMO[u] = { t: Date.now(), d: d };
      }
      l.forEach(function (f) { f(s, d); });
    });
  };
  SP.olvidar = function () { MEMO = {}; NMEMO = 0; };

  // Portada: fondo --surface-3 y la imagen encima; si no carga, queda el fondo (o se avisa con alFallar).
  SP.tapa = function (o, ancho, clase, alFallar) {
    var t = SK.el('span', 'sp-tapa' + (clase ? ' ' + clase : '')), u = SK.imagen(o, ancho), im;
    if (u) {
      im = t.appendChild(SK.el('img'));
      im.alt = '';
      im.setAttribute('loading', 'lazy');
      im.addEventListener('error', function () { if (im.parentNode) t.removeChild(im); if (alFallar) alFallar(); });
      im.src = u;
    } else if (alFallar) alFallar();
    return t;
  };
  SP.tapaMeGusta = function (tam, clase) { return SK.el('span', 'sp-tapa sp-megusta ' + (clase || ''), SK.icono('me-gusta', tam)); };

  SP.sub = function (o) {
    var ty = o.type;
    if (ty === 'track' || ty === 'episode') return SK.artistas(o);
    if (ty === 'artist') return SK.t('Artista');
    if (ty === 'album') return (o.album_type === 'single' ? SK.t('Sencillo') : SK.t('Álbum')) + (o.release_date ? ' · ' + o.release_date.slice(0, 4) : SK.artistas(o) ? ' · ' + SK.artistas(o) : '');
    if (ty === 'playlist') return 'Playlist · ' + ((o.owner && o.owner.display_name) || 'Spotify');
    if (ty === 'show') return 'Podcast · ' + (o.publisher || 'Spotify');
    return '';
  };

  // ---------- reproducir ----------
  SP.reproducir = function (cuerpo, mal) {
    if (!SP.listo()) return;
    R.conEquipo(function (id) { R.cmd('PUT', '/me/player/play?device_id=' + e(id), cuerpo, null, mal); });
  };
  function mal(s) { SK.toast(SK.msg(s)); }
  // ctx: { uri } (playlist o álbum) | { uris: [...] } (lista armada en la tablet) | null (canción suelta).
  SP.tocar = function (t, ctx) {
    var i;
    if (!t || !t.uri) return;
    if (ctx && ctx.uri) {
      return SP.reproducir({ context_uri: ctx.uri, offset: { uri: t.uri } }, function (s) {
        if (s === 400 || s === 403 || s === 404) SP.reproducir({ uris: [t.uri] }, mal); else mal(s);
      });
    }
    if (ctx && ctx.uris) {
      i = Math.max(0, ctx.uris.indexOf(t.uri));
      return SP.reproducir({ uris: ctx.uris.slice(i, i + 100) }, mal);
    }
    soloTema(t);
  };
  function soloTema(t) {
    function va() {
      SP.reproducir({ uris: [t.uri] }, function (s) {
        if ((s === 400 || s === 403 || s === 404) && t.album && t.album.uri) SP.reproducir({ context_uri: t.album.uri, offset: { uri: t.uri } }, mal);
        else mal(s);
      });
    }
    if (!SP.listo()) return;
    if (R.d && R.d.shuffle_state) { R.d.shuffle_state = false; R.cmd('PUT', '/me/player/shuffle?state=false', null, va, va); }
    else va();
  }
  // Playlist, álbum, artista o podcast completo; con aleatorio, lo prende antes.
  SP.reproducirTodo = function (o, aleatorio, uris) {
    function va() { if (uris) SP.reproducir({ uris: uris.slice(0, 100) }, mal); else SP.reproducir({ context_uri: o.uri }, mal); }
    if (!SP.listo() || (!o.uri && !uris)) return;
    if (!aleatorio) return va();
    R.conEquipo(function (id) { R.cmd('PUT', '/me/player/shuffle?state=true&device_id=' + e(id), null, va, va); });
  };
  SP.encolar = function (t) {
    if (!SP.listo()) return;
    R.conEquipo(function (id) {
      SK.req('POST', '/me/player/queue?uri=' + e(t.uri) + '&device_id=' + e(id), null, function (s) {
        var ok = s >= 200 && s < 300;
        SK.toast(ok ? SK.t('Agregada a la cola') : SK.msg(s));
        if (ok) setTimeout(function () { SK.emit('sp-cola'); }, 600);
      });
    });
  };
  // Abre lo que se tocó: canción → suena; podcast → suena; el resto → detalle.
  SP.abrir = function (o, ctx) {
    if (!o) return;
    if (o.type === 'track' || o.type === 'episode') return SP.tocar(o, ctx);
    if (o.type === 'show') return SP.reproducirTodo(o, false);
    SP.ir('detalle', o);
  };

  // ---------- filas (frames 14–16) ----------
  // Canción: [número] portada 48, título y artistas, duración y ⋮ (agrega a la cola).
  SP.filaTema = function (t, n, alTocar, sinMenu) {
    var f = SK.el('div', 'sp-fila'), tx, m;
    f.setAttribute('role', 'button');
    f.setAttribute('tabindex', '0');
    if (t.id && alTocar) f.setAttribute('data-tid', t.id);   // la cola (sin toque) no marca lo que suena
    if (n != null) { f.appendChild(SK.texto('span', 'sp-num', String(n))).setAttribute('data-n', n); }
    f.appendChild(SP.tapa(t, 64, 'sp-t48'));
    tx = f.appendChild(SK.el('span', 'sp-fila-tx'));
    tx.appendChild(SK.texto('span', 'sp-fila-t', t.name));
    tx.appendChild(SK.texto('span', 'sp-fila-s', SK.artistas(t)));
    f.appendChild(SK.texto('span', 'sp-dur', SK.mt(t.duration_ms)));
    if (!sinMenu) {
      m = f.appendChild(SK.el('button', 'btn sp-mas', SK.icono('mas', 22)));
      m.setAttribute('aria-label', SK.t('Agregar {0} a la cola', t.name));
      m.addEventListener('click', function (ev) { ev.stopPropagation(); SP.encolar(t); });
    } else f.appendChild(SK.el('span', 'sp-mas'));
    if (alTocar) f.addEventListener('click', alTocar);
    else { f.removeAttribute('role'); f.removeAttribute('tabindex'); f.classList.add('quieta'); }
    return f;
  };
  // Artista, álbum, playlist o podcast: portada (redonda si es artista), nombre y tipo.
  SP.filaObjeto = function (o, alTocar) {
    var f = SK.el('div', 'sp-fila'), tx;
    f.setAttribute('role', 'button');
    f.setAttribute('tabindex', '0');
    f.appendChild(SP.tapa(o, 64, 'sp-t48' + (o.type === 'artist' ? ' redonda' : '')));
    tx = f.appendChild(SK.el('span', 'sp-fila-tx'));
    tx.appendChild(SK.texto('span', 'sp-fila-t', o.name));
    tx.appendChild(SK.texto('span', 'sp-fila-s', SP.sub(o)));
    f.addEventListener('click', alTocar);
    return f;
  };
  // Marca la canción que suena en las filas de raiz (fondo, título del acento y barras en lugar del número).
  SP.marcar = function (raiz) {
    var id = R.d && R.d.item && R.d.item.id;
    Array.prototype.forEach.call((raiz || SP.el.vistas).querySelectorAll('.sp-fila[data-tid]'), function (f) {
      var si = f.getAttribute('data-tid') === id, n;
      if (si === f.classList.contains('sonando')) return;
      f.classList.toggle('sonando', si);
      n = f.querySelector('.sp-num');
      if (n) n.innerHTML = si ? SK.icono('sonando', 20) : SK.esc(n.getAttribute('data-n'));
    });
  };
  SK.on('cancion', function () { if (SP.el.vistas) SP.marcar(); });
  // Enter y espacio en filas con role=button.
  document.addEventListener('keydown', function (ev) {
    var t = ev.target;
    if ((ev.key === 'Enter' || ev.key === ' ') && t && t.classList && t.classList.contains('sp-fila') && t.getAttribute('role') === 'button') { ev.preventDefault(); t.click(); }
  });

  SP.nota = function (el, txt) { el.textContent = ''; el.appendChild(SK.texto('p', 'sp-nota', txt)); };

  // ---------- vistas ----------
  SP.registrar = function (nombre, def) { SP.vistas[nombre] = def; };
  SP.ir = function (v, dato) {
    if (v === SP.vista && v !== 'detalle') return;
    SP.pila.push({ v: SP.vista, d: SP.dato });
    if (SP.pila.length > 30) SP.pila.shift();
    mostrarVista(v, dato, false);
  };
  // Ir a una vista de Spotify desde otra pantalla.
  SP.abrirVista = function (v) {
    if (SK.pantallaActual() === 'spotify') return SP.ir(v);
    SP.pendiente = v;
    SK.ir('spotify');
  };
  SP.atras = function () {
    var p = SP.pila.pop();
    mostrarVista(p && p.v ? p.v : 'inicio', p && p.d, true);
  };
  function mostrarVista(v, dato, volviendo) {
    var viejo = SP.vistas[SP.vista], def = SP.vistas[v];
    if (!def) return;
    if (viejo && viejo.el && SP.vista !== v) { viejo.el.classList.add('oculto'); if (viejo.ocultar) viejo.ocultar(); }
    if (!def.el) {
      def.el = SP.el.vistas.appendChild(SK.el('div', 'sp-vista sp-' + v));
      def.crear(def.el);
    }
    def.el.classList.remove('oculto');
    SP.vista = v; SP.dato = dato;
    SP.el.vistas.parentNode.setAttribute('data-vista', v);   // en el celular, detalle y cola no llevan la barra de búsqueda
    if (v === 'inicio') { SP.pila = []; SP.el.q.value = ''; borrarVisible(); }
    SP.el.volver.classList.toggle('oculto', v === 'inicio');
    SP.el.cola.setAttribute('aria-pressed', v === 'cola' ? 'true' : 'false');
    def.mostrar(dato, volviendo);
  }
  function borrarVisible() { SP.el.borrar.classList.toggle('oculto', !SP.el.q.value); }

  function redondo(ico, etiqueta, fn) {
    var b = SK.el('button', 'btn sp-redondo', SK.icono(ico, 24));
    b.setAttribute('aria-label', etiqueta);
    b.addEventListener('click', fn);
    return b;
  }
  function crear(raiz) {
    var barra = raiz.appendChild(SK.el('div', 'sp-barra')), lab, q;
    SP.el.volver = barra.appendChild(redondo('volver', SK.t('Volver'), SP.atras));
    SP.el.volver.classList.add('sp-volver');
    lab = barra.appendChild(SK.el('label', 'sp-buscar', SK.icono('buscar', 22, 2)));
    q = SP.el.q = lab.appendChild(SK.el('input'));
    q.type = 'search';
    q.placeholder = SK.t('Buscar canciones, artistas o podcasts');
    q.setAttribute('aria-label', SK.t('Buscar en Spotify'));
    q.setAttribute('autocomplete', 'off');
    q.setAttribute('spellcheck', 'false');
    q.addEventListener('focus', function () { if (SP.vista !== 'busqueda') SP.ir('busqueda'); });
    q.addEventListener('input', function () { borrarVisible(); if (SP.vista !== 'busqueda') SP.ir('busqueda'); SK.emit('sp-escribe', false); });
    q.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { SK.emit('sp-escribe', true); try { q.blur(); } catch (er) { /* sin foco */ } } });
    SP.el.borrar = lab.appendChild(SK.el('button', 'btn sp-borrar', SK.icono('cerrar', 20)));
    SP.el.borrar.setAttribute('aria-label', SK.t('Borrar búsqueda'));
    SP.el.borrar.addEventListener('mousedown', function (ev) { ev.preventDefault(); });   // no le saca el foco al campo
    SP.el.borrar.addEventListener('click', function () { q.value = ''; borrarVisible(); SK.emit('sp-escribe', true); q.focus(); });
    SP.el.cola = barra.appendChild(redondo('cola', SK.t('Cola de reproducción'), function () { if (SP.vista === 'cola') SP.atras(); else SP.ir('cola'); }));
    SP.el.equipos = barra.appendChild(redondo('salida', SK.t('Dispositivos'), function () { if (SP.dispositivos) SP.dispositivos(); }));
    SP.el.equipos.setAttribute('aria-pressed', 'false');
    SP.el.vistas = raiz.appendChild(SK.el('div', 'sp-vistas'));
    SP.el.raiz = raiz;
    invitacion(raiz);
  }

  // ---------- sin cuenta conectada: invitación (decisión de diseño de la versión pública) ----------
  // Reemplaza a la búsqueda y las playlists. La barra de abajo sigue manejando lo que suene en la PC (modo básico).
  var INV = { el: null };
  function invitacion(raiz) {
    var c = INV.el = raiz.appendChild(SK.el('div', 'sp-invita oculto'));
    c.appendChild(SK.el('div', 'sp-invita-ico', SK.icono('spotify', 48)));
    INV.titulo = c.appendChild(SK.texto('h2', 'sp-invita-t', SK.t('Conectá tu cuenta de Spotify')));
    INV.texto = c.appendChild(SK.texto('p', 'sp-invita-p', ''));
    SK.on('sesion', pintarInvitacion);
    pintarInvitacion();
  }
  function pintarInvitacion() {
    var s = E.spotify, sin = s !== true;
    if (!INV.el) return;
    SP.el.raiz.classList.toggle('sin-cuenta', sin);
    INV.el.classList.toggle('oculto', !sin);
    if (!sin) return;
    var mientras = ' ' + SK.t('Mientras tanto, la barra de abajo maneja lo que suene en la PC.');
    INV.texto.textContent = s === null ? SK.t('Consultando Spotify…') :
      s === 'sin-configurar' || s === false ? SK.t('Buscá canciones, abrí tus playlists y manejá la cola desde acá: conectala en Dockit, en la PC.') + mientras : R.motivo();
  }
  SK.pantalla('spotify', {
    titulo: 'Spotify', clase: 'spotify', lateral: '', crear: crear,
    // Después de 10 minutos afuera, vuelve al inicio de Spotify; si no, sigue donde estaba.
    mostrar: function () {
      var p = SP.pendiente, viejo = SP.oculta && Date.now() - SP.oculta > 600000;
      SP.pendiente = null; SP.oculta = 0;
      // Abierta desde otra pantalla directo en una vista (Letra › Cola): no se carga la anterior.
      if (p && p !== SP.vista) { SP.ir(p); if (viejo) SP.pila = []; return; }
      if (!SP.vista || viejo) mostrarVista('inicio', null, false);
      else SP.vistas[SP.vista].mostrar(SP.dato, true);
    },
    ocultar: function () {
      var v = SP.vistas[SP.vista];
      SP.oculta = Date.now();
      if (v && v.ocultar) v.ocultar();
      try { SP.el.q.blur(); } catch (er) { /* sin foco */ }
    }
  });
  function visible() { return SK.pantallaActual() === 'spotify'; }
  SP.visible = visible;

  // ---------- inicio (frame 13) ----------
  var IN = { t: 0, vuelo: 0, uid: null, mfy: [], listas: [], gen: 0 };
  SP.registrar('inicio', {
    crear: function (el) {
      IN.el = el;
      el.classList.add('sin-recs');
      el.appendChild(SK.texto('h2', 'sp-h sp-h-rec', SK.t('Recomendado para vos')));
      IN.recs = el.appendChild(SK.el('div', 'sp-recs'));
      el.appendChild(SK.texto('h2', 'sp-h sp-h-pl', SK.t('Tus playlists')));
      IN.pls = el.appendChild(SK.el('div', 'sp-listas'));
    },
    // Con algo ya a la vista, la recarga espera a que termine la animación de entrada.
    mostrar: function () {
      if (!IN.t) return cargarInicio();
      if (Date.now() - IN.t > 300000) setTimeout(function () { if (visible() && SP.vista === 'inicio') cargarInicio(); }, SK.ENTRADA);
    }
  });
  // Otra sesión u otra cuenta: nada de lo cargado sirve; se vuelve al inicio de Spotify.
  SK.on('sesion', function () {
    IN.t = 0; IN.uid = null; IN.vuelo = 0; IN.gen++; IN.firma = ''; IN.mfy = [];
    SP.olvidar();
    if (!SP.vista) return;
    if (visible()) mostrarVista('inicio', null, false); else SP.oculta = 1;
  });

  function cargarInicio() {
    var g, propias = null, estP = 0, mfy = null, timer;
    if (IN.vuelo) return;
    if (E.spotify !== true) return;   // la invitación tapa esta vista
    IN.vuelo = 1; g = ++IN.gen;
    if (!IN.t) { IN.el.classList.add('sin-recs'); SP.nota(IN.pls, SK.t('Cargando…')); IN.firma = ''; }
    function fin() {
      var firma;
      if (propias === null || mfy === null || g !== IN.gen) return;
      clearTimeout(timer);
      IN.vuelo = 0;
      if (estP !== 200) {
        IN.firma = '';   // la próxima carga redibuja
        IN.el.classList.add('sin-recs');
        return SP.nota(IN.pls, estP === 401 ? SK.t('Reconectá Spotify desde la PC para ver tus playlists.') :
          estP === 403 ? SK.t('Spotify limitó la lectura de playlists en esta conexión. Solo se pueden mostrar las playlists propias o copiadas a tu cuenta.') :
          estP === 0 || estP === 429 ? SK.msg(estP) : SK.t('No se pudieron leer las playlists. Probá de nuevo al volver a esta pantalla.'));
      }
      IN.t = Date.now(); IN.mfy = mfy; IN.listas = propias;
      firma = JSON.stringify([mfy.map(function (p) { return [p.id, p.name, p.description, SK.imagen(p, 300)]; }), propias.map(function (p) { return p.id + p.name; })]);
      if (firma === IN.firma) return;   // la recarga de cada 5 min no redibuja (ni mueve el carrusel) si nada cambió
      IN.firma = firma;
      pintarRecs(); pintarListas();
    }
    // Made For You no frena el resto: si tarda o falla quedan las que había, y si llega tarde se suma.
    timer = setTimeout(function () { if (mfy === null) { mfy = IN.mfy; fin(); } }, 5000);
    SK.lx('GET', '/api/mfy', null, function (s, d) {
      var tarde = mfy !== null;
      if (g !== IN.gen) return;
      mfy = s === 200 && d && d.items ? d.items : IN.mfy;
      if (!tarde) return fin();
      IN.firma = ''; IN.mfy = mfy;
      if (IN.t && !IN.vuelo) pintarRecs();
    });
    propiasDe(function (s, l) { estP = s; propias = l || []; fin(); });
  }
  // Recorre /me/playlists de a 50 y descarta las que no son del usuario.
  function propiasDe(cb) {
    SP.get('/me', 600, function (s, me) {
      var out = [], vistas = {};
      if (s !== 200) return cb(s);
      IN.uid = (me && me.id) || null;
      (function pagina(u, n) {
        SK.req('GET', u, null, function (s2, d) {
          if (s2 !== 200) return cb(s2);
          ((d && d.items) || []).forEach(function (p) {
            if (!p || !p.id || vistas[p.id]) return;
            if (p.owner && p.owner.id && IN.uid && p.owner.id !== IN.uid) return;
            vistas[p.id] = 1; out.push(p);
          });
          if (d && d.next && n < 20) pagina(d.next.replace(/^https:\/\/api\.spotify\.com\/v1/, ''), n + 1); else cb(200, out);
        });
      })('/me/playlists?limit=50', 1);
    });
  }
  function pintarRecs() {
    IN.recs.textContent = '';
    IN.mfy.forEach(function (p) {
      var c = SK.el('button', 'btn sp-rec'), tx;
      c.setAttribute('aria-label', SK.t('Abrir {0}', p.name));
      c.appendChild(SP.tapa(p, 300, 'sp-rec-tapa'));
      c.appendChild(SK.el('span', 'sp-rec-osc'));
      tx = c.appendChild(SK.el('span', 'sp-rec-tx'));
      tx.appendChild(SK.texto('span', 'sp-rec-t', p.name));
      tx.appendChild(SK.texto('span', 'sp-rec-s', p.description || SK.t('Hecho para vos')));
      c.addEventListener('click', function () { SP.ir('detalle', p); });
      IN.recs.appendChild(c);
    });
    IN.el.classList.toggle('sin-recs', !IN.mfy.length);
    IN.recs.scrollLeft = 0;
  }
  function pintarListas() {
    var l = [{ type: 'liked', name: SK.t('Tus Me Gusta'), id: 'liked' }].concat(IN.listas);
    IN.pls.textContent = '';
    l.forEach(function (p) {
      var b = SK.el('button', 'btn sp-pl'), tx;
      b.appendChild(p.type === 'liked' ? SP.tapaMeGusta(28, 'sp-t60') : SP.tapa(p, 64, 'sp-t60'));
      tx = b.appendChild(SK.el('span', 'sp-pl-tx'));
      tx.appendChild(SK.texto('span', 'sp-pl-t', p.name));
      tx.appendChild(SK.texto('span', 'sp-pl-s', 'Playlist'));
      b.addEventListener('click', function () { SP.ir('detalle', p); });
      IN.pls.appendChild(b);
    });
  }
})();
