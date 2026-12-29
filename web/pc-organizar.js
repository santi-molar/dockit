// Inicio desde la PC (/pc, Personalización › Inicio): qué hay en la tablet y en el celular, y dónde. A la izquierda, la interfaz del
// dispositivo en un marco (pc-muestra.html) y encima una capa para elegir y arrastrar; a la derecha, todos los widgets y accesos o,
// con uno elegido, sus opciones (pc-personalizacion.js). Las cuentas las hace pc-cuadricula.js.
(function () {
  'use strict';
  var SK = window.SK, Q = SK.cuadricula, G = SK.organizar, PASOS = 20;
  var W = {
    reloj: [SK.t('Reloj'), SK.t('La hora y la fecha.')], clima: [SK.t('Clima'), SK.t('El tiempo de ahora y las próximas horas.')],
    pc: ['PC', SK.t('Temperatura y uso de la CPU y la GPU. Tocarlo muestra los detalles y la RAM; mantenerlo presionado, apaga la PC.')], spotify: ['Spotify', SK.t('Lo que sigue en la cola y tus playlists.')],
    claude: ['Claude · Chats', SK.t('Avisa si Claude Code trabaja, terminó o te espera.')], uso: [SK.t('Claude · Uso'), SK.t('Los tokens que escribió Claude Code: hoy, la semana y por proyecto.')], notas: [SK.t('Notas'), SK.t('Tus notas y listas. Se escriben en la sección Notas.')],
    pomodoro: ['Pomodoro', SK.t('Rondas de enfoque y descanso.')], mate: ['Mate', SK.t('Tocalo en Inicio para cebarle uno.')]
  };
  // dev: el que se organiza. sel: el elegido (id), esté puesto o no. cel: el lugar libre elegido, { p, f, c }. antes: los pasos para
  // deshacer, cada dispositivo por su lado. dis: se está viendo Discord, abierto. pag: la página del celular a la vista en una ventana angosta. API: lo que da pc-personalizacion.js.
  var O = { dev: 'tablet', sel: null, cel: null, msg: '', dis: false, pag: 0, antes: { tablet: [], celular: [] }, vistas: {}, arrastre: null };
  var el = {}, API;

  function movil() { return O.dev === 'celular'; }
  function apps() { return SK.pc.accesos() || []; }
  function acceso(id) { return apps().filter(function (a) { return 'a:' + a.id === id; })[0] || null; }
  function nombre(id) { return Q.esAcceso(id) ? (acceso(id) || { name: '' }).name : W[id][0]; }
  function boton(clase, texto, fn, k) { var b = SK.texto('button', clase, texto); b.type = 'button'; if (fn) b.addEventListener('click', fn); if (k) b.setAttribute('data-clave', k); return b; }

  // ---------- Lo que hay ----------
  // La distribución de un dispositivo, sin los accesos que ya no están: el dispositivo no los dibuja.
  function actual(dev) {
    var i = API.interfaz(), l = apps(), c = dev === 'celular' ? Q.deCelular(i, l) : null, d = c ? { movil: true, grande: c.grande, p: c.p } : { movil: false, grande: false, p: [Q.de(i, l)] };
    d.p = d.p.map(function (x) { return x.filter(function (y) { return !Q.esAcceso(y.id) || acceso(y.id); }); });
    return d;
  }
  function opciones() { return SK.lugares.opciones(API.interfaz()); }
  // Lo que se guarda de una distribución.
  function guardado(d) {
    var c = API.interfaz().inicio.celular || { normal: null, grandes: null };
    return !d.movil ? d.p[0] : { grande: d.grande, normal: d.grande ? c.normal : d.p, grandes: d.grande ? d.p : c.grandes };
  }
  // Lo del celular con sus dos modos escritos, también el que no se está usando. c: { grande, normal, grandes }.
  function completo(c) {
    var i = JSON.parse(JSON.stringify(API.interfaz())), r = { grande: c.grande };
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
    if (API.interfaz().reloj !== 'ninguno') return cambio;
    if (!('tablet' in x)) x.tablet = guardado(actual('tablet'));
    x.celular = completo(x.celular || guardado(actual('celular')));
    cambio.reloj = API.interfaz().relojSus;
    return cambio;
  }
  // Escribe lo que todavía sale de la lista de accesos: si no, al cambiar un favorito se correrían de lugar.
  function fijar() {
    var n = API.interfaz().inicio, c = n.celular;
    if (n.tablet && c && c.normal && c.grandes) return;
    API.cambiar(completar({ inicio: { tablet: guardado(actual('tablet')), celular: completo(guardado(actual('celular'))) } }));
  }
  function poner(d, msg) {
    var x = {}, k = O.dev;
    O.antes[k] = O.antes[k].concat([guardado(actual(k))]).slice(-PASOS);
    x[k] = guardado(d);
    if (O.sel && G.donde(d, O.sel)) ver(G.donde(d, O.sel).p);
    O.cel = null; O.msg = msg || '';
    API.cambiar(completar({ inicio: x }));
  }
  function deshacer() {
    var x = {}, l = O.antes[O.dev];
    if (!l.length) return;
    x[O.dev] = l.pop();
    O.sel = O.cel = null; O.msg = '';
    API.cambiar(completar({ inicio: x }));
  }
  function original() {
    var d = actual(O.dev);
    d.p = d.movil ? Q.originalCelular(d.grande, apps()) : [Q.original(apps())];
    O.sel = null;
    poner(d);
  }
  function esOriginal(d) {
    var o = d.movil ? Q.originalCelular(d.grande, apps()) : [Q.original(apps())];
    return JSON.stringify(d.p.map(ordenada)) === JSON.stringify(o.map(ordenada));
  }
  function quitar(id) {
    O.sel = null;
    poner(G.quitar(actual(O.dev), id), Q.esAcceso(id) ? SK.t('{0} salió de Inicio y sigue en Accesos.', nombre(id)) : SK.t('{0} salió de Inicio.', nombre(id)));
  }
  function avisar(t) { O.msg = t; pintar(); }
  function noEntra(d, id, p) { return d.movil && d.grande && !p && !Q.esAcceso(id) ? SK.t('En los accesos grandes van solo accesos: los widgets, en la página 2.') : SK.t('{0} no entra en ese lugar.', nombre(id)); }

  // ---------- Elegir ----------
  function ver(p) { if (movil()) O.pag = p; }   // lo elegido queda a la vista también en la angosta
  function elegir(id) {
    var x = G.donde(actual(O.dev), id);
    O.sel = O.sel === id ? null : id; O.cel = null; O.msg = ''; O.dis = false;
    if (O.sel && x) ver(x.p);
    pintar();
  }
  function tocarLugar(p, f, c) {
    var d = actual(O.dev), x = O.sel && G.lugar(d, O.sel, p, f, c), igual = O.cel && O.cel.p === p && O.cel.f === f && O.cel.c === c;
    if (x) return poner(G.poner(d, p, x));
    if (O.sel) return avisar(noEntra(d, O.sel, p));
    O.cel = igual ? null : { p: p, f: f, c: c };
    ver(p);
    avisar('');
  }
  // Uno del panel: si ya está, se elige en la vista; si no, va al lugar elegido o espera a que se elija uno.
  function tocarPanel(id) {
    var d = actual(O.dev), x, e = O.cel;
    if (G.donde(d, id) || !e) return elegir(id);
    x = G.lugar(d, id, e.p, e.f, e.c);
    if (!x) return avisar(noEntra(d, id, e.p));
    O.sel = id;
    poner(G.poner(d, e.p, x));
  }
  function agrandar(id, z) {
    var d = actual(O.dev), r = G.agrandar(d, id, z), t = Q.tamanos(id, G.hoja(d, G.donde(d, id).p))[z];
    if (r) poner(r); else avisar(SK.t('No hay lugar al lado para {0}: corré o quitá algo primero.', t.join(' × ')));
  }

  // ---------- Las vistas ----------
  // Una por página, a escala. Los marcos no se vuelven a crear: moverlos en la página los recargaría.
  function crearVista(k, p) {
    var v = { k: k, p: p, w: k === 'tablet' ? 1280 : 800, h: k === 'tablet' ? 800 : 360 };
    v.caja = SK.el('div', 'ps-vista ' + (k === 'tablet' ? '' : 'cel'));
    v.dentro = v.caja.appendChild(SK.el('div', 'ps-escala'));
    v.dentro.style.width = v.w + 'px'; v.dentro.style.height = v.h + 'px';
    v.marco = SK.el('iframe', 'ps-marco');
    v.marco.setAttribute('tabindex', '-1'); v.marco.setAttribute('aria-hidden', 'true');
    v.marco._vista = v;
    v.marco.src = 'pc-muestra.html?formato=' + k;
    v.marco.addEventListener('load', function () { v.lista = true; mostrar(v); });
    v.dentro.appendChild(v.marco);
    v.capa = v.dentro.appendChild(SK.el('div', 'ps-capa'));
    return v;
  }
  // La configuración que ve cada marco: la de verdad, con lo que hay puesto en su página.
  function deVista(v) {
    var i = JSON.parse(JSON.stringify(API.interfaz())), d = actual(v.k), p = d.p[v.p], c = API.config();
    i.inicio = { tablet: d.movil ? null : p, celular: null };
    if (d.movil) { p = v.p ? [[], p] : [p, []]; i.inicio.celular = { grande: d.grande, normal: d.grande ? null : p, grandes: d.grande ? p : null }; }
    return { interfaz: i, apps: apps(), discord: O.dis && i.discordAbre && !v.p, cumple: O.sel === 'mate' && API.cumple(), plan: !!(c && c.claude && c.claude.plan && c.claude.detalle) };
  }
  SK.muestra = function (marco) { var x = deVista(marco._vista); marco._vista.firma = JSON.stringify(x); return x; };   // lo pide pc-muestra.js al cargar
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
      a = Math.min(w - (w < 1040 ? 20 : 28) - SK.limitar(w * .36, 300, 374), Math.max(440, (h - 330) * 1.6));
      b = Math.min(a, Math.max(400, (h - 400) / .9));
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
  function medidas(d, p) { var h = G.hoja(d, p); return d.movil ? Q.medidasCelular(opciones(), 800, h) : Q.medidas(opciones()); }
  function caja(d, p, f, c, t) { var m = medidas(d, p), b = Q.en(m, f, c, t); b.x += m.x; b.y += m.y; return b; }
  function ubicar(n, b) { n.style.left = b.x + 'px'; n.style.top = b.y + 'px'; n.style.width = b.w + 'px'; n.style.height = b.h + 'px'; return n; }
  function capa(v, d) {
    var h = G.hoja(d, v.p), ocupado = {}, f, c, favs = !d.movil;
    v.capa.textContent = '';
    if (O.dis) return;   // se está mirando cómo queda con Discord abierto
    d.p[v.p].forEach(function (x) {
      var t = Q.tamanos(x.id, h)[x.z], b = boton('ps-w', '', function () { if (!O.solto) elegir(x.id); }, 'w-' + x.id), n = nombre(x.id), a = acceso(x.id), i, j;
      for (i = 0; i < t[0]; i++) for (j = 0; j < t[1]; j++) ocupado[(x.f + i) + '-' + (x.c + j)] = 1;
      b.title = n;
      b.setAttribute('aria-label', n + ', ' + t.join(' × '));
      b.setAttribute('aria-pressed', O.sel === x.id ? 'true' : 'false');
      if (favs && a && a.favorito) b.appendChild(SK.el('i', 'ps-estrella', SK.icono('estrella', 14)));
      b.addEventListener('pointerdown', function (e) { agarrar(e, x.id, v); });
      v.capa.appendChild(ubicar(b, caja(d, v.p, x.f, x.c, t)));
    });
    for (f = 0; f < h.filas; f++) for (c = 0; c < h.cols; c++) if (!ocupado[f + '-' + c]) libre(v, d, f, c);
    quitarDe(v, d);
  }
  function libre(v, d, f, c) {
    var e = O.cel, si = e && e.p === v.p && e.f === f && e.c === c, b = boton('ps-libre' + (si ? ' elegido' : O.sel && G.lugar(d, O.sel, v.p, f, c) ? ' entra' : ''), '', function () { tocarLugar(v.p, f, c); }, 'l-' + v.p + f + c);
    b.innerHTML = SK.icono('agregar', d.movil ? 20 : 24);
    b.setAttribute('aria-label', SK.t('Lugar libre, fila {0}, columna {1}', f + 1, c + 1));
    v.capa.appendChild(ubicar(b, caja(d, v.p, f, c, [1, 1])));
  }
  // La X en la esquina del elegido.
  function quitarDe(v, d) {
    var x = O.sel && G.donde(d, O.sel), b, k;
    if (!x || x.p !== v.p) return;
    k = caja(d, v.p, x.x.f, x.x.c, Q.tamanos(O.sel, G.hoja(d, v.p))[x.x.z]);
    b = v.capa.appendChild(boton('ps-x', '', function () { quitar(O.sel); }, 'quitar-x'));
    b.innerHTML = SK.icono('cerrar', 20, 2.6);
    b.setAttribute('aria-label', SK.t('Quitar {0} de Inicio', nombre(O.sel)));
    b.style.left = Math.min(k.x + k.w - 30, v.w - 46) + 'px'; b.style.top = Math.max(k.y - 14, 2) + 'px';
  }

  // ---------- Arrastrar ----------
  // De la vista o del panel. A los 6 px deja de ser un clic: lo sigue un cuadro con su nombre, y en la vista se marca dónde va a quedar.
  // El destino se calcula al moverse; al soltar, se usa el último.
  function agarrar(e, id, v) {
    var x0 = e.clientX, y0 = e.clientY, d = actual(O.dev), de = G.donde(d, id), A = null, df = 0, dc = 0, m, r;
    if (e.button || O.arrastre) return;
    if (v && de) {   // qué casillero suyo se agarró
      r = v.capa.getBoundingClientRect(); m = medidas(d, v.p);
      df = (y0 - r.top) / v.z - m.y - de.x.f * (m.ch + Q.G); dc = (x0 - r.left) / v.z - m.x - de.x.c * (m.cw + Q.G);
    }
    function empezar() {
      A = O.arrastre = { el: document.body.appendChild(SK.texto('div', 'ps-fantasma', nombre(id))), va: null, marca: SK.el('div', 'ps-destino'), v: null };
      O.sel = id; O.cel = null; O.msg = '';
      pintar();
      document.body.classList.add('ps-arrastrando');
    }
    function sobreCual(x, y) {
      return O.vistas[O.dev].l.filter(function (w) { if (w.caja.classList.contains('fuera')) return false; var b = w.caja.getBoundingClientRect(); return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom; })[0] || null;
    }
    function mover(ev) {
      var w, b, h, q, f, c, x, n;
      if (!A) { if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 6) return; empezar(); }
      A.el.style.transform = 'translate(' + (ev.clientX + 14) + 'px,' + (ev.clientY + 14) + 'px)';
      w = sobreCual(ev.clientX, ev.clientY); A.va = null;
      if (w) {
        b = w.capa.getBoundingClientRect(); q = medidas(d, w.p); h = G.hoja(d, w.p);
        x = (ev.clientX - b.left) / w.z - q.x; n = (ev.clientY - b.top) / w.z - q.y;
        if (de) { f = Math.round((n - df) / (q.ch + Q.G)); c = Math.round((x - dc) / (q.cw + Q.G)); A.va = G.soltar(d, id, w.p, f, c); }
        else {
          f = SK.limitar(Math.floor(n / (q.ch + Q.G)), 0, h.filas - 1); c = SK.limitar(Math.floor(x / (q.cw + Q.G)), 0, h.cols - 1);
          x = G.lugar(d, id, w.p, f, c);
          if (x) A.va = G.poner(d, w.p, x);
        }
      }
      A.v = w;
      x = A.va && G.donde(A.va, id);
      if (!x) { if (A.marca.parentNode) A.marca.parentNode.removeChild(A.marca); return; }
      if (A.marca.parentNode !== w.capa) w.capa.appendChild(A.marca);
      ubicar(A.marca, caja(d, x.p, x.x.f, x.x.c, Q.tamanos(id, G.hoja(d, x.p))[x.x.z]));
    }
    function terminar(guardar) {
      var a = A;
      ['pointermove', 'pointerup', 'pointercancel', 'keydown'].forEach(function (n) { document.removeEventListener(n, oir, true); });
      if (!a) return;
      A = O.arrastre = null;
      document.body.classList.remove('ps-arrastrando');
      document.body.removeChild(a.el);
      O.solto = true; setTimeout(function () { O.solto = false; }, 0);   // el clic que llega después de soltar no cuenta
      if (guardar && a.va) { if (JSON.stringify(a.va.p.map(ordenada)) !== JSON.stringify(d.p.map(ordenada))) return poner(a.va); }
      else if (guardar && a.v) O.msg = noEntra(d, id, a.v.p);
      if (!de) O.sel = null;
      pintar();
    }
    function oir(ev) {
      if (ev.type !== 'keydown' && ev.pointerId !== e.pointerId) return;   // otro dedo
      if (ev.type === 'pointermove') mover(ev);
      else if (ev.type === 'pointerup') terminar(true);
      else if (ev.type === 'pointercancel' || ev.key === 'Escape') { if (ev.type === 'keydown') { ev.preventDefault(); ev.stopPropagation(); } terminar(false); }
    }
    ['pointermove', 'pointerup', 'pointercancel', 'keydown'].forEach(function (n) { document.addEventListener(n, oir, true); });
  }
  function ordenada(l) { return l.slice().sort(function (a, b) { return a.id < b.id ? -1 : 1; }); }

  // ---------- El panel ----------
  function panel(d) {
    var p = el.panel, puesto = O.sel && G.donde(d, O.sel), arriba = p.scrollTop, cual = O.dev + (O.dis ? 'discord' : puesto ? O.sel : '');
    p.textContent = '';
    if (O.dis) deDiscord(p, d); else if (puesto) detalle(p, d, puesto); else todos(p, d);
    p.scrollTop = O.cual === cual ? arriba : 0;
    O.cual = cual;
  }
  function todos(p, d) {
    var c = p.appendChild(SK.el('div', 'ps-tit')), g;
    c.appendChild(SK.texto('h3', '', SK.t('Widgets')));
    c.appendChild(SK.texto('span', '', O.cel ? SK.t('Elegí qué va ahí') : O.sel ? SK.t('Tocá dónde va') : SK.t('Tocá o arrastrá')));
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
      if (!b.hasAttribute('aria-label')) b.setAttribute('aria-label', a.name);
      b.insertBefore(cuadro(a), b.firstChild);
    });
    if (!apps().length) g.appendChild(SK.texto('p', 'nota', SK.t('Todavía no hay accesos: agregalos en Accesos.')));
    if (API.config().discord) {
      p.appendChild(SK.texto('h3', '', SK.t('Se abre al usarlo')));
      g = p.appendChild(boton('ps-uso', '', function () { O.dis = true; O.sel = O.cel = null; ver(0); avisar(''); }, 'discord'));
      g.appendChild(SK.el('span', 'ps-ico ps-dc', '<img src="assets/logos/discord.svg" alt="">'));
      c = g.appendChild(SK.el('span', '', '<b>Discord</b>'));
      c.appendChild(SK.texto('small', '', resumenDiscord(d)));
      g.insertAdjacentHTML('beforeend', SK.icono('flecha-derecha', 18));
    }
    if (angosta() && !esOriginal(d)) p.appendChild(boton('boton ps-ir', SK.t('Volver al original'), original, 'original'));
  }
  function delPanel(clase, id, d) {
    var b = boton(clase, '', function () { if (!O.solto) tocarPanel(id); }, 'p-' + id), si = !!G.donde(d, id);
    b.setAttribute('aria-pressed', O.sel === id ? 'true' : 'false');
    if (si) { b.classList.add('puesto'); b.appendChild(SK.el('i', 'ps-ok', SK.icono('tilde', 14, 2.6))); b.setAttribute('aria-label', SK.t('{0}, ya está en Inicio', nombre(id))); }
    else b.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'touch') agarrar(e, id, null); });   // con el dedo, el panel se desplaza
    return b;
  }
  // Un acceso como se ve en el dispositivo: el ícono sobre su color.
  function cuadro(a) {
    var n = SK.el('span', 'ps-ico' + (a.propio ? ' propio' : '')), i;
    function inicial() { return SK.texto('b', '', (a.name || '?').charAt(0).toUpperCase()); }
    if (!a.propio && a.color) n.style.background = a.color;
    if (a.icon) { i = n.appendChild(SK.el('img')); i.alt = ''; i.draggable = false; i.src = a.icon; i.addEventListener('error', function () { n.replaceChild(inicial(), i); }); }
    else if (a.glifo) n.innerHTML = SK.icono(a.glifo, 26);
    else n.appendChild(inicial());
    return n;
  }
  function volver(p) {
    var b = p.appendChild(boton('ps-volver', '', function () { O.sel = null; O.dis = false; avisar(''); }, 'todos'));
    b.innerHTML = SK.icono('flecha-izquierda', 18);
    b.appendChild(SK.texto('span', '', SK.t('Todos los widgets')));
  }
  // ---------- Discord al usarlo ----------
  // En la primera página del celular; en la otra va igual.
  function abre(d) { return Q.abre(API.interfaz(), d.movil, d.grande, 0); }
  function nombreLugar(o, f, lado) {
    var n = o.q.filas, filas = o.t === 2 || n === 2 ? [SK.t('Arriba de todo'), SK.t('Abajo de todo'), SK.t('Abajo de todo')] : n === 3 ? [SK.t('Arriba de todo'), SK.t('Al medio'), SK.t('Abajo de todo')] :
      [SK.t('Primera fila'), SK.t('Segunda fila'), SK.t('Tercera fila'), SK.t('Cuarta fila')];
    return lado ? SK.t('{0}, a la derecha', filas[f]) : SK.t('{0}, a la izquierda', filas[f]);
  }
  function resumenDiscord(d) {
    var o = abre(d);
    return !API.interfaz().discordAbre ? SK.t('Apagado') : !o ? SK.t('Pantalla entera') : (o.t === 2 ? '2 × 4 · ' : '1 × 4 · ') + (o.l ? nombreLugar(o, o.l[0], o.l[1] ? 1 : 0) : SK.t('Automático'));
  }
  function deDiscord(p, d) {
    var o = abre(d), l = [], pan, f, c;
    volver(p);
    p.appendChild(SK.texto('h2', '', 'Discord'));
    p.appendChild(SK.texto('p', 'nota', SK.t('Se abre al tocar su acceso, con Discord abierto en la PC. Tapa lo que haya abajo y, al cerrarlo, todo vuelve.')));
    if (o) {
      pan = Q.panel(d.p[0], apps(), o);
      for (f = 0; f + o.t <= o.q.filas; f += o.t) for (c = 0; c < 2; c++) l.push({ f: f, c: c, nombre: nombreLugar(o, f, c), puesto: pan.f === f && pan.c === c * o.q.cols / 2 });
    }
    API.discord(p, { dev: O.dev, t: o ? o.t : 2, automatico: !!o && !o.l, lugares: l, filas: o ? o.q.filas / o.t : 0, aviso: queTapa(d, o, pan) });
  }
  // Lo que va a pasar al abrirlo: los favoritos que tapa, qué se achica y qué se esconde, o que no está su acceso.
  function queTapa(d, o, pan) {
    var r = [], fav = [], fuera = [], hay = d.p.some(function (l) { return l.some(function (y) { var a = acceso(y.id); return a && SK.lugares.esDiscord(a); }); });
    if (!hay) return { mal: true, texto: SK.t('Falta su acceso en Inicio: agregalo para poder abrirlo.') };
    if (!o) return { texto: SK.t('Tapa todo mientras está abierto, con los sonidos.') };
    d.p[0].forEach(function (y) {
      var a = acceso(y.id);
      if (!Q.toca(y, pan, o.q)) return;
      if (a) { if (!d.movil && a.favorito && !SK.lugares.esDiscord(a) && !(pan.presta && pan.presta.a === y.id)) fav.push(nombre(y.id)); }
      else if (Q.achicado(y, pan, o.q) >= 0) r.push(SK.t('{0} pasa a 1 × 4 y sigue a la vista.', nombre(y.id)));
      else fuera.push(nombre(y.id));
    });
    if (fuera.length) r.push(SK.t('Esconde {0} mientras está abierto.', fuera.join(', ')));
    r.unshift(fav.length ? (o.l ? SK.t('Ahí tapa favoritos: {0}.', fav.join(', ')) : SK.t('Con tus favoritos donde están no queda lugar libre: al abrirse tapa {0}.', fav.join(', '))) :
      !o.l ? SK.t('Se elige solo el lugar donde menos molesta.') : d.movil ? '' : SK.t('No tapa favoritos.'));
    if (d.movil) r.push(SK.t('Se abre sobre la página que estés mirando.'));
    return { mal: !!fav.length, texto: r.filter(Boolean).join(' ') };
  }
  function detalle(p, d, x) {
    var id = O.sel, a = acceso(id), h = G.hoja(d, x.p), t = G.tamanos(d, x.p, id), g;
    volver(p);
    p.appendChild(SK.texto('h2', '', nombre(id)));
    p.appendChild(SK.texto('p', 'nota', a ? SK.t('Acceso directo.') : W[id][1]));
    if (t.length > 1) {
      p.appendChild(SK.texto('h3', '', SK.t('Tamaño')));
      g = p.appendChild(SK.el('div', 'ps-tamanos'));
      t.forEach(function (z) {
        var m = Q.tamanos(id, h)[z], c = g.appendChild(boton('', '', function () { if (z !== x.x.z) agrandar(id, z); }, 't-' + z)), i = c.appendChild(SK.el('i'));
        i.style.width = m[1] * 13 + 'px'; i.style.height = m[0] * 13 + 'px';
        c.appendChild(SK.texto('span', '', m.join(' × ')));
        c.setAttribute('aria-pressed', z === x.x.z ? 'true' : 'false');
      });
    }
    API.opciones(p, id, a, d);
    p.appendChild(boton('boton peligro ps-quitar', SK.t('Quitar de Inicio'), function () { quitar(id); }, 'quitar'));
  }

  // ---------- Dibujo ----------
  function chip(caja, k, texto, si, fn) { var b = caja.appendChild(boton('chip', texto, fn, k)); b.setAttribute('aria-pressed', si ? 'true' : 'false'); return b; }
  function barra(d) {
    var o = opciones(), g, x;
    el.barra.textContent = el.chips.textContent = '';
    g = el.barra.appendChild(SK.el('div', 'segmentos'));
    g.setAttribute('role', 'group'); g.setAttribute('aria-label', SK.t('Qué dispositivo se organiza'));
    [['tablet', SK.t('Tablet')], ['celular', SK.t('Celular')]].forEach(function (y) {
      g.appendChild(boton('', y[1], function () { if (O.dev === y[0]) return; O.dev = y[0]; O.sel = O.cel = null; avisar(''); }, 'dev-' + y[0])).setAttribute('aria-pressed', O.dev === y[0] ? 'true' : 'false');
    });
    if (d.movil && angosta()) {
      g = el.barra.appendChild(SK.el('div', 'segmentos'));
      g.setAttribute('role', 'group'); g.setAttribute('aria-label', SK.t('Página del celular'));
      [SK.t('Pág. 1'), SK.t('Pág. 2')].forEach(function (t, p) {
        g.appendChild(boton('', t, function () { O.pag = p; O.cel = null; avisar(''); }, 'pag-' + p)).setAttribute('aria-pressed', O.pag === p ? 'true' : 'false');
      });
    }
    g = el.chips;
    [['lateral', SK.t('Barra lateral')], ['musica', SK.t('Controles de música')]].forEach(function (y) {
      chip(g, 'barra-' + y[0], y[1], !o[y[0]], function () { x = { lateral: o.lateral, musica: o.musica }; x[y[0]] = !x[y[0]]; API.cambiar({ ocultar: x }); }).title = SK.t('En la tablet y en el celular. Oculta, aparece un rato al tocar la rayita del borde.');
    });
    if (d.movil) chip(g, 'grandes', SK.t('Accesos grandes'), d.grande, function () {
      var c = API.interfaz().inicio.celular || { normal: null, grandes: null };
      O.antes.celular = []; O.sel = O.cel = null; O.msg = '';   // cada modo tiene su orden: los pasos de uno no valen en el otro
      API.cambiar(completar({ inicio: { celular: { grande: !d.grande, normal: c.normal, grandes: c.grandes } } }));
    });
  }
  function pie(d) {
    var x = O.sel && G.donde(d, O.sel), t = O.msg ? '' : O.sel ? nombre(O.sel) : O.cel ? SK.t('Lugar libre') : '';
    if (O.dis) t = API.interfaz().discordAbre ? SK.t('Discord abierto.') : 'Discord.';
    el.nombre.textContent = t;
    el.texto.textContent = (t ? ' ' : '') + (O.msg || (O.dis ? (API.interfaz().discordAbre ? SK.t('Así se ve al tocar su acceso.') : SK.t('Al tocar su acceso, se abre solo en la PC.')) : x ? (d.movil ? angosta() ? SK.t('Tocá un lugar libre. Para la otra página, cambiá arriba.') : SK.t('Tocá un lugar libre para moverlo, también en la otra página.') : SK.t('Arrastralo o tocá un lugar libre para moverlo.')) :
      O.sel ? SK.t('Tocá el lugar donde va.') : O.cel ? SK.t('Elegí en el panel qué va ahí.') : SK.t('Tocá un widget para cambiarlo o un lugar libre para agregar.')));
    el.deshacer.hidden = !O.antes[O.dev].length;
    el.original.hidden = angosta() || esOriginal(d);   // en la angosta, al final del panel
  }
  // Una misma clave puede estar también en la vista del otro dispositivo o en una página escondida.
  function visible(k) {
    return Array.prototype.filter.call(el.inicio.querySelectorAll('[data-clave="' + k + '"]'), function (n) { return n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden'; })[0] || null;
  }
  function pintar() {
    var d, foco, t, k, n;
    if (!el.inicio || !el.inicio.clientWidth) return;   // sin verse no se puede medir: se pinta al volver
    if (!SK.pc.accesos()) { el.texto.textContent = SK.t('Cargando…'); el.deshacer.hidden = el.original.hidden = true; return; }
    O.una = angosta();
    d = actual(O.dev);
    if (O.sel && !W[O.sel] && !acceso(O.sel)) O.sel = null;
    if (O.dis && !API.config().discord) O.dis = false;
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
  function olvidar() { O.sel = O.cel = null; O.msg = SK.t('No se pudo guardar: quedó como estaba.'); O.antes = { tablet: [], celular: [] }; }

  // api: { interfaz(), config(), cambiar(parche), opciones(caja, id, acceso, d), discord(caja, como) }.
  SK.organizador = { pintar: pintar, avisar: avisar, olvidar: olvidar, fijar: fijar, crear: function (raiz, api) {
    var p, x;
    API = api;
    el.inicio = raiz;
    el.izq = raiz.appendChild(SK.el('div', 'ps-izq'));
    el.barra = el.izq.appendChild(SK.el('div', 'ps-barra'));
    el.chips = el.izq.appendChild(SK.el('div', 'chips'));
    el.chips.setAttribute('role', 'group'); el.chips.setAttribute('aria-label', SK.t('Qué se ve en Inicio'));
    el.vistas = el.izq.appendChild(SK.el('div', 'ps-vistas'));
    el.vistas.setAttribute('role', 'group'); el.vistas.setAttribute('aria-label', SK.t('Organizar Inicio'));
    x = el.izq.appendChild(SK.el('div', 'ps-pie'));
    p = x.appendChild(SK.el('p')); p.setAttribute('role', 'status');
    el.nombre = p.appendChild(SK.el('b')); el.texto = p.appendChild(SK.el('span'));
    el.deshacer = x.appendChild(boton('boton', SK.t('Deshacer'), deshacer, 'deshacer'));
    el.original = x.appendChild(boton('boton', SK.t('Volver al original'), original, 'original'));
    p = raiz.appendChild(SK.el('div', 'ps-panel'));
    el.panel = p.appendChild(SK.el('div', 'ps-panel-dentro'));
    if (window.ResizeObserver) new ResizeObserver(acomodar).observe(raiz);
    window.addEventListener('resize', acomodar);
    window.addEventListener('hashchange', function () { setTimeout(pintar, 0); });
    SK.on('accesos', pintar);
    document.addEventListener('keydown', function (e) {
      var a = document.activeElement;
      if (!raiz.clientWidth || O.arrastre || document.querySelector('dialog[open]') || (a && /^(INPUT|TEXTAREA)$/.test(a.tagName))) return;
      if (e.key === 'Delete' && O.sel && G.donde(actual(O.dev), O.sel)) quitar(O.sel);
      else if (e.key === 'Escape' && (O.sel || O.cel || O.dis)) { O.sel = O.cel = null; O.dis = false; avisar(''); }
      else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) deshacer(); else return;
      e.preventDefault();
    });
  } };
})();
