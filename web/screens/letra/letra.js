// Letra (guía §5, a partir de los frames 11 y 12): pantalla completa que se abre tocando el mini reproductor.
// El "reproductor ampliado":
// - letra de /api/lyrics (LRCLIB) una vez por canción; se pide también al cambiar de canción si está sonando, así al
//   abrir ya está; búsqueda binaria de la línea actual con 300 ms de adelanto;
// - aleatorio, repetir (apagado → lista → una canción), Me gusta de la canción (/me/library), buscar tocando o
//   arrastrando la barra (seek), dispositivos y la cola.
// Con «Verso en color»: la línea que suena, Reproducir, la barra y Me gusta llevan el color de la tapa (nucleo/color-tapa.js);
// si no hay tapa o no tiene color, el del tema.
// La línea actual queda en la segunda fila; la lista se mueve con transform solo cuando cambia la línea (sin animación
// en reposo). La barra avanza una vez por segundo con el evento 'avance' (nunca requestAnimationFrame continuo).
// El tamaño de la letra se elige en la PC (nucleo/preferencias.js).
(function () {
  'use strict';
  var SK = window.SK, E = SK.estado, R = SK.rep;
  var L = { el: {}, ly: { id: null, hecho: 0, s: null, t: null, hay: 0, inst: 0, n: 0, err: 0 }, i: -2, gusta: {}, arrastre: 0 };
  var e = encodeURIComponent, ANTES = 1;

  function boton(clase, ico, tam, etiqueta, fn) {
    var b = SK.el('button', 'btn ' + clase, SK.icono(ico, tam));
    b.setAttribute('aria-label', etiqueta);
    b.addEventListener('click', fn);
    return b;
  }
  function redondo(ico, tam, etiqueta, fn) { return boton('lt-redondo', ico, tam, etiqueta, fn); }
  function plano(ico, tam, etiqueta, fn, clase) { return boton('lt-ctl' + (clase ? ' ' + clase : ''), ico, tam, etiqueta, fn); }

  function crear(raiz) {
    var el = L.el, arr, ctl, izq, dch, der, cab, txt, pie, pista;
    el.raiz = raiz;
    arr = raiz.appendChild(SK.el('div', 'lt-arriba'));
    arr.appendChild(redondo('abajo', 26, SK.t('Cerrar letra'), SK.volver));
    arr.appendChild(SK.el('div', 'lt-hueco'));
    el.vol = arr.appendChild(redondo('volumen', 26, SK.t('Volumen'), volumen));
    el.equipos = arr.appendChild(redondo('salida', 26, SK.t('Dispositivos'), function () { if (SK.sp && SK.sp.dispositivos) SK.sp.dispositivos(el.equipos); }));
    el.equipos.setAttribute('aria-pressed', 'false');
    el.cola = arr.appendChild(redondo('cola', 26, SK.t('Cola de reproducción'), function () { SK.sp.abrirVista('cola'); }));

    el.tapa = raiz.appendChild(SK.el('div', 'lt-tapa'));
    // Aleatorio · Anterior · Reproducir · Siguiente · Repetir: grilla 1fr auto 1fr con Reproducir solo en el medio,
    // centrado bajo la portada.
    ctl = raiz.appendChild(SK.el('div', 'lt-controles'));
    izq = ctl.appendChild(SK.el('div', 'lt-lado'));
    el.alea = izq.appendChild(plano('aleatorio', 26, SK.t('Aleatorio'), aleatorio, 'lt-chico'));
    izq.appendChild(plano('anterior', 30, SK.t('Anterior'), function () { R.anterior(); }));
    el.play = ctl.appendChild(SK.el('button', 'btn lt-play'));
    el.play.addEventListener('click', function () { R.alternar(); });
    dch = ctl.appendChild(SK.el('div', 'lt-lado'));
    dch.appendChild(plano('siguiente', 30, SK.t('Siguiente'), function () { R.siguiente(); }));
    el.rep = dch.appendChild(plano('repetir', 26, SK.t('Repetir'), repetir, 'lt-chico'));

    der = raiz.appendChild(SK.el('div', 'lt-der'));
    // Título y artista, con Me gusta a la derecha.
    cab = der.appendChild(SK.el('div', 'lt-cab'));
    txt = cab.appendChild(SK.el('div', 'lt-cab-tx'));
    el.titulo = txt.appendChild(SK.el('div', 'lt-titulo'));
    el.artista = txt.appendChild(SK.el('div', 'lt-artista'));
    el.gusta = cab.appendChild(SK.el('button', 'btn lt-gusta'));
    el.gusta.addEventListener('click', alternarGusta);
    el.ventana = der.appendChild(SK.el('div', 'lt-ventana'));
    el.lineas = el.ventana.appendChild(SK.el('div', 'lt-lineas'));

    pie = raiz.appendChild(SK.el('div', 'lt-pie'));
    el.ya = pie.appendChild(SK.el('div', 'lt-t'));
    pista = el.pista = pie.appendChild(SK.el('div', 'lt-pista'));
    if (!SK.movil) pista.appendChild((L.onda = SK.onda({ ancho: 344, etiqueta: SK.t('Progreso') })).el);
    el.dura = pie.appendChild(SK.el('div', 'lt-t lt-t-der'));
    buscarEnBarra(pista);
    tamLetra();
  }

  // Celular: el ancho de la barra depende de la pantalla (y del notch); se arma de nuevo solo si cambió.
  function ondaMovil() {
    var w = SK.movil && L.abierta && !L.arrastre ? L.el.pista.clientWidth : 0;
    if (!w || w === L.ancho) return;
    L.ancho = w;
    L.el.pista.textContent = '';
    L.el.pista.appendChild((L.onda = SK.onda({ ancho: w, etiqueta: SK.t('Progreso') })).el);
    progreso(R.pos());
  }
  if (SK.movil) SK.on('formato', function () { ondaMovil(); L.i = -2; if (L.abierta) linea(R.pos()); });

  SK.pantalla('letra', {
    titulo: SK.t('Letra'), completa: true, lateral: '', clase: 'letra', crear: crear,
    mostrar: function () { L.abierta = 1; L.i = -2; ondaMovil(); pintar(); cargar(); SK.despues(function () { if (!L.abierta) return; reintentarGusta(); if (R.sondear) R.sondear(); }); },
    ocultar: function () { L.abierta = 0; }
  });

  // ---------- estado del reproductor ----------
  SK.on('reproductor', function () { if (L.abierta) pintar(); });
  SK.on('avance', function (p) { if (L.abierta) { progreso(p); linea(p); } });
  SK.on('sesion', function () { if (L.abierta) { pintar(); reintentarGusta(); } });
  SK.on('cancion', function (it) {
    reiniciarLetra(null);
    if (L.abierta) { L.i = -2; pintar(); cargar(); }
    else if (it && R.d && R.d.is_playing) cargar();   // precarga: al abrir, la letra ya está
  });
  SK.on('preferencias', function (k) { if (k === 'letra' && L.el.lineas) { tamLetra(); L.i = -2; if (L.abierta) linea(R.pos()); } });
  function tamLetra() { SK.raiz().classList.toggle('letra-grande', SK.pref.letra() === 'grande'); }

  function pintar() {
    var el = L.el, d = R.d, it = d && d.item, rs = (d && d.repeat_state) || 'off';
    if (!el.titulo) return;
    if (el.tid !== clave(it)) {
      el.tid = clave(it);
      el.src = null;
      gustaDe(it);
      L.i = -2;
      letra();
    }
    portada(it);
    // Sin canción: el motivo (como la barra inferior)
    texto(el.titulo, it ? it.name : R.vacio()[0]);
    texto(el.artista, it ? SK.artistas(it) || it.app || '' : R.vacio()[1]);
    // Modo básico (otra app, por los medios de Windows): aleatorio, repetir y Me gusta son de Spotify.
    if (el.basico !== R.basico()) { el.basico = R.basico(); el.alea.disabled = el.rep.disabled = el.equipos.disabled = el.cola.disabled = el.basico; if (el.basico) pintarGusta(null); }
    if (el.sonando !== !!(d && d.is_playing)) {
      el.sonando = !!(d && d.is_playing);
      el.play.innerHTML = SK.icono(el.sonando ? 'pausa' : 'reproducir', 34);
      el.play.setAttribute('aria-label', el.sonando ? SK.t('Pausar') : SK.t('Reproducir'));
    }
    el.alea.setAttribute('aria-pressed', d && d.shuffle_state ? 'true' : 'false');
    el.rep.setAttribute('aria-pressed', rs !== 'off' ? 'true' : 'false');
    el.rep.classList.toggle('uno', rs === 'track');
    el.rep.setAttribute('aria-label', rs === 'track' ? SK.t('Repetir: una canción') : rs === 'context' ? SK.t('Repetir: activado') : SK.t('Repetir: apagado'));
    progreso(R.pos());
  }
  // La portada y su color. En modo básico, Windows suele dar la tapa un momento después del título: se rehace si cambia.
  function portada(it) {
    var el = L.el, src = it ? SK.imagen(it, 640) : '', im;
    if (el.src === src) return;
    el.src = src;
    el.tapa.textContent = '';
    if (src) {
      im = el.tapa.appendChild(SK.el('img'));
      im.alt = '';
      im.addEventListener('error', function () { if (im.parentNode) el.tapa.removeChild(im); });
      im.src = src;
    } else if (!it) el.tapa.appendChild(SK.el('span', 'lt-tapa-nada', SK.icono('musica', 96)));
    colorear(it);
  }
  // El color de la tapa, una vez por canción. Mientras se calcula queda el anterior.
  function colorear(it) {
    var src = L.el.src, fondo = getComputedStyle(SK.raiz()).getPropertyValue('--bg-letra').trim();
    SK.colorTapa(it ? SK.imagen(it, 64) : '', fondo, function (c) {
      if (L.el.src !== src) return;   // ya suena otra
      var s = L.el.raiz.style;
      if (c) { s.setProperty('--tapa', c.color); s.setProperty('--on-tapa', c.encima); } else { s.removeProperty('--tapa'); s.removeProperty('--on-tapa'); }
    });
  }
  function texto(n, t) { if (n.textContent !== t) n.textContent = t; }
  // Clave de la canción: el id, o el uri en los archivos locales (sin id).
  function clave(it) { return it ? it.id || it.uri || it.name : null; }
  function progreso(p) {
    var it = R.d && R.d.item, du = it ? it.duration_ms : 0;
    if (L.arrastre || !L.onda) return;
    L.onda.poner(du ? p / du : 0, SK.t('Progreso {0} de {1}', SK.mt(p), SK.mt(du)));
    L.el.ya.textContent = SK.mt(p);
    texto(L.el.dura, SK.mt(du));
  }

  // ---------- controles ----------
  function sinControl() { return R.sinSesion() || !R.d || R.d.syn; }
  function aleatorio() {
    var v;
    if (sinControl()) return;
    v = !R.d.shuffle_state; R.d.shuffle_state = v; pintar();
    R.cmd('PUT', '/me/player/shuffle?state=' + v);
  }
  function repetir() {
    var n;
    if (sinControl()) return;
    n = { off: 'context', context: 'track', track: 'off' }[R.d.repeat_state || 'off'];
    R.d.repeat_state = n; pintar();
    R.cmd('PUT', '/me/player/repeat?state=' + n);
  }
  // Me gusta de la canción: se consulta una vez por canción.
  function pintarGusta(v) {
    var b = L.el.gusta;
    b.disabled = v === null || v === undefined;
    b.setAttribute('aria-pressed', v ? 'true' : 'false');
    b.setAttribute('aria-label', v ? SK.t('Quitar de Me gusta') : SK.t('Agregar a Me gusta'));
    b.innerHTML = SK.icono(v ? 'me-gusta' : 'me-gusta-no', 22);
  }
  function gustaDe(it) {
    if (!it || it.type === 'episode' || !it.id || R.basico()) return pintarGusta(null);
    if (L.gusta[it.id] !== undefined) return pintarGusta(L.gusta[it.id]);
    pintarGusta(null);
    if (E.spotify !== true) return;
    SK.req('GET', '/me/library/contains?uris=' + e('spotify:track:' + it.id), null, function (s, d) {
      if (s === 200 && d && d.length != null) L.gusta[it.id] = !!d[0];
      if (L.el.tid === it.id) pintarGusta(L.gusta[it.id]);
    });
  }
  function reintentarGusta() {
    var it = R.d && R.d.item;
    if (it && it.id && it.type !== 'episode' && L.gusta[it.id] === undefined) gustaDe(it);
  }
  function alternarGusta() {
    var it = R.d && R.d.item, id, si;
    if (!it || L.gusta[it.id] === undefined) return;
    id = it.id; si = !L.gusta[id];
    L.gusta[id] = si; pintarGusta(si);
    SK.req(si ? 'PUT' : 'DELETE', '/me/library?uris=' + e('spotify:track:' + id), null, function (s) {
      if (s >= 200 && s < 300) { if (SK.sp && SK.sp.olvidar) SK.sp.olvidar(); return; }   // "Tus Me gusta" cambió
      L.gusta[id] = !si;
      if (L.el.tid === id) pintarGusta(!si);
      SK.toast(s === 403 ? SK.t('Falta el permiso de biblioteca: reconectá Spotify desde la PC') : SK.msg(s));
    });
  }

  // Volumen de Spotify (como la barra inferior). Silenciar = 0 y recordar el anterior.
  function volumen() {
    var v = R.volumen(), b = L.el.vol;
    if (L.pv && L.pv.el.parentNode) { L.pv.cerrar(); return; }
    if (R.sinSesion()) return;
    if (!R.basico() && (!R.d || !R.d.device)) return SK.toast(SK.t('No hay un equipo activo'));
    if (v === null) return SK.toast(R.basico() ? SK.t('El volumen de Windows no está disponible: fijate que el mezclador esté activo en la PC') : SK.t('El equipo de Spotify no permite cambiar el volumen'));
    L.pv = SK.pestanaVolumen({ ancla: b, valor: v, silenciado: v === 0,
      alCambiar: function (x, final) { R.ponerVolumen(x, final); L.pv.silenciar(x === 0); if (x > 0) L.antes = x; },
      alSilenciar: function () {
        var ahora = R.volumen(), nuevo = ahora ? 0 : (L.antes || 50);
        if (ahora) L.antes = ahora;
        R.ponerVolumen(nuevo, true);
        L.pv.deslizador.poner(nuevo);
        L.pv.silenciar(nuevo === 0);
      },
      alCerrar: function () { L.pv = null; } });
  }

  // Buscar en la canción tocando o arrastrando la barra.
  function buscarEnBarra(p) {
    function frac(ev) {
      var t = ev.touches && ev.touches[0] || ev.changedTouches && ev.changedTouches[0] || ev, r = L.onda.el.getBoundingClientRect();
      return SK.limitar((t.clientX - r.left) / r.width, 0, 1);
    }
    function mover(ev) {
      var f;
      if (!L.arrastre || !R.d || !R.d.item) return;
      f = frac(ev);
      L.f = f;
      L.onda.poner(f, '', true);
      L.el.ya.textContent = SK.mt(f * R.d.item.duration_ms);
      if (ev.cancelable) ev.preventDefault();
    }
    function empezar(ev) {
      if (!R.d || !R.d.item || R.d.syn || (E.spotify !== true && !R.basico()) || !R.d.item.duration_ms) return;
      if (R.basico() && R.d.puede && R.d.puede.pos === false) return SK.toast(SK.t('Esa app no deja moverse en la canción'));
      L.arrastre = 1;
      mover(ev);
    }
    function soltar() {
      var ms;
      if (!L.arrastre) return;
      L.arrastre = 0;
      if (!R.d || !R.d.item) return;
      ms = Math.round(L.f * R.d.item.duration_ms);
      R.irA(ms);
      progreso(ms); L.i = -2; linea(ms);
    }
    // Después de un toque, Chrome manda también mousedown/mouseup: se ignoran (si no, busca dos veces).
    function tocado() { L.toque = Date.now(); }
    function esMouse() { return Date.now() - (L.toque || 0) > 800; }
    p.addEventListener('touchstart', function (ev) { tocado(); empezar(ev); }, { passive: true });
    p.addEventListener('touchmove', mover, { passive: false });
    p.addEventListener('touchend', function () { tocado(); soltar(); });
    p.addEventListener('touchcancel', function () { tocado(); L.arrastre = 0; progreso(R.pos()); });
    p.addEventListener('mousedown', function (ev) { if (ev.button === 0 && esMouse()) empezar(ev); });
    document.addEventListener('mousemove', function (ev) { if (esMouse()) mover(ev); });
    document.addEventListener('mouseup', function () { if (esMouse()) soltar(); });
  }

  // ---------- letra ----------
  function cargar() {
    var it = R.d && R.d.item, ly = L.ly, n;
    if (!it || it.type === 'episode') return letra();
    if (ly.id === clave(it)) return letra();
    n = reiniciarLetra(clave(it));
    letra();
    SK.lx('GET', '/api/lyrics?track=' + e(it.name) + '&artist=' + e((it.artists && it.artists[0] && it.artists[0].name) || '') +
      '&album=' + e(it.album ? it.album.name : '') + '&duration=' + Math.round((it.duration_ms || 0) / 1000), null, function (s, d) {
      if (n !== ly.n) return;
      ly.hecho = 1;
      if (s === 200 && d) { ly.t = d.text; ly.s = d.synced; ly.hay = d.found; ly.inst = d.instrumental; normalizar(ly); }
      else { ly.err = 1; ly.id = null; }   // al volver a abrir, se reintenta
      if (L.abierta) { L.i = -2; letra(); }
    });
  }
  // Algunas letras llegan enteras en mayúsculas: se pasan a formato normal (minúsculas con la primera letra de cada
  // línea en mayúscula), así todas las canciones se ven igual. Solo si casi todo está en mayúsculas; si la letra
  // ya viene mezclada, queda como está. El título no se toca.
  function enMayusculas(txt) {
    var may = 0, min = 0, i, c;
    for (i = 0; i < txt.length; i++) {
      c = txt.charAt(i);
      if (c !== c.toLowerCase()) may++; else if (c !== c.toUpperCase()) min++;
    }
    return may >= 20 && min <= may * 0.05;
  }
  function oracion(l) {
    l = l.toLocaleLowerCase('es-AR');
    return l.replace(/^([^A-Za-zÀ-ÿ]*)([a-zà-ÿ])/, function (x, a, b) { return a + b.toLocaleUpperCase('es-AR'); });
  }
  function normalizar(ly) {
    var todo = (ly.t || '') + (ly.s ? ly.s.map(function (l) { return l[1]; }).join(' ') : '');
    if (!enMayusculas(todo)) return;
    if (ly.t) ly.t = ly.t.split('\n').map(oracion).join('\n');
    if (ly.s) ly.s = ly.s.map(function (l) { return [l[0], oracion(l[1])]; });
  }
  // Olvida la letra anterior; una respuesta vieja que llegue tarde se descarta por el número.
  function reiniciarLetra(id) {
    var ly = L.ly;
    ly.id = id; ly.hecho = 0; ly.s = null; ly.t = null; ly.hay = 0; ly.inst = 0; ly.err = 0;
    return ++ly.n;
  }
  function aviso(txt) {
    L.pintada = null;
    L.el.ventana.classList.remove('libre');
    L.el.ventana.scrollTop = 0;
    L.el.lineas.style.transition = 'none';
    L.el.lineas.style.transform = '';
    L.el.lineas.innerHTML = '';
    L.el.lineas.appendChild(SK.texto('p', 'lt-aviso', txt));
  }
  // Dibuja la letra de la canción actual (o el motivo por el que no hay).
  function letra() {
    var it = R.d && R.d.item, ly = L.ly, el = L.el, d;
    if (!el.lineas || !L.abierta) return;
    // Ya está dibujada (se volvió a abrir con la misma canción): solo se ubica en la línea que suena.
    if (it && ly.s && ly.hecho && ly.id === clave(it) && L.pintada === ly.s) { L.i = -2; return linea(R.pos()); }
    el.lineas.style.transition = 'none';   // canción nueva: sin deslizar hacia arriba
    el.lineas.style.transform = '';
    if (!it) return aviso(SK.t('Reproducí una canción para ver su letra.'));
    if (it.type === 'episode') return aviso(SK.t('Los podcasts no tienen letra.'));
    if (ly.err) return aviso(SK.t('No se pudo consultar el servicio de letras. Volvé a abrir la letra para reintentar.'));
    if (ly.id !== clave(it) || !ly.hecho) return aviso(SK.t('Buscando letra…'));
    if (ly.s) {
      el.ventana.classList.remove('libre');
      el.ventana.scrollTop = 0;
      el.lineas.innerHTML = ly.s.map(function (l) { return '<p class="ln">' + SK.esc(l[1]) + '</p>'; }).join('');
      L.pintada = ly.s;
      L.i = -2;
      return linea(R.pos());
    }
    if (ly.hay && ly.t) {
      el.ventana.classList.add('libre');
      L.pintada = null;
      el.lineas.innerHTML = '';
      d = el.lineas.appendChild(SK.el('div', 'lt-texto'));
      d.textContent = ly.t;
      el.ventana.scrollTop = 0;
      return;
    }
   
    aviso(ly.inst ? SK.t('Tema instrumental: no tiene letra.') : SK.t('No se encontró la letra de esta canción.'));
  }
  function buscarLinea(p) {
    var a = L.ly.s, lo = 0, hi = a.length - 1, r = -1, m;
    while (lo <= hi) { m = (lo + hi) >> 1; if (a[m][0] <= p + 300) { r = m; lo = m + 1; } else hi = m - 1; }
    return r;
  }
  var CLASES = { '-2': 'l-p2', '-1': 'l-p1', '0': 'l-0', '1': 'l-n1', '2': 'l-n2' };
  // Marca la línea actual y sus vecinas y mueve la lista para dejarla en la segunda fila.
  function linea(p) {
    var ly = L.ly, k, i, hijos, j, ty, primera, ln = L.el.lineas;
    if (!ly.s || !ly.hecho || !R.d || !R.d.item || ly.id !== clave(R.d.item)) return;
    hijos = L.el.lineas.children;
    if (!hijos.length || hijos[0].className.indexOf('ln') < 0) return;
    i = buscarLinea(p);
    if (i === L.i) return;
    primera = L.i === -2 || Math.abs(i - L.i) > 2;   // recién dibujada o salto (adelantar, reiniciar): va directo
    L.i = i;
    Array.prototype.forEach.call(L.el.lineas.querySelectorAll('.l-p2, .l-p1, .l-0, .l-n1, .l-n2'), function (x) { x.className = 'ln'; });
    for (k = -2; k <= 2; k++) { j = i + k; if (hijos[j]) hijos[j].className = 'ln ' + CLASES[k]; }
    // Segunda fila: una línea antes de la actual (con su separación); al principio, la primera arriba.
    ty = i < ANTES ? 0 : hijos[i - ANTES].offsetTop - hijos[0].offsetTop;
    // Si la anterior y la actual no entran juntas, se va la anterior (la que suena se ve entera).
    if (i > 0) {
      j = hijos[i].offsetTop - hijos[0].offsetTop;
      ty = Math.max(ty, Math.min(j, j + hijos[i].offsetHeight - L.el.ventana.clientHeight));
    }
    // Solo se mueve el contenedor, nunca línea por línea (§7): translateY en --motion-lento.
    clearTimeout(L.tLineas);
    ln.style.transition = primera ? 'none' : 'transform var(--motion-lento) var(--ease-estandar)';
    ln.style.willChange = primera ? '' : 'transform';
    ln.style.transform = 'translateY(' + (-ty) + 'px)';
    if (!primera) L.tLineas = setTimeout(function () { ln.style.willChange = ''; }, SK.MS.lento + 50);
  }
})();
