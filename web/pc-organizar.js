// Inicio desde la PC (/pc, Personalización › Inicio): qué hay en la tablet y en el celular, y dónde. A la izquierda, la interfaz del
// dispositivo en un marco (pc-muestra.html) y encima una capa para elegir y arrastrar; a la derecha, todos los widgets y accesos, los
// diseños guardados o, con uno elegido, sus opciones (pc-personalizacion.js). Las cuentas las hace pc-cuadricula.js; las miniaturas y lo que
// se arrastra son copias de lo que dibuja el marco (pc-fotos.js).
(function () {
  'use strict';
  var SK = window.SK, Q = SK.cuadricula, G = SK.organizar, PASOS = 20, MAX_DISENOS = 20;
  var W = {
    reloj: [SK.t('Reloj'), SK.t('La hora, la fecha y el clima.')], clima: [SK.t('Clima'), SK.t('El tiempo de ahora y las próximas horas.')],
    pc: ['PC', SK.t('Temperatura y uso de la CPU y la GPU. Tocarlo muestra los detalles y la RAM; mantenerlo presionado, apaga la PC.')], spotify: ['Spotify', SK.t('Lo que sigue en la cola y tus playlists.')],
    claude: ['Claude · Chats', SK.t('Avisa si Claude Code trabaja, terminó o te espera.')], uso: [SK.t('Claude · Uso'), SK.t('Cuánto usaste Claude Code y lo que te queda.')], notas: [SK.t('Notas'), SK.t('Tus notas y listas. Se escriben en la sección Notas.')],
    pomodoro: ['Pomodoro', SK.t('Rondas de enfoque y descanso.')], mate: ['Mate', SK.t('Un mate en píxel que se ceba con vos.')], bateria: [SK.t('Batería'), SK.t('La de tus dispositivos inalámbricos.')],
    fotos: [SK.t('Fotos'), SK.t('Una foto, o varias que van pasando.')]
  };
  // dev: el que se organiza. sel: el elegido (id), esté puesto o no. nz: el tamaño elegido para uno que todavía no está. cel: el casillero
  // libre elegido, { p, f, c }. msg: { b, t, mal }, lo que dice abajo. parte: 'widgets' o 'disenos'. ed: el nombre que se está
  // escribiendo, { id (0: uno nuevo), n }. antes: los pasos para deshacer, cada dispositivo por su lado. pag: la página del celular a la
  // vista en una ventana angosta. arrastre: lo que se está llevando; ordena: algo del panel. API: lo que da pc-personalizacion.js.
  var O = { dev: 'tablet', sel: null, nz: null, cel: null, msg: null, parte: 'widgets', ed: null, pag: 0, antes: { tablet: [], celular: [] }, vistas: {}, arrastre: null };
  var el = {}, API;

  function movil() { return O.dev === 'celular'; }
  function apps() { return SK.pc.accesos() || []; }
  function acceso(id) { return apps().filter(function (a) { return 'a:' + a.id === id; })[0] || null; }
  function nombre(id) { return Q.esAcceso(id) ? (acceso(id) || { name: '' }).name : W[id][0]; }
  function esDiscord(id) { var a = acceso(id); return !!a && !!API.config().discord && SK.lugares.esDiscord(a); }   // sin conectar, es un acceso como cualquiera
  function copia(x) { return JSON.parse(JSON.stringify(x)); }
  function uno(k, v) { var x = {}; x[k] = v; return x; }
  function igual(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function boton(clase, texto, fn, k) { var b = SK.texto('button', clase, texto); b.type = 'button'; if (fn) b.addEventListener('click', fn); if (k) b.setAttribute('data-clave', k); return b; }

  // ---------- Lo que hay ----------
  // Sin los accesos que ya no están en la PC: el dispositivo no los dibuja.
  function conAccesos(p) { return p.map(function (l) { return l.filter(function (y) { return !Q.esAcceso(y.id) || acceso(y.id); }); }); }
  function actual(dev) {
    var i = API.interfaz(), l = apps(), c = dev === 'celular' ? Q.deCelular(i, l) : null;
    return { movil: !!c, grande: !!c && c.grande, p: conAccesos(c ? c.p : [Q.de(i, l)]) };
  }
  function ocultas(dev) { return SK.lugares.opciones(API.interfaz(), dev === 'celular'); }
  // Lo que se guarda de una distribución.
  function guardado(d) {
    var c = API.interfaz().inicio.celular || { normal: null, grandes: null };
    return !d.movil ? d.p[0] : { grande: d.grande, normal: d.grande ? c.normal : d.p, grandes: d.grande ? d.p : c.grandes };
  }
  // Lo del celular con sus dos modos escritos, también el que no se está usando. c: { grande, normal, grandes }.
  function completo(c) {
    var i = copia(API.interfaz()), r = { grande: c.grande };
    [['normal', false], ['grandes', true]].forEach(function (x) {
      if (c[x[0]]) { r[x[0]] = c[x[0]]; return; }
      i.inicio.celular = { grande: x[1], normal: null, grandes: null };
      r[x[0]] = Q.deCelular(i, apps()).p;
    });
    return r;
  }
  // «Sin reloj» era una opción antes de la cuadrícula: al primer cambio pasa a ser lo que hay puesto en cada uno.
  function completar(cambio) {
    var x = cambio.inicio;
    if (API.interfaz().reloj !== 'ninguno' || (!x && !cambio.reloj)) return cambio;
    if (!x) x = cambio.inicio = {};
    if (!('tablet' in x)) x.tablet = guardado(actual('tablet'));
    x.celular = completo(x.celular || guardado(actual('celular')));
    cambio.reloj = cambio.reloj || API.interfaz().relojSus;
    return cambio;
  }
  // Escribe lo que todavía sale de la lista de accesos: si no, al cambiar un favorito se correrían de lugar.
  function fijar() {
    var n = API.interfaz().inicio, c = n.celular;
    if (n.tablet && c && c.normal && c.grandes) return;
    API.cambiar(completar({ inicio: { tablet: guardado(actual('tablet')), celular: completo(guardado(actual('celular'))) } }));
  }

  // ---------- Cambios ----------
  var SUYO = ['inicio', 'ocultar', 'disenos', 'discordAbre', 'discord'];   // lo que cada dispositivo tiene aparte
  // Lo de ese dispositivo y, de lo que es de los dos, solo lo que toca el cambio: deshacer en uno no revierte lo que se eligió en el otro.
  function ahora(k, cambio) {
    var i = API.interfaz(), r = { inicio: guardado(actual(k)) };
    SUYO.slice(1).forEach(function (n) { r[n] = i[n][k]; });
    ['reloj', 'relojClima', 'fotos'].forEach(function (n) { if (n in cambio) r[n] = i[n]; });
    if (cambio.mate) { r.patio = i.mate.patio; r.cuero = i.mate.cuero; }
    return copia(r);
  }
  // Todo lo que se puede deshacer pasa por acá. b y t: lo que se dice abajo.
  function hacer(cambio, b, t) {
    O.antes[O.dev] = O.antes[O.dev].concat([ahora(O.dev, cambio)]).slice(-PASOS);
    // Las fotos son una sola lista: deshacer en el otro dispositivo se llevaría también las de ahora.
    if (cambio.fotos) O.antes[O.dev === 'tablet' ? 'celular' : 'tablet'] = O.antes[O.dev === 'tablet' ? 'celular' : 'tablet'].filter(function (f) { return !f.fotos; });
    O.msg = b || t ? { b: b || '', t: t || '' } : null;
    API.cambiar(completar(cambio));
  }
  function poner(d, id, b, t) {
    var x = id && G.donde(d, id);
    O.sel = id; O.nz = O.cel = null;
    if (x) ver(x.p);
    hacer({ inicio: uno(O.dev, guardado(d)) }, b, t);
  }
  function deshacer() {
    var k = O.dev, f = O.antes[k].pop(), a, x = {};
    if (!f) return;
    a = ahora(k, {});
    SUYO.forEach(function (n) { if (!igual(f[n], a[n])) x[n] = uno(k, f[n]); });
    ['reloj', 'relojClima', 'fotos'].forEach(function (n) { if (n in f && f[n] !== 'ninguno') x[n] = f[n]; });
    if (f.patio) { x.mate = copia(API.interfaz().mate); x.mate.patio = f.patio; x.mate.cuero = f.cuero; }
    O.sel = O.nz = O.cel = O.ed = null; O.msg = { b: SK.t('Listo,'), t: SK.t('volvió a como estaba.') };
    API.cambiar(completar(x));
  }
  function decir(b, t, mal) { O.msg = b || t ? { b: b, t: t, mal: !!mal } : null; pintar(); }
  function avisar(t) { decir('', t); }
  // «Reloj, Clima y 2 accesos».
  function juntos(ids) {
    var l = ids.filter(function (k) { return !Q.esAcceso(k); }).map(nombre), n = ids.length - l.length;
    if (n) l.push(n > 1 ? SK.t('{0} accesos', n) : SK.t('un acceso'));
    return l.length < 2 ? l.join('') : SK.t('{0} y {1}', l.slice(0, -1).join(', '), l[l.length - 1]);
  }
  function corridos(d, r, id) {
    var l = G.movidos(d, r, id);
    return !l.length ? SK.t('Nada más se movió.') : l.length > 1 ? SK.t('Se corrieron {0}.', juntos(l)) : SK.t('Se corrió {0}.', juntos(l));
  }
  function agregar(id, z, en) {
    var d = actual(O.dev), r = (en && G.mejor(d, id, z, en)) || G.mejor(d, id, z);
    if (!r) return decir(SK.t('No entra.'), SK.t('Apoyalo sobre uno igual de grande para reemplazarlo, o quitá algo.'), true);
    poner(r, id, SK.t('{0} ya está en Inicio.', nombre(id)), id === 'notas' && !SK.hayNotas(API.interfaz()) ? (window.matchMedia('(max-width: 680px)').matches ? SK.t('La sección Notas apareció abajo.') : SK.t('La sección Notas apareció a la izquierda.')) : corridos(d, r, id));
  }
  function quitar(id) {
    var d = G.quitar(actual(O.dev), id), i = copia(API.interfaz());
    i.inicio[O.dev] = guardado(d);
    poner(d, null, SK.t('{0} salió de Inicio.', nombre(id)), Q.esAcceso(id) ? SK.t('Sigue en Accesos.') : id === 'notas' && !SK.hayNotas(i) ? SK.t('La sección Notas se oculta; lo que escribiste queda guardado.') : SK.t('Su lugar queda libre.'));
  }
  function cambiarTamano(id, z) {
    var d = actual(O.dev), r = G.mejor(d, id, z, null, true), t = G.medidas(d, id)[z].join(' × ');
    if (r) poner(r, id, SK.t('{0} ahora mide {1}.', nombre(id), t), corridos(d, r, id));
    else decir(SK.t('No entra en {0}.', t), SK.t('Corré o quitá algo primero.'), true);
  }
  // Si hay lugar para uno nuevo de ese tamaño, corriendo a los demás. Se recuerda mientras no cambie lo que hay.
  var CABE = { de: '', r: {} };
  function cabe(d, id, z) {
    var de = JSON.stringify(d);
    if (CABE.de !== de) CABE = { de: de, r: {} };
    if (!((id + z) in CABE.r)) CABE.r[id + z] = !!G.mejor(d, id, z);
    return CABE.r[id + z];
  }

  // ---------- Elegir ----------
  function ver(p) { if (movil()) O.pag = p; }   // lo elegido queda a la vista también en la angosta
  function soltar() { O.sel = O.nz = O.cel = O.ed = null; decir(); }
  function tocar(id) {
    var d = actual(O.dev), x = G.donde(d, id), l;
    if (!x && Q.esAcceso(id) && !esDiscord(id)) return agregar(id, 'u', O.cel);
    O.sel = x && O.sel === id ? null : id; O.nz = null;
    if (x) { O.cel = null; ver(x.p); }
    else { l = G.preferidos(d, id); O.nz = l.filter(function (z) { return cabe(d, id, z); })[0] || l[0]; }
    decir();
  }
  // Desde las novedades: su panel, puesto o no, en el dispositivo que se esté organizando.
  function verPanel(id) {
    O.sel = O.cel = O.ed = null; O.parte = 'widgets';
    tocar(id);
  }
  function tocarLibre(p, f, c) {
    var e = O.cel, si = e && e.p === p && e.f === f && e.c === c;
    if (O.sel && !G.donde(actual(O.dev), O.sel)) return agregar(O.sel, O.nz, { p: p, f: f, c: c });
    O.cel = si ? null : { p: p, f: f, c: c }; O.sel = O.nz = O.ed = null; O.parte = 'widgets';
    ver(p);
    decir();
  }

  // ---------- Las vistas ----------
  // Una por página, a escala. Los marcos no se vuelven a crear: moverlos en la página los recargaría.
  function crearVista(k, p) {
    var v = { k: k, p: p, w: k === 'tablet' ? 1280 : 800, h: k === 'tablet' ? 800 : 360, n: {} };
    v.caja = SK.el('div', 'ps-vista ' + (k === 'tablet' ? '' : 'cel'));
    v.dentro = v.caja.appendChild(SK.el('div', 'ps-escala'));
    v.dentro.style.width = v.w + 'px'; v.dentro.style.height = v.h + 'px';
    v.marco = SK.el('iframe', 'ps-marco');
    v.marco.setAttribute('tabindex', '-1'); v.marco.setAttribute('aria-hidden', 'true');
    v.marco._datos = function () { var x = deVista(v); v.firma = JSON.stringify(x); return x; };
    v.marco.src = 'pc-muestra.html?formato=' + k;
    v.marco.addEventListener('load', function () { v.lista = true; mostrar(v); });
    v.dentro.appendChild(v.marco);
    v.capa = v.dentro.appendChild(SK.el('div', 'ps-capa'));
    v.libres = v.capa.appendChild(SK.el('div'));
    v.puestos = v.capa.appendChild(SK.el('div'));
    v.arriba = v.capa.appendChild(SK.el('div'));
    return v;
  }
  // Lo que necesita un marco para dibujar la página p de esa distribución. mas: { discord, cumple, foto, barras (las ocultas), panel (el de Discord) }.
  function datos(d, p, mas) {
    var i = copia(API.interfaz()), k = d.movil ? 'celular' : 'tablet', l = d.p[p], c = API.config();
    delete i.disenos;   // no se dibujan
    if (mas && mas.barras) i.ocultar[k] = mas.barras;
    if (mas && mas.panel) i.discord[k] = mas.panel;
    i.inicio = { tablet: d.movil ? null : l, celular: null };
    if (d.movil) { l = p ? [[], l] : [l, []]; i.inicio.celular = { grande: d.grande, normal: d.grande ? null : l, grandes: d.grande ? l : null }; }
    return { interfaz: i, apps: apps(), discord: !!mas && !!mas.discord, cumple: !!mas && !!mas.cumple, foto: (mas && mas.foto) || '', plan: !!(c && c.claude && c.claude.plan && c.claude.detalle) };
  }
  function deVista(v) {
    var A = O.arrastre, d = (A && v.k === O.dev && A.u && A.u.r) || actual(v.k), D = v.k === O.dev && dondeAbre(d);
    return datos(d, v.p, { discord: !!D && D.p === v.p, panel: D && D.panel, cumple: O.sel === 'mate' && API.cumple(), foto: O.sel === 'fotos' && SK.album.abierto(API.interfaz().fotos) });
  }
  SK.muestra = function (marco) { return marco._datos(); };   // lo pide pc-muestra.js al cargar
  function mostrar(v) {
    var x = deVista(v), f = JSON.stringify(x);
    if (!v.lista || v.firma === f) return;
    v.firma = f;
    v.marco.contentWindow.MUESTRA.poner(x);
  }
  function vistas(k) {
    var t;
    if (O.vistas[k]) return O.vistas[k];
    t = O.vistas[k] = { el: el.vistas.appendChild(SK.el('div', 'ps-dev')), l: [], tit: [] };
    (k === 'tablet' ? [0] : [0, 1]).forEach(function (p) {
      var v = crearVista(k, p);
      if (k === 'celular') t.tit.push(t.el.appendChild(SK.el('p', 'ps-pagina')));
      t.el.appendChild(v.caja);
      t.l.push(v);
    });
    return t;
  }
  // Las medidas salen de la ventana, y sus tamaños son los de pc.css: desde 900, el panel va a la derecha (.dos); más angosta, abajo, con
  // la vista fija arriba y de a una página del celular (.una), salvo que sea tan baja que se desplace todo junto.
  function angosta() { return window.matchMedia('(max-width: 899.98px)').matches; }
  function medir() {
    var w = el.inicio.clientWidth, h = window.innerHeight, una = angosta(), a, b;
    if (!w) return;
    if (una) {
      a = Math.min(w, h < 700 ? 640 : Math.max(340, (h - 560) * 1.6));
      b = Math.min(w, h < 700 ? 640 : Math.max(400, (h - 560) / .45));
    } else {
      a = Math.min(w - (w < 1040 ? 18 : 28) - SK.limitar(w * .36, 322, 340), Math.max(440, (h - 330) * 1.6));
      b = Math.min(a, Math.max(400, (h - 380) / .9));
    }
    a = Math.floor(a); b = Math.floor(b);
    el.inicio.classList.toggle('dos', !una);
    el.inicio.classList.toggle('una', una);
    el.inicio.classList.toggle('corta', una || a < 690);   // las barras no entran al lado de Tablet / Celular
    el.izq.style.width = una ? '' : a + 'px';
    [['tablet', a, 1280], ['celular', b, 800]].forEach(function (x) {
      if (!O.vistas[x[0]]) return;
      O.vistas[x[0]].el.style.width = x[1] + 'px';
      O.vistas[x[0]].l.forEach(function (v) {
        v.z = x[1] / x[2];
        v.caja.style.width = x[1] + 'px'; v.caja.style.height = Math.round(v.h * v.z) + 'px'; v.caja.style.borderRadius = 24 * v.z + 'px';
        v.dentro.style.transform = 'scale(' + v.z + ')';
        v.capa.style.setProperty('--z', 1 / v.z);
      });
    });
  }
  // Al pasar los 900 cambia lo que se dibuja, no solo las medidas. O.una: cómo se dibujó la última vez. Arrastrando, se pinta al soltar.
  function acomodar() { if (el.inicio.clientWidth && !O.arrastre && O.una !== angosta()) pintar(); else medir(); }

  // ---------- La capa ----------
  function medidas(d, p, o) { var h = G.hoja(d, p); o = o || ocultas(d.movil ? 'celular' : 'tablet'); return d.movil ? Q.medidasCelular(o, 800, h) : Q.medidas(o); }
  function caja(d, p, f, c, t, o) { var m = medidas(d, p, o), b = Q.en(m, f, c, t); b.x += m.x; b.y += m.y; return b; }
  function ubicar(n, b) { n.style.left = b.x + 'px'; n.style.top = b.y + 'px'; n.style.width = b.w + 'px'; n.style.height = b.h + 'px'; return n; }
  // d: lo que hay o, arrastrando, cómo va a quedar. Los botones de los widgets se conservan, para que se vea quién se corre.
  function capa(v, d) {
    var h = G.hoja(d, v.p), A = O.arrastre, u = A && A.u, corre = u && u.r && !u.re ? G.movidos(actual(O.dev), u.r, A.id) : [], ocupado = {}, estan = {}, D = dondeAbre(d), f, c, k;
    if (D && D.p !== v.p) D = null;
    if (D) for (f = 0; f < D.t[0]; f++) for (c = 0; c < D.t[1]; c++) ocupado[(D.f + f) + '-' + (D.col + c)] = 1;   // ahí se ve el panel de Discord
    d.p[v.p].forEach(function (x) {
      var t = G.medidas(d, x.id)[x.z], b = v.n[x.id], a = acceso(x.id), n = nombre(x.id), i, j;
      if (!b) {
        b = v.n[x.id] = v.puestos.appendChild(boton('ps-w', '', function () { if (!O.solto) tocar(x.id); }, 'w-' + x.id));
        b.addEventListener('pointerdown', function (e) { agarrar(e, x.id, null, true); });
        b.addEventListener('keydown', function (e) { mover(e, x.id); });
      }
      estan[x.id] = 1;
      for (i = 0; i < t[0]; i++) for (j = 0; j < t[1]; j++) ocupado[(x.f + i) + '-' + (x.c + j)] = 1;
      b.title = n;
      b.setAttribute('aria-label', n + ', ' + t.join(' × '));
      b.setAttribute('aria-pressed', !A && O.sel === x.id ? 'true' : 'false');
      b.className = 'ps-w' + (corre.indexOf(x.id) >= 0 ? ' corre' : u && u.re === x.id ? ' sale' : '') + (D && tapa(d, D, x) ? ' tapado' : '');
      b.innerHTML = !d.movil && a && a.favorito ? '<i class="ps-estrella">' + SK.icono('estrella', 14) + '</i>' : '';
      ubicar(b, caja(d, v.p, x.f, x.c, t));
    });
    for (k in v.n) if (!estan[k]) { v.puestos.removeChild(v.n[k]); delete v.n[k]; }
    v.libres.textContent = v.arriba.textContent = '';
    for (f = 0; f < h.filas; f++) for (c = 0; c < h.cols; c++) if (!ocupado[f + '-' + c]) libre(v, d, f, c);
    if (u && u.p === v.p) ubicar(v.arriba.appendChild(SK.el('div', u.r ? 'ps-aqui' + (u.re ? ' encima' : '') : 'ps-no')), caja(d, u.p, u.f, u.c, G.medidas(d, A.id)[A.z]));
    if (!A) { panelDiscord(v, d); esquinas(v, d); } else if (A.discord) panelDiscord(v, d);
  }
  function libre(v, d, f, c) {
    var e = O.cel, si = e && e.p === v.p && e.f === f && e.c === c, b = boton('ps-libre' + (si ? ' elegido' : ''), '', function () { tocarLibre(v.p, f, c); }, 'l-' + v.p + f + c);
    b.innerHTML = SK.icono('agregar', d.movil ? 24 : 30);
    b.setAttribute('aria-label', SK.t('Lugar libre, fila {0}, columna {1}', f + 1, c + 1));
    v.libres.appendChild(ubicar(b, caja(d, v.p, f, c, [1, 1])));
  }
  // En el borde derecho del elegido: la cruz lo quita y el tilde cierra sus opciones (los cambios ya están guardados).
  function esquinas(v, d) {
    var x = O.sel && G.donde(d, O.sel), D = dondeAbre(d), k, n;
    if (!x || x.p !== v.p || (D && tapa(d, D, x.x))) return;   // debajo del panel de Discord no se ve
    k = caja(d, v.p, x.x.f, x.x.c, G.medidas(d, O.sel)[x.x.z]); n = nombre(O.sel);
    function uno(clase, icono, texto, fn, clave, y) {
      var b = v.arriba.appendChild(boton('ps-x ' + clase, '', fn, clave));
      b.innerHTML = SK.icono(icono, d.movil ? 22 : 30, 2.4);
      b.title = texto; b.setAttribute('aria-label', texto);
      b.style.left = Math.min(k.x + k.w - (d.movil ? 27 : 34), v.w - (d.movil ? 42 : 54)) + 'px'; b.style.top = y + 'px';
    }
    uno('', 'cerrar', SK.t('Quitar {0} de Inicio', n), function () { quitar(O.sel); }, 'quitar-x', Math.max(k.y - 14, 2));
    uno('lista', 'tilde', SK.t('Listo'), function () { O.sel = null; decir(SK.t('Listo.'), SK.t('{0} quedó como lo ves.', n)); }, 'listo-x', k.y + k.h - (d.movil ? 30 : 40));
  }
  // Con el teclado: las flechas mueven un casillero al elegido, y los demás le hacen lugar.
  var FLECHAS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  function mover(e, id) {
    var g = FLECHAS[e.key], d, x, r;
    if (!g || O.sel !== id || O.arrastre) return;
    e.preventDefault();
    d = actual(O.dev); x = G.donde(d, id);
    r = G.acomodar(d, id, x.p, x.x.f + g[0], x.x.c + g[1], x.x.z);
    if (r) poner(r, id, SK.t('{0} cambió de lugar.', nombre(id)), corridos(d, r, id)); else decir(SK.t('{0} no entra ahí.', nombre(id)), SK.t('Quedó donde estaba.'), true);
  }

  // ---------- Arrastrar ----------
  // Lo que sigue al mouse: una foto del widget a la escala de la vista, con «No entra» si ahí no va.
  function fantasma(w, h) {
    var n = document.body.appendChild(SK.el('div', 'ps-fantasma'));
    n.style.width = w + 'px'; n.style.height = h + 'px';
    n.appendChild(SK.texto('b', '', SK.t('No entra')));
    return n;
  }
  function sobre(x, y) {
    return O.vistas[O.dev].l.filter(function (w) { if (w.caja.classList.contains('fuera')) return false; var b = w.caja.getBoundingClientRect(); return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom; })[0] || null;
  }
  // Sigue el puntero desde e. A los 6 px deja de ser un clic: empezar(). mover(ev) en cada paso y fin(guardar) al soltar o cancelar.
  function seguir(e, empezar, mover, fin) {
    var va = false, oyen = ['pointermove', 'pointerup', 'pointercancel', 'keydown'];
    if (O.dedo) return;   // ya se está llevando uno con otro dedo
    O.dedo = true;
    function terminar(guardar) {
      O.dedo = false;
      oyen.forEach(function (n) { document.removeEventListener(n, oir, true); });
      if (!va) return;
      document.body.classList.remove('ps-arrastrando');
      O.solto = true; setTimeout(function () { O.solto = false; }, 0);   // el clic que llega después de soltar no cuenta
      fin(guardar);
    }
    function oir(ev) {
      if (ev.type !== 'keydown' && ev.pointerId !== e.pointerId) return;   // otro dedo
      if (ev.type === 'pointermove') {
        if (!ev.buttons) return terminar(false);   // se soltó afuera y no llegó el aviso
        if (!va) {
          if (Math.abs(ev.clientX - e.clientX) + Math.abs(ev.clientY - e.clientY) < 6) return;
          va = true;
          document.body.classList.add('ps-arrastrando');
          empezar();
        }
        mover(ev);
      } else if (ev.type === 'pointerup') terminar(true);
      else if (ev.type === 'pointercancel' || ev.key === 'Escape') { if (ev.type === 'keydown' && va) { ev.preventDefault(); ev.stopPropagation(); } terminar(false); }
    }
    oyen.forEach(function (n) { document.addEventListener(n, oir, true); });
  }
  // De la vista o del panel, con el centro bajo el puntero. Las cuentas se hacen solo al cambiar de casillero, y mientras tanto la vista
  // muestra cómo va a quedar. z0: el tamaño, si todavía no está. dedo: si también se puede con el dedo (en el panel, lo desplaza).
  function agarrar(e, id, z0, dedo) {
    var d = actual(O.dev), de = G.donde(d, id), z = de ? de.x.z : z0 || G.preferidos(d, id)[0], t = G.medidas(d, id)[z], A, celda = '';
    if (e.button || O.arrastre || (e.pointerType === 'touch' && !dedo)) return;
    seguir(e, function () {
      var v = O.vistas[O.dev].l[de ? de.p : 0], k = de ? caja(d, de.p, de.x.f, de.x.c, t) : caja(d, movil() ? 1 : 0, 0, 0, t), D = dondeAbre(d);
      A = { id: id, z: z, u: null, el: fantasma(k.w * v.z, k.h * v.z) };
      if (de && v.lista && !D) A.el.insertBefore(SK.fotos.poner(SK.fotos.copiar(v.marco), k.w * v.z, k), A.el.firstChild);
      else fotoDe(id, z, k.w * v.z, function (n) { A.el.insertBefore(n, A.el.firstChild); });
      if (de) O.sel = null;
      O.cel = O.msg = null;
      O.arrastre = A;
      repintar();
    }, function (ev) {
      var w = sobre(ev.clientX, ev.clientY), u = null, b, q, h, f, c, clave;
      A.el.style.transform = 'translate(' + ev.clientX + 'px,' + ev.clientY + 'px) translate(-50%,-50%)';
      if (w) {
        b = w.capa.getBoundingClientRect(); q = medidas(d, w.p); h = G.hoja(d, w.p);
        f = SK.limitar(Math.round(((ev.clientY - b.top) / w.z - q.y) / (q.ch + Q.G) - t[0] / 2), 0, Math.max(0, h.filas - t[0]));
        c = SK.limitar(Math.round(((ev.clientX - b.left) / w.z - q.x) / (q.cw + Q.G) - t[1] / 2), 0, Math.max(0, h.cols - t[1]));
      }
      clave = w ? w.p + '-' + f + '-' + c : '';
      if (clave === celda) return;
      celda = clave;
      if (w) {
        u = { p: w.p, f: f, c: c, re: G.encima(d, id, w.p, f, c, z), solo: d.grande && !w.p && !Q.esAcceso(id) };   // solo: ahí van solo accesos
        if (u.re) u.nueva = G.reemplazar(d, u.re, id, z); else u.r = u.nueva = u.solo ? null : G.acomodar(d, id, w.p, f, c, z);
        if (u.re) u.r = d;   // en la vista sigue el que sale, apagado
      }
      A.u = u;
      A.el.classList.toggle('mal', !!u && !u.nueva);
      repintar();
    }, function (guardar) {
      var u = A.u;
      document.body.removeChild(A.el);
      O.arrastre = null;
      if (!guardar || !u) return pintar();
      if (u.re) return poner(u.nueva, id, SK.t('{0} reemplazó a {1}.', nombre(id), nombre(u.re)), Q.esAcceso(u.re) ? SK.t('Sigue en Accesos.') : '');
      if (!u.nueva) return u.solo ? decir(SK.t('No entra ahí.'), SK.t('En los accesos grandes van solo accesos: los widgets, en la página 2.'), true) :
        decir(SK.t('{0} no entra ahí.', nombre(id)), de ? SK.t('Quedó donde estaba.') : SK.t('Apoyalo sobre uno igual de grande para reemplazarlo, o quitá algo.'), true);
      if (de && igual(d.p.map(ordenada), u.nueva.p.map(ordenada))) { O.sel = id; return pintar(); }
      poner(u.nueva, id, de ? SK.t('{0} cambió de lugar.', nombre(id)) : SK.t('{0} ya está en Inicio.', nombre(id)), corridos(d, u.nueva, id));
    });
  }
  function repintar() {
    var d = (O.arrastre.u && O.arrastre.u.r) || actual(O.dev);
    O.vistas[O.dev].l.forEach(function (v) { capa(v, d); mostrar(v); });
    pie(d);
  }
  function ordenada(l) { return l.slice().sort(function (a, b) { return a.id < b.id ? -1 : 1; }); }
  // La foto de un widget solo, en ese tamaño y de ese ancho.
  function fotoDe(id, z, ancho, fn) {
    var m = movil(), d = { movil: m, grande: false, p: m ? [[], [{ id: id, f: 0, c: 0, z: z }]] : [[{ id: id, f: 0, c: 0, z: z }]] }, p = m ? 1 : 0;
    SK.fotos.pedir(O.dev, datos(d, p), function (foto) { fn(SK.fotos.poner(foto, ancho, caja(d, p, 0, 0, G.medidas(d, id)[z]))); });
  }

  // ---------- Discord al usarlo ----------
  // Dónde se abre su panel, con su acceso elegido: { p (página), o (de cuadricula.js, abre; null: la pantalla entera), c: caja, t, f, col, panel }.
  // En el celular, sobre la página de su acceso; en la otra va igual.
  function dondeAbre(d, l) {
    var i = API.interfaz(), k = d.movil ? 'celular' : 'tablet', A = O.arrastre, x, p, r, h, n;
    if (!O.sel || !esDiscord(O.sel) || !i.discordAbre[k] || (A && !A.discord)) return null;
    x = G.donde(d, O.sel); p = x ? x.p : 0;
    r = copia(i.discord[k]);
    if (l || (A && A.l)) r.l = l || A.l;
    n = {}; n.discord = uno(k, r);
    h = G.hoja(d, p);
    x = Q.abre(n, d.movil, d.grande, p);
    if (!x) return { p: p, o: null, t: [h.filas, h.cols], f: 0, col: 0, caja: caja(d, p, 0, 0, [h.filas, h.cols]), panel: r };
    n = Q.panel(d.p[p], apps(), x);
    return { p: p, o: x, t: n.t, f: n.f, col: n.c, caja: caja(d, p, n.f, n.c, n.t), panel: r, pan: n };
  }
  function panelDiscord(v, d) {
    var D = dondeAbre(d), n;
    if (!D || D.p !== v.p) return;
    n = v.arriba.appendChild(boton('ps-dc-panel' + (D.f ? '' : ' alto') + (O.arrastre ? ' va' : '') + (D.o ? '' : ' fijo'), '', null, 'dc-panel'));
    n.appendChild(SK.texto('span', '', D.o ? SK.t('Se abre acá') : SK.t('Se abre en pantalla entera')));
    n.setAttribute('aria-label', D.o ? SK.t('Panel de Discord, arrastralo para cambiarlo de lugar') : SK.t('Se abre en pantalla entera'));
    ubicar(n, D.caja);
    if (!D.o) return;
    n.addEventListener('pointerdown', function (e) { agarrarDiscord(e, true); });
    n.addEventListener('keydown', function (e) {
      var g = FLECHAS[e.key], f, c;
      if (!g || O.arrastre) return;
      e.preventDefault();
      f = SK.limitar(D.f + g[0] * D.t[0], 0, D.o.q.filas - D.t[0]); c = g[1] ? (g[1] > 0 ? 1 : 0) : D.col >= D.o.q.cols / 4 ? 1 : 0;
      ponerDiscord({ l: [f, c] });
    });
  }
  function ponerDiscord(x, b, t) { var r = copia(API.interfaz().discord[O.dev]); Object.keys(x).forEach(function (k) { r[k] = x[k]; }); hacer({ discord: uno(O.dev, r) }, b, t); }
  // El panel de Discord, a media pantalla: del lado y en la fila donde esté el puntero.
  function agarrarDiscord(e, dedo) {
    var d = actual(O.dev), D = dondeAbre(d), v = D && O.vistas[O.dev].l[D.p], A, antes = '';
    if (e.button || O.arrastre || !D || !D.o || (e.pointerType === 'touch' && !dedo)) return;
    seguir(e, function () {
      A = { discord: true, l: null, el: fantasma(D.caja.w * v.z, D.caja.h * v.z) };
      fotoDiscord(d, D.caja.w * v.z, function (n) { A.el.insertBefore(n, A.el.firstChild); });
      O.arrastre = A; O.msg = null;
      repintar();
    }, function (ev) {
      var b = v.capa.getBoundingClientRect(), q = medidas(d, D.p), x = (ev.clientX - b.left) / v.z, y = (ev.clientY - b.top) / v.z, n = D.o.q.filas - D.t[0], f;
      A.el.style.transform = 'translate(' + ev.clientX + 'px,' + ev.clientY + 'px) translate(-50%,-50%)';
      if (sobre(ev.clientX, ev.clientY) !== v) A.l = null;
      else {
        f = (y - q.y) / (q.ch + Q.G) - D.t[0] / 2;
        A.l = [D.t[0] === 2 ? (f >= n / 2 ? n : 0) : SK.limitar(Math.round(f), 0, n), x > q.x + (v.w - q.x) / 2 ? 1 : 0];
      }
      if (JSON.stringify(A.l) === antes) return;
      antes = JSON.stringify(A.l);
      repintar();
    }, function (guardar) {
      document.body.removeChild(A.el);
      O.arrastre = null;
      if (guardar && A.l) ponerDiscord({ l: A.l }); else pintar();
    });
  }
  function fotoDiscord(d, ancho, fn) {
    var D = dondeAbre(d, [0, 0]), h = G.hoja(d, D.p), s = { movil: d.movil, grande: d.grande, p: d.p.map(function () { return []; }) };
    s.p[D.p] = [{ id: O.sel, f: h.filas - 1, c: h.cols - 1, z: 'u' }];
    SK.fotos.pedir(O.dev, datos(s, D.p, { discord: true, panel: D.panel }), function (foto) { fn(SK.fotos.poner(foto, ancho, D.caja)); });
  }
  function tapa(d, D, y) { return Q.toca(y, D.pan || { f: 0, c: 0, t: D.t }, D.o ? D.o.q : G.hoja(d, D.p)); }
  // Lo que esconde mientras está abierto. Los que pasan a una fila siguen a la vista.
  function queTapa(d, D) {
    var q = D.o ? D.o.q : G.hoja(d, D.p), pan = D.pan || { f: 0, c: 0, t: D.t }, l;
    l = d.p[D.p].filter(function (y) { return Q.toca(y, pan, q) && y.id !== O.sel && !(pan.presta && pan.presta.a === y.id) && (Q.esAcceso(y.id) || !D.o || Q.achicado(y, pan, q) < 0); }).map(function (y) { return y.id; });
    return l.length ? SK.t('Tapa {0} mientras está abierto.', juntos(l)) : SK.t('No tapa nada.');
  }
  function resumenDiscord(d) {
    var D = dondeAbre(d), lado, fila;
    if (!D) return SK.t('Al tocarlo se abre solo en la PC.');
    if (!D.o) return SK.t('Al tocarlo, su panel ocupa toda la pantalla.');
    lado = D.col >= D.o.q.cols / 4;
    fila = D.t[0] === 2 || D.o.q.filas === 2 ? (D.f ? (lado ? SK.t('Su panel se abre abajo a la derecha.') : SK.t('Su panel se abre abajo a la izquierda.')) : lado ? SK.t('Su panel se abre arriba a la derecha.') : SK.t('Su panel se abre arriba a la izquierda.')) :
      lado ? SK.t('Su panel se abre en la fila {0} a la derecha.', D.f + 1) : SK.t('Su panel se abre en la fila {0} a la izquierda.', D.f + 1);
    return fila + ' ' + queTapa(d, D);
  }

  // ---------- El panel ----------
  function panel(d) {
    var p = el.panel, x = O.sel && G.donde(d, O.sel), enc = O.sel === 'fotos' ? SK.album.abierto(API.interfaz().fotos) : SK.album.cerrar(), cual = O.dev + (O.sel || O.parte) + (enc ? '+' : ''), arriba = p.scrollTop;
    p.textContent = '';
    if (!O.sel) { solapas(p); if (O.parte === 'disenos') disenos(p, d); else todos(p, d); }
    else if (enc) SK.album.encuadre(p, API.interfaz().fotos, enLaPantalla(d, O.sel, x ? x.x.z : O.nz));
    else if (esDiscord(O.sel)) deDiscord(p, d, x);
    else if (x) detalle(p, d, x);
    else nuevo(p, d);
    p.scrollTop = O.cual === cual ? arriba : 0;
    O.cual = cual;
  }
  // Lo que mide ahí un widget de ese tamaño, en px: { x, y, w, h, z }.
  function enLaPantalla(d, id, z) { var k = caja(d, d.movil ? 1 : 0, 0, 0, G.medidas(d, id)[z]); k.z = z; return k; }
  function solapas(p) {
    var g = p.appendChild(SK.el('div', 'segmentos ps-partes'));
    g.setAttribute('role', 'group'); g.setAttribute('aria-label', SK.t('Qué se ve en el panel'));
    [['widgets', SK.t('Widgets')], ['disenos', SK.t('Diseños')]].forEach(function (x) {
      g.appendChild(boton('', x[1], function () { O.parte = x[0]; O.ed = O.cel = null; decir(); }, 'parte-' + x[0])).setAttribute('aria-pressed', O.parte === x[0] ? 'true' : 'false');
    });
  }
  function todos(p, d) {
    var c = p.appendChild(SK.el('div', 'ps-tit')), g;
    c.appendChild(SK.texto('h3', '', SK.t('Widgets')));
    c.appendChild(SK.texto('span', '', O.cel ? SK.t('Elegí qué va ahí') : SK.t('Tocá o arrastrá')));
    g = p.appendChild(SK.el('div', 'ps-widgets'));
    Object.keys(W).forEach(function (id) {
      var b = g.appendChild(delPanel('ps-cw', id, d));
      b.insertBefore(SK.el('span', 'ps-mini'), b.firstChild).appendChild(SK.miniatura(id, API.interfaz()));
      b.appendChild(SK.texto('b', '', nombre(id)));
    });
    p.appendChild(SK.texto('h3', '', SK.t('Accesos')));
    g = p.appendChild(SK.el('div', 'ps-accesos'));
    apps().forEach(function (a) {
      var b = g.appendChild(delPanel('ps-ca', 'a:' + a.id, d));
      b.title = a.name;
      b.insertBefore(cuadro(a), b.firstChild);
    });
    if (!apps().length) g.appendChild(SK.texto('p', 'nota', SK.t('Todavía no hay accesos: agregalos en Accesos.')));
    if (angosta()) { p.appendChild(SK.texto('h3', '', SK.t('Mostrar'))); p.appendChild(el.chips); }
  }
  function delPanel(clase, id, d) {
    var b = boton(clase, '', function () { if (!O.solto) tocar(id); }, 'p-' + id), si = !!G.donde(d, id);
    b.setAttribute('aria-pressed', O.sel === id ? 'true' : 'false');
    b.setAttribute('aria-label', si ? SK.t('{0}, ya está en Inicio', nombre(id)) : SK.t('{0}, agregar a Inicio', nombre(id)));
    if (si) { b.classList.add('puesto'); b.appendChild(SK.el('i', 'ps-ok', SK.icono('tilde', 14, 2.6))); }
    b.addEventListener('pointerdown', function (e) { agarrar(e, id); });
    return b;
  }
  // Un acceso como se ve en el dispositivo: el ícono sobre su color.
  function cuadro(a) {
    var n = SK.el('span', 'ps-ico' + (a.propio ? ' propio' : a.entero ? ' entero' : '')), i;
    function inicial() { return SK.texto('b', '', (a.name || '?').charAt(0).toUpperCase()); }
    if (!a.propio && a.color) n.style.background = a.color;
    if (a.icon) { i = n.appendChild(SK.el('img')); i.alt = ''; i.draggable = false; i.src = a.icon; i.addEventListener('error', function () { n.replaceChild(inicial(), i); }); }
    else if (a.glifo) n.innerHTML = SK.icono(a.glifo, 26);
    else n.appendChild(inicial());
    return n;
  }
  function cabeza(p, titulo, texto) {
    var b = p.appendChild(boton('ps-volver', '', soltar, 'todos'));
    b.innerHTML = SK.icono('flecha-izquierda', 18);
    b.appendChild(SK.texto('span', '', SK.t('Todos los widgets')));
    p.appendChild(SK.texto('h2', '', titulo));
    p.appendChild(SK.texto('p', 'nota', texto));
  }
  function tamanos(p, d, titulo, elegido, fn, armar) {
    var l = G.tamanos(d, O.sel), g;
    if (l.length < 2 && !armar) return;
    p.appendChild(SK.texto('h3', '', titulo));
    g = p.appendChild(SK.el('div', 'ps-tamanos'));
    l.forEach(function (z) {
      var m = G.medidas(d, O.sel)[z], c = g.appendChild(boton('', '', function () { if (!O.solto && z !== elegido) fn(z); }, 't-' + z)), i = c.appendChild(SK.el('i'));
      i.style.width = m[1] * 13 + 'px'; i.style.height = m[0] * 13 + 'px';
      c.appendChild(SK.texto('span', '', m.join(' × ')));
      c.setAttribute('aria-pressed', z === elegido ? 'true' : 'false');
      if (armar) armar(c, z);
    });
  }
  function detalle(p, d, x) {
    var id = O.sel, a = acceso(id);
    cabeza(p, nombre(id), a ? SK.t('Acceso directo.') : W[id][1]);
    tamanos(p, d, SK.t('Tamaño'), x.x.z, function (z) { cambiarTamano(id, z); });
    API.opciones(p, id, a, d);
    p.appendChild(boton('boton peligro ps-quitar', SK.t('Quitar de Inicio'), function () { quitar(id); }, 'quitar'));
  }
  // Uno que todavía no está: tamaño, estilo y la pieza para llevarlo a la pantalla.
  function nuevo(p, d) {
    var id = O.sel, entra = cabe(d, id, O.nz), k = enLaPantalla(d, id, O.nz), conEstilo = /^(reloj|mate|pomodoro|fotos)$/.test(id), n, e;
    cabeza(p, nombre(id), W[id][1]);
    tamanos(p, d, SK.t('Elegí el tamaño'), O.nz, function (z) { O.nz = z; decir(); }, function (c, z) {
      if (!cabe(d, id, z)) { c.className = 'no'; c.setAttribute('aria-label', SK.t('{0}, no entra', c.textContent)); }
      c.addEventListener('pointerdown', function (ev) { agarrar(ev, id, z); });
    });
    API.estilos(p, id, O.nz);
    n = p.appendChild(SK.el('div', 'ps-pieza' + (conEstilo ? ' chica' : '')));
    n.addEventListener('pointerdown', function (ev) { agarrar(ev, id, O.nz); });
    e = Math.min(272 / k.w, (angosta() ? 112 : conEstilo ? 128 : 186) / k.h, d.movil ? .93 : .62);
    fotoDe(id, O.nz, Math.round(k.w * e), function (f) { n.appendChild(f); });
    if (!entra) return p.appendChild(SK.texto('p', 'ps-noentra', SK.t('Así no entra. Elegí otro tamaño o apoyalo sobre un widget igual de grande para reemplazarlo.')));
    p.appendChild(SK.texto('p', 'nota ps-centro', SK.t('Arrastralo a la pantalla')));
    p.appendChild(boton('boton ps-agregar', SK.t('Agregar'), function () { agregar(id, O.nz, O.cel); }, 'agregar'));
  }
  function deDiscord(p, d, x) {
    var i = API.interfaz(), D = dondeAbre(d), n;
    cabeza(p, 'Discord', SK.t('Un acceso con panel propio: micrófono, salir del canal, personas y sonidos.'));
    API.discord(p, { dev: O.dev, abre: i.discordAbre[O.dev], como: i.discord[O.dev], poner: ponerDiscord, abrir: function (si) { hacer({ discordAbre: uno(O.dev, si) }); }, lugar: function () {
      n = p.appendChild(SK.el('div', 'ps-pieza chica ps-pieza-dc'));
      n.addEventListener('pointerdown', function (e) { agarrarDiscord(e); });
      fotoDiscord(d, Math.round(D.caja.w * (d.movil ? .72 : .44)), function (f) { n.appendChild(f); });
      p.appendChild(SK.texto('p', 'nota ps-centro', SK.t('Arrastralo al lugar que quieras')));
    } });
    if (x) API.opciones(p, O.sel, acceso(O.sel), d);
    if (x) p.appendChild(boton('boton peligro ps-quitar', SK.t('Quitar de Inicio'), function () { quitar(O.sel); }, 'quitar'));
    else p.appendChild(boton('boton ps-agregar ps-abajo', SK.t('Agregar'), function () { agregar(O.sel, 'u', O.cel); }, 'agregar'));
  }

  // ---------- Diseños ----------
  // Los que guardó la persona, de cada dispositivo, y el original: { id, n, o: barras ocultas, g: accesos grandes, p: páginas }.
  function original(d) { return { id: 0, n: 'Original', o: { lateral: false, musica: false }, g: d.grande, p: d.movil ? Q.originalCelular(d.grande, apps()) : [Q.original(apps())] }; }
  function esElDe(d, g) { return d.grande === g.g && igual(ocultas(O.dev), g.o) && igual(d.p.map(ordenada), conAccesos(g.p).map(ordenada)); }
  function disenos(p, d) {
    var S = API.interfaz().disenos[O.dev], sel = S.l.filter(function (g) { return g.id === S.a; })[0] || original(d), limpio = esElDe(d, sel), f = p.appendChild(SK.el('div', 'ps-guardar')), l, n, x;
    function guarda(lista, a, b, t) { O.ed = null; hacer({ disenos: uno(O.dev, { a: a, l: lista }) }, b, t); }
    function este(id, nombre) { return { id: id, n: nombre, o: ocultas(O.dev), g: d.grande, p: copia(d.p) }; }
    function nuevo() {
      if (S.l.length >= MAX_DISENOS) return decir(SK.t('Ya hay {0} diseños guardados.', MAX_DISENOS), SK.t('Borrá uno para guardar otro.'), true);
      O.ed = { id: 0, n: '' }; decir(); enfocar('nombre');
    }
    function listo() {
      var id = O.ed.id, n = O.ed.n.trim() || SK.t('Diseño {0}', S.l.length + 1);
      if (id) return guarda(S.l.map(function (g) { g = copia(g); if (g.id === id) g.n = n; return g; }), S.a, SK.t('Listo.'), SK.t('Ahora se llama {0}.', n));
      id = Date.now();
      guarda([este(id, n)].concat(S.l), id, SK.t('Guardado.'), SK.t('{0} ya está en tus diseños.', n));
    }
    function cancelar() { O.ed = null; pintar(); }
    if (O.ed) {
      n = f.appendChild(SK.el('input'));
      n.type = 'text'; n.maxLength = 24; n.value = O.ed.n; n.placeholder = SK.t('Ponele un nombre');
      n.setAttribute('aria-label', SK.t('Nombre del diseño')); n.setAttribute('data-clave', 'nombre');
      n.addEventListener('input', function () { O.ed.n = n.value; });
      n.addEventListener('keydown', function (e) { if (e.key === 'Enter') listo(); else if (e.key === 'Escape') { e.stopPropagation(); cancelar(); } });
      x = f.appendChild(SK.el('div', 'ps-dos'));
      x.appendChild(boton('boton', SK.t('Cancelar'), cancelar, 'nombre-no'));
      x.appendChild(boton('boton ps-agregar', SK.t('Guardar'), listo, 'nombre-si'));
    } else if (sel.id && !limpio) {
      f.appendChild(boton('boton ps-agregar', SK.t('Guardar los cambios'), function () { guarda(S.l.map(function (g) { return g.id === sel.id ? este(g.id, g.n) : g; }), S.a, SK.t('Guardado.'), SK.t('{0} quedó como lo ves.', sel.n)); }, 'guardar'));
      f.appendChild(boton('boton', SK.t('Guardar como nuevo'), nuevo, 'guardar-nuevo'));
    } else f.appendChild(boton('boton ps-agregar', SK.t('Guardar este diseño'), nuevo, 'guardar-nuevo'));
    l = p.appendChild(SK.el('div', 'ps-disenos'));
    S.l.concat([original(d)]).forEach(function (g) {
      var mio = g.id === sel.id, si = mio && limpio, c = l.appendChild(SK.el('div', 'ps-diseno' + (si ? ' si' : ''))), b, m, t;
      b = c.appendChild(boton('ps-usar', '', function () { if (!si) usar(g, S); }, 'diseno-' + g.id));
      b.setAttribute('aria-pressed', si ? 'true' : 'false');
      m = b.appendChild(SK.el('span', 'ps-foto-diseno' + (d.movil ? ' cel' : '')));
      SK.fotos.pedir(O.dev, datos({ movil: d.movil, grande: g.g, p: conAccesos(g.p) }, 0, { barras: g.o }), function (foto) { m.appendChild(SK.fotos.poner(foto, 132)); });
      t = b.appendChild(SK.el('span'));
      t.appendChild(SK.texto('b', '', g.n));
      t.appendChild(SK.texto('small', '', si ? SK.t('Es el que ves') : !g.id ? SK.t('El que trae {0}', 'Dockit') : mio ? SK.t('Con cambios sin guardar') : SK.t('Tocá para usarlo')));
      if (!g.id) return;
      t = c.appendChild(SK.el('span', 'ps-acciones'));
      [['lapiz', SK.t('Cambiar el nombre de {0}', g.n), function () { O.ed = { id: g.id, n: g.n }; decir(); enfocar('nombre'); }], ['papelera', SK.t('Borrar {0}', g.n), function () {
        guarda(S.l.filter(function (y) { return y.id !== g.id; }), S.a === g.id ? 0 : S.a, SK.t('Se borró {0}.', g.n), SK.t('La pantalla quedó igual.'));
      }]].forEach(function (y) {
        var a = t.appendChild(boton('', '', y[2], y[0] + '-' + g.id));
        a.innerHTML = SK.icono(y[0], 20);
        a.title = y[1]; a.setAttribute('aria-label', y[1]);
      });
    });
  }
  function usar(g, S) {
    var d = { movil: movil(), grande: g.g, p: conAccesos(g.p) };
    O.sel = O.cel = O.ed = null;
    hacer({ inicio: uno(O.dev, guardado(d)), ocultar: uno(O.dev, g.o), disenos: uno(O.dev, { a: g.id, l: S.l }) }, g.id ? g.n + '.' : SK.t('Volvió el original.'), movil() ? SK.t('Ya se ve en tu celular.') : SK.t('Ya se ve en tu tablet.'));
  }
  function enfocar(k) { var n = visible(k); if (n) { n.focus(); if (n.setSelectionRange) n.setSelectionRange(n.value.length, n.value.length); } }

  // ---------- Dibujo ----------
  function chip(caja, k, texto, si, fn) { var b = caja.appendChild(boton('chip', texto, fn, k)); b.setAttribute('aria-pressed', si ? 'true' : 'false'); return b; }
  function barra(d) {
    var o = ocultas(O.dev), g;
    el.barra.textContent = el.chips.textContent = '';
    g = el.barra.appendChild(SK.el('div', 'segmentos'));
    g.setAttribute('role', 'group'); g.setAttribute('aria-label', SK.t('Qué dispositivo se organiza'));
    [['tablet', SK.t('Tablet')], ['celular', SK.t('Celular')]].forEach(function (y) {
      g.appendChild(boton('', y[1], function () { if (O.dev === y[0]) return; O.dev = y[0]; soltar(); }, 'dev-' + y[0])).setAttribute('aria-pressed', O.dev === y[0] ? 'true' : 'false');
    });
    if (d.movil && angosta()) {
      g = el.barra.appendChild(SK.el('div', 'segmentos'));
      g.setAttribute('role', 'group'); g.setAttribute('aria-label', SK.t('Página del celular'));
      [SK.t('Pág. 1'), SK.t('Pág. 2')].forEach(function (t, p) {
        g.appendChild(boton('', t, function () { O.pag = p; pintar(); }, 'pag-' + p)).setAttribute('aria-pressed', O.pag === p ? 'true' : 'false');
      });
    }
    if (!angosta()) { if (el.chips.parentNode !== el.izq) el.izq.insertBefore(el.chips, el.vistas); }
    else if (el.chips.parentNode) el.chips.parentNode.removeChild(el.chips);   // en la angosta van al final del panel (todos)
    [['lateral', SK.t('Barra lateral')], ['musica', SK.t('Controles de música')]].forEach(function (y) {
      chip(el.chips, 'barra-' + y[0], y[1], !o[y[0]], function () { var x = copia(o); x[y[0]] = !x[y[0]]; hacer({ ocultar: uno(O.dev, x) }); }).title = SK.t('Oculta, aparece un rato al tocar la rayita del borde.');
    });
    if (d.movil) chip(el.chips, 'grandes', SK.t('Accesos grandes'), d.grande, function () {
      var c = API.interfaz().inicio.celular || { normal: null, grandes: null };
      O.sel = O.nz = O.cel = null;
      hacer({ inicio: { celular: { grande: !d.grande, normal: c.normal, grandes: c.grandes } } });
    });
  }
  function dice(d) {
    var A = O.arrastre, u = A && A.u, x = O.sel;
    if (A && A.discord) return ['Discord.', resumenDiscord(d)];
    if (u) return u.re ? [SK.t('{0} reemplaza a {1}.', nombre(A.id), nombre(u.re)), SK.t('Soltá para confirmar.')] :
      u.r ? [SK.t('{0} queda acá.', nombre(A.id)), G.movidos(actual(O.dev), u.r, A.id).length ? SK.t('Los demás le hacen lugar. Soltá para confirmar.') : SK.t('Soltá para confirmar.')] :
      u.solo ? ['', SK.t('En los accesos grandes van solo accesos: los widgets, en la página 2.')] : [SK.t('{0} no entra acá.', nombre(A.id)), SK.t('Probá en otro lado o encima de uno igual de grande.')];
    if (A) return [nombre(A.id), SK.t('Llevalo a donde quieras.')];
    if (O.msg) return [O.msg.b, O.msg.t];
    if (x && esDiscord(x)) return ['Discord.', resumenDiscord(d)];
    if (x) return [nombre(x) + '.', G.donde(d, x) ? SK.t('Arrastralo a donde quieras: los demás le hacen lugar.') : cabe(d, x, O.nz) ? SK.t('Elegí el tamaño y arrastralo, o tocá Agregar.') : SK.t('En ese tamaño no hay lugar.')];
    if (O.cel) return [SK.t('Lugar libre.'), angosta() ? SK.t('Elegí abajo qué va ahí.') : SK.t('Elegí a la derecha qué va ahí.')];
    return ['', O.parte === 'disenos' ? SK.t('Armá la pantalla a tu gusto y guardala con un nombre.') : SK.t('Tocá un widget para elegir su tamaño, o arrastralo directo.')];
  }
  function pie(d) {
    var t = dice(d), A = O.arrastre;
    el.nombre.textContent = t[0];
    el.texto.textContent = (t[0] ? ' ' : '') + t[1];
    el.pie.classList.toggle('mal', A ? !!A.u && !A.u.nueva : !!O.msg && !!O.msg.mal);
    el.deshacer.hidden = !!A || !O.antes[O.dev].length;
  }
  // Una misma clave puede estar también en la vista del otro dispositivo o en una página escondida.
  function visible(k) {
    return Array.prototype.filter.call(el.inicio.querySelectorAll('[data-clave="' + k + '"]'), function (n) { return n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden'; })[0] || null;
  }
  function pintar() {
    var d, foco, t, k, n;
    if (!el.inicio || !el.inicio.clientWidth || O.arrastre || O.ordena) return;   // sin verse no se puede medir: se pinta al volver; arrastrando, al soltar
    if (!SK.pc.accesos()) { el.texto.textContent = SK.t('Cargando…'); el.deshacer.hidden = true; return; }
    O.una = angosta();
    d = actual(O.dev);
    if (O.sel && !W[O.sel] && !acceso(O.sel)) O.sel = null;
    if (O.sel && !O.nz && !G.donde(d, O.sel)) O.nz = G.preferidos(d, O.sel)[0];
    foco = el.inicio.contains(document.activeElement) && document.activeElement.getAttribute('data-clave');
    t = vistas(O.dev);
    for (k in O.vistas) O.vistas[k].el.classList.toggle('fuera', k !== O.dev);
    if (t.tit.length) { t.tit[0].textContent = d.grande ? SK.t('Página 1 · accesos grandes') : SK.t('Página 1'); t.tit[1].textContent = SK.t('Página 2'); }
    medir();
    barra(d);
    t.l.forEach(function (v) { v.caja.classList.toggle('fuera', d.movil && angosta() && v.p !== O.pag); capa(v, d); mostrar(v); });
    pie(d);
    panel(d);
    if (!foco) return;
    n = visible(foco) || (O.sel && visible('w-' + O.sel)) || el.panel.querySelector('button');
    if (n) n.focus({ preventScroll: true });
  }

  // No se pudo guardar: lo que se deshacía ya no corresponde.
  function olvidar() { O.sel = O.nz = O.cel = O.ed = null; O.msg = { b: SK.t('No se pudo guardar:'), t: SK.t('quedó como estaba.'), mal: true }; O.antes = { tablet: [], celular: [] }; }

  // api: { interfaz(), config(), cambiar(parche), estilos(caja, id), opciones(caja, id, acceso, d), discord(caja, como), cumple() }.
  // Para ordenar algo dentro del panel (pc-album.js): como seguir(), sin que un cambio que termina de guardarse lo redibuje por la mitad.
  function seguirEnPanel(e, empezar, mover, fin) { seguir(e, function () { O.ordena = true; empezar(); }, mover, function (guardar) { O.ordena = false; fin(guardar); }); }
  SK.organizador = { fotos: function () { return API.interfaz().fotos; }, seguir: seguirEnPanel, pintar: pintar, verPanel: verPanel, avisar: avisar, hacer: hacer, olvidar: olvidar, fijar: fijar, crear: function (raiz, api) {
    var p;
    API = api;
    el.inicio = raiz;
    el.izq = raiz.appendChild(SK.el('div', 'ps-izq'));
    el.barra = el.izq.appendChild(SK.el('div', 'ps-barra'));
    el.chips = el.izq.appendChild(SK.el('div', 'chips'));
    el.chips.setAttribute('role', 'group'); el.chips.setAttribute('aria-label', SK.t('Qué se ve en Inicio'));
    el.vistas = el.izq.appendChild(SK.el('div', 'ps-vistas'));
    el.vistas.setAttribute('role', 'group'); el.vistas.setAttribute('aria-label', SK.t('Organizar Inicio'));
    el.pie = el.izq.appendChild(SK.el('div', 'ps-pie'));
    p = el.pie.appendChild(SK.el('p')); p.setAttribute('role', 'status');
    el.nombre = p.appendChild(SK.el('b')); el.texto = p.appendChild(SK.el('span'));
    el.deshacer = el.pie.appendChild(boton('boton', SK.t('Deshacer'), deshacer, 'deshacer'));
    p = raiz.appendChild(SK.el('div', 'ps-panel'));
    el.panel = p.appendChild(SK.el('div', 'ps-panel-dentro'));
    if (window.ResizeObserver) new ResizeObserver(acomodar).observe(raiz);
    window.addEventListener('resize', acomodar);
    window.addEventListener('hashchange', function () { setTimeout(pintar, 0); });
    SK.on('accesos', pintar);
    document.addEventListener('keydown', function (e) {
      var a = document.activeElement;
      if (!raiz.clientWidth || O.arrastre || document.querySelector('dialog[open]') || (a && /^(INPUT|TEXTAREA)$/.test(a.tagName))) return;
      if (e.key === 'Delete' && O.sel === 'fotos' && (SK.album.abierto(API.interfaz().fotos) || (a && a.closest('.ab-fotos')))) return;   // ahí borra fotos, no el widget
      if (e.key === 'Delete' && O.sel && G.donde(actual(O.dev), O.sel)) quitar(O.sel);
      else if (e.key === 'Escape' && (O.sel || O.cel)) soltar();
      else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) deshacer(); else return;
      e.preventDefault();
    });
  } };
})();
