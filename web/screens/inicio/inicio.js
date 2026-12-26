// Inicio (frames 01 y 21): grilla de accesos, reloj grande, clima, CPU/GPU/RAM, Conectado + apagado y Modo juego.
// Accesos (/api/apps), clima cada 10 min, estado de la PC cada 3 s (10 s con Modo juego), plan de energía, y apagado o
// reinicio manteniendo presionado ~1 s.
// En la tablet son widgets que se organizan desde la PC (GUIA-ESTILO.md §13): nucleo/lugares.js dice dónde va cada uno
// y colocar() los ubica. En el celular son una o dos páginas de hasta 3 widgets en fila (celular.css): se pasa deslizando o
// tocando Inicio.
// Nada se consulta con la página oculta, en suspensión o fuera de Inicio.
(function () {
  'use strict';
  var SK = window.SK, E = SK.estado;
  var CARGA_MS = 1000;   // mantener presionado para apagar (GUIA-ESTILO.md §6)

  function leer(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function guardar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin espacio: no pasa nada */ } }

  SK.pantalla('inicio', { titulo: SK.t('Inicio'), clase: 'inicio', crear: crear, mostrar: mostrar, ocultar: ocultar });

  var I = { visible: false, pt: 0, ct: 0, at: 0, firma: null, abriendo: {}, pc: null, ocupado: false, seq: 0, minSeq: 0, gris: 0, dos: false };   // dos: la segunda página del celular
  var el = {};

  function crear(raiz) {
    el.raiz = raiz;
    raiz.addEventListener('contextmenu', function (e) { e.preventDefault(); });   // mantener presionado un ícono no abre el menú del navegador
    if (SK.movil) crearPaginas();
    el.dir = { dir1: crearDirectos('dir1'), dir2: crearDirectos('dir2') };
    if (!SK.movil) raiz.appendChild(SK.relojGrande());
    crearClima(caja('clima'));
    crearMetricas(caja('pc'));
    crearConectado(caja('pc'));
    crearJuego(caja('pc'));
    SK.pomodoro.crear(caja('pomodoro')); SK.wgSpotify.crear(caja('spotify')); SK.wgClaude.crear(caja('claude')); SK.wgNotas.crear(caja('notas'));
    colocar();
    pintarAccesos(leer('sk.accesos') || []);
    var c = leer('sk.clima');
    if (c && c.ok) pintarClima(c);
    SK.on('suspension', reanudar);
    SK.on('pantalla', elegirReloj);
    SK.on('sesion', pintarConectado);
    SK.on('preferencias', function (k) { if (k === 'widgets' || k === 'reloj') colocar(); });
    document.addEventListener('visibilitychange', reanudar);
  }
  function mostrar() {
    I.visible = true;
    if (Date.now() - I.at > 60000) cargarAccesos();
    reanudar();
  }
  function ocultar() { I.visible = false; reanudar(); }
  // Arranca o frena los relojes según lo que se ve.
  function reanudar() {
    var activo = I.visible && !document.hidden && !E.suspendido;
    clearTimeout(I.pt); clearTimeout(I.ct); I.pt = I.ct = 0;
    if (!activo) return;
    if (I.pc) I.pt = setTimeout(estadoPc, SK.ENTRADA); else estadoPc();   // con datos a la vista, después de la animación
    if (Date.now() - (I.climaAt || 0) > 600000) cargarClima(); else I.ct = setTimeout(cargarClima, 600000 - (Date.now() - I.climaAt));
  }

  // ---------- Accesos ----------
  // Widgets de accesos directos (GUIA-ESTILO.md §13): celdas pegadas, del color de cada acceso. Cuáles van se elige en la PC.
  function pintarAccesos(l) { I.lista = l; pintarDirectos(); }
  function icono(b, a) {
    var ico = b.appendChild(SK.el('span', 'acceso-ico' + (a.propio ? ' propio' : ''))), img;
    if (a.color === '#2a2a2e' && a.icon) I.gris = 1;   // color automático todavía sin calcular
    if (a.icon) {
      img = ico.appendChild(SK.el('img'));
      img.alt = '';
      img.addEventListener('error', inicial);
      if (I.gris) img.addEventListener('load', colorListo);
      img.src = a.icon;
    } else if (a.glifo) ico.innerHTML = SK.icono(a.glifo, 44);   // acción de Windows o atajo de teclado
    else ico.appendChild(SK.texto('i', 'acceso-inicial', (a.name || '?').charAt(0).toUpperCase()));
  }
  function crearDirectos(id) {
    var g = caja(id).appendChild(SK.el('div', 'directos'));
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', SK.t('Accesos directos'));
    return g;
  }
  function pintarDirectos() {
    var L = SK.lugares, elegidos = SK.interfaz().directos || {}, l = I.lista || [], c, id, v;
    if (!SK.movil) { for (id in el.dir) if ((v = V[id])) llenar(el.dir[id], v.medio ? ' cuatro' : v.fila ? ' en-fila' : '', v.p, L.cuantos(!v.medio, v.fila), L.directos(l, elegidos[id], id)); return; }
    c = L.celular();
    c.p.forEach(function (p) {
      p.forEach(function (id, i) {
        if (!L.esDirecto(id)) return;
        // Dos juntos forman un bloque, como en la tablet.
        var izq = i > 0 && L.esDirecto(p[i - 1]) ? 8 : 24, der = i < p.length - 1 && L.esDirecto(p[i + 1]) ? 8 : 24, n = L.columnas(p);
        C[id].classList.toggle('pegado', izq === 8);
        el.dir[id].style.gridTemplateColumns = 'repeat(' + n + ', minmax(0, 1fr))';
        llenar(el.dir[id], '', [izq, der, der, izq], n * L.FILAS, L.directosCelular(l, c, id));
      });
    });
  }
  // p: las puntas; n: cuántas celdas; l: los accesos.
  function llenar(g, clase, p, n, l) {
    var f, i, b;
    l = l.slice(0, n);
    g.className = 'directos' + clase;
    g.style.borderRadius = p.join('px ') + 'px';
    f = JSON.stringify([n, l]);
    if (g._firma === f) return;
    g._firma = f;
    g.textContent = '';
    for (i = 0; i < n; i++) {
      if (!l[i]) { g.appendChild(SK.el('span', 'directo')); continue; }
      b = g.appendChild(SK.el('button', 'btn directo'));
      b.setAttribute('aria-label', SK.t('Abrir {0}', l[i].name));
      b._nombre = l[i].name;
      if (!l[i].propio && l[i].color) b.style.background = l[i].color;
      icono(b, l[i]);
      b.addEventListener('click', abrir.bind(null, l[i]));
    }
  }
  function inicial() {
    var ico = this.parentNode, b = ico && ico.parentNode;
    if (!b) return;
    ico.classList.remove('propio');
    ico.textContent = '';
    ico.appendChild(SK.texto('i', 'acceso-inicial', (b._nombre || '?').charAt(0).toUpperCase()));
  }
  // El color dominante se calcula junto con el ícono: cuando llega un ícono de un acceso gris, se relee la lista una vez.
  function colorListo() {
    if (!I.gris) return;
    I.gris = 0;
    setTimeout(cargarAccesos, 2000);
  }
  function cargarAccesos() {
    SK.lx('GET', '/api/apps', null, function (s, d) {
      if (s !== 200 || !d || !d.apps || typeof d.apps.length !== 'number') return;   // quedan los que ya están
      I.at = Date.now(); I.version = d.v;
      var f = JSON.stringify(d.apps);
      if (f === I.firma) return;
      I.firma = f;
      guardar('sk.accesos', d.apps);
      I.gris = 0;
      pintarAccesos(d.apps);
    });
  }
  // Abre la app en la PC; si ya está abierta no se abre otra vez. El de Spotify con Spotify abierto lleva a la
  // pantalla de Spotify (GUIA-ESTILO.md §6), y el de Discord con Discord abierto muestra su widget.
  function esSpotify(a) { return a.id === 'spotify' || /spotify/i.test(a.name); }
  function abrir(a) {
    // Suspender corta la conexión con la tablet: se confirma, como el apagado.
    if (a.accion === 'suspender') return SK.dialogo({ titulo: SK.t('¿Suspender la PC?'), ancho: 520, cuerpo: SK.t('{0} pierde la conexión hasta que la PC se reactive.', SK.equipo.charAt(0).toUpperCase() + SK.equipo.slice(1)),
      acciones: [{ tipo: 'peligro', texto: SK.t('Suspender'), accion: function () { lanzar(a); } }] });
    lanzar(a);
  }
  function lanzar(a) {
    if (I.abriendo[a.id]) return;
    I.abriendo[a.id] = 1;
    SK.lx('POST', '/api/apps/launch', { app: a.id }, function (s, d) {
      I.abriendo[a.id] = 0;
      if (s === 200 && d && d.ok) {
        if (d.already && esSpotify(a) && E.spotify === true) return SK.ir('spotify');
        if (d.already && SK.lugares.esDiscord(a) && SK.pref.widget('discord') && !SK.lugares.fijo('discord') && SK.discord.abrir()) return;
        if (a.type === 'teclas') return SK.toast(SK.t('Se apretó {0} en la PC', SK.atajo(a.teclas)));
        if (a.type === 'accion') return SK.toast(SK.t('{0} · listo en la PC', a.name));
        return SK.toast(SK.t(d.already ? '{0} ya está abierto en la PC' : 'Abriendo {0} en la PC', a.name));
      }
      SK.toast(s === 404 && d && d.reason ? d.reason : s === 503 ? SK.t('Abrir aplicaciones solo funciona en Windows') :
        s === 0 ? SK.msg(0) : d && d.reason ? d.reason : SK.t('No se pudo abrir {0}', a.name));
    });
  }

  // ---------- Widgets (GUIA-ESTILO.md §13) ----------
  // Discord y LoL los arma y los actualiza su módulo: SK.widgets.poner(nombre, el, zona) / quitar(nombre).
  // En la tablet van fijos en su lugar o, si se ven solo al usarlos, lo toman prestado: lo que había vuelve al cerrarlos.
  // En el celular, Discord ('columna') tapa todo el contenido.
  var W = [], C = {}, V = {};   // W: los puestos; C: cajas de los widgets de Inicio; V: la última vista de lugares.js
  function caja(id) {
    var c;
    if (SK.movil && (id === 'clima' || id === 'pc')) id = 'resumen';   // en el celular van juntos
    if (C[id]) return C[id];
    c = C[id] = (SK.movil ? el.pags[0] : el.raiz).appendChild(SK.el('div', 'wg wg-' + id));
    return c;
  }
  function ubicar(n, c) {
    n.style.left = c.x + 'px'; n.style.top = c.y + 'px';
    n.style.width = c.w + 'px'; n.style.height = c.h + 'px';
  }
  // De fábrica, los de arriba miden 300 (bajo) y los de abajo 342; sin los controles de música, 340 y 406 (alto).
  function altura(n, c) { n.classList.toggle('bajo', c.h < 340); n.classList.toggle('alto', c.h > 400); }
  function colocar() {
    var L = SK.lugares, e, abiertos, id, c, abierto, o;
    if (!el.raiz) return;
    if (SK.movil) return colocarPaginas();
    e = L.estado();
    abiertos = W.map(function (x) { return x.nombre; }).filter(function (n) { return e.inv[n]; });
    o = SK.pref.ocultas();
    el.raiz.classList.toggle('ancha', o.lateral);
    el.raiz.classList.toggle('alta', o.musica);
    V = L.vista(e, abiertos, o);
    for (id in C) {
      c = V[id];
      C[id].classList.toggle('oculto', !L.donde(e, id));
      C[id].classList.toggle('tapado', c === null);
      if (!c) continue;
      ubicar(C[id], c);
      C[id].classList.toggle('medio', c.medio);
      altura(C[id], c);
      C[id].classList.toggle('izquierda', c.lugar < 2);
    }
    pintarDirectos();
    W.forEach(function (x) {
      abierto = e.inv[x.nombre];
      c = abierto ? L.caja(abierto[0], abierto[1], o) : V[x.nombre];
      x.el.classList.toggle('fijo', !abierto);
      x.el.classList.toggle('tapado', !c);
      if (c) { ubicar(x.el, c); altura(x.el, c); }
    });
    elegirReloj();
    // Los pusieron, los sacaron, o algo los tapó o los destapó.
    SK.pomodoro.latir(); SK.wgSpotify.latir(); SK.wgClaude.latir(); SK.wgNotas.latir();
  }
  // ---------- Páginas, en el celular ----------
  function crearPaginas() {
    var x, y, t = 0;
    el.pags = [0, 1].map(function () { return el.raiz.appendChild(SK.el('div', 'pag')); });
    SK.on('formato', medirResumen);
    SK.on('barras', function () { if (I.visible) colocar(); });   // sin las barras, las páginas miden otra cosa
    el.puntos = el.raiz.appendChild(SK.el('div', 'puntos', '<i></i><i></i>'));
    el.puntos.setAttribute('aria-hidden', 'true');
    // La hora del toque, no la de ahora: un celular lento lo procesa tarde.
    el.raiz.addEventListener('touchstart', function (e) { t = e.touches.length === 1 ? e.timeStamp : 0; x = e.touches[0].clientX; y = e.touches[0].clientY; }, { passive: true });
    el.raiz.addEventListener('touchend', function (e) {
      var p = e.changedTouches[0], dx = p.clientX - x;
      if (!t || e.timeStamp - t > 800 || Math.abs(dx) < 50 || Math.abs(dx) < 1.5 * Math.abs(p.clientY - y)) return;
      if ((dx < 0) !== I.dos) SK.paginaInicio();
    }, { passive: true });
  }
  function colocarPaginas() {
    var L = SK.lugares, p = L.celular().p.filter(function (x) { return x.length; }), id, q, c, ve;   // una vacía no se ve
    if (p.length < 2) I.dos = false;
    ve = W.length ? -1 : I.dos ? 1 : 0;   // la página a la vista; con Discord abierto, ninguna
    el.pags.forEach(function (x, i) { x.classList.toggle('tapado', i !== ve); });
    el.raiz.classList.toggle('dos', I.dos);
    el.puntos.classList.toggle('oculto', p.length < 2);
    for (id in C) {
      c = C[id];
      q = p.length && p[0].indexOf(id) >= 0 ? 0 : p[1] && p[1].indexOf(id) >= 0 ? 1 : -1;
      c.classList.toggle('oculto', q < 0);
      c.classList.toggle('tapado', q !== ve);
      if (q < 0) continue;
      if (id !== 'resumen' && !L.esDirecto(id)) c.classList.add('medio', 'bajo');   // las versiones medias, en el tamaño más chico
      if (c.parentNode !== el.pags[q]) el.pags[q].appendChild(c);
      c.style.order = p[q].indexOf(id);
      c.style.flex = L.peso(p[q], id) ? L.peso(p[q], id) + ' 1 0px' : '0 0 280px';
    }
    medirResumen();
    pintarDirectos();
    SK.pomodoro.latir(); SK.wgSpotify.latir(); SK.wgClaude.latir(); SK.wgNotas.latir();
  }
  // Entre tres, el resumen deja lo principal, y en un celular angosto, todavía menos (celular.css).
  function medirResumen() {
    var L = SK.lugares, c = L.celular(), q = L.pagina(c, 'resumen');
    q = q >= 0 && c.p[q].length === 3;
    C.resumen.classList.toggle('entre-tres', q);
    C.resumen.classList.toggle('angosto', q && SK.raiz().offsetWidth + (SK.pref.ocultas().lateral ? 52 : 0) < 740);
  }
  // Pasa a la otra página. Con Discord abierto, que tapa todo, no hace nada.
  SK.paginaInicio = function () {
    if (!el.pags || W.length || el.puntos.classList.contains('oculto')) return;
    I.dos = !I.dos;
    colocarPaginas();
    SK.animar(el.raiz, 'entra', SK.MS.lento);
  };
  // Un solo estado para los dos relojes. El grande, en Inicio, con 3 accesos directos en fila y sin Discord
  // ni LoL abiertos (los fijos no cuentan); en todo lo demás, el de la barra lateral.
  // Con esa barra oculta no hay otro: el grande solo se va si algo se abre en su lugar.
  function elegirReloj() {
    var e = SK.lugares.estado(), solo = SK.pref.ocultas().lateral;
    SK.raiz().classList.toggle('con-reloj-grande', !SK.movil && SK.pantallaActual() === 'inicio' && SK.lugares.relojGrande(e) &&
      !W.some(function (x) { var p = e.inv[x.nombre]; return p && (!solo || p[0] === 1); }));
  }
  SK.widgets = {
    poner: function (nombre, w, zona) {
      var i;
      if (!el.raiz) return;
      for (i = 0; i < W.length; i++) if (W[i].nombre === nombre) return;   // ya está
      W.push({ nombre: nombre, el: w });
      w.classList.add('widget');
      if (SK.movil) w.classList.add('widget-' + zona);
      if (w.parentNode !== el.raiz) el.raiz.appendChild(w);
      colocar();
    },
    quitar: function (nombre) {
      var antes = W.length;
      W = W.filter(function (x) {
        if (x.nombre !== nombre) return true;
        if (x.el.parentNode) x.el.parentNode.removeChild(x.el);
        return false;
      });
      if (W.length !== antes) colocar();
    },
    visible: function () { return I.visible && !document.hidden && !E.suspendido; }
  };

  // Abre en la PC el primer acceso a Discord (lo usa su widget, fijo). false si no hay ninguno.
  SK.accesoDiscord = function (abrirlo) {
    var a = (I.lista || []).filter(SK.lugares.esDiscord)[0];
    if (a && abrirlo) lanzar(a);
    return !!a;
  };

  // ---------- Clima ----------
  // En la tablet, dos tarjetas (frames 21 y 22): "Ahora" y las próximas horas. En el celular, una sola y más chica.
  function crearClima(raiz) {
    var c;
    if (SK.movil) {
      c = el.clima = raiz.appendChild(SK.el('div', 'tarjeta clima sin-datos'));
      el.climaIco = c.appendChild(SK.el('div', 'clima-ico'));
      el.temp = c.appendChild(SK.el('div', 'clima-temp'));
      el.desc = c.appendChild(SK.el('div', 'clima-desc'));
      el.desc.textContent = SK.t('Cargando el clima…');
      return;
    }
    c = el.clima = raiz.appendChild(SK.el('div', 'tarjeta cl-ahora'));
    el.climaIco = c.appendChild(SK.el('div', 'cl-forma'));
    el.temp = c.appendChild(SK.texto('div', 'cl-temp', '--°'));
    el.desc = c.appendChild(SK.el('div', 'cl-texto'));
    c = raiz.appendChild(SK.el('div', 'tarjeta cl-horas'));
    el.frase = c.appendChild(SK.texto('div', 'cl-frase', SK.t('Cargando el clima…')));
    el.detalle = c.appendChild(SK.el('div', 'cl-detalle'));
    el.barras = c.appendChild(SK.el('div', 'cl-barras'));
  }
  // Devuelve si los datos alcanzan para mostrarse.
  function pintarClima(d) {
    var v = SK.movil ? { cond: d.cond, temp: Math.round(d.temp), desc: d.desc, max: Math.round(d.max), min: Math.round(d.min) } : SK.climaDatos.vista(d);
    var f = JSON.stringify(v);
    if (!v) { sinClima(); return false; }
    if (f === I.climaFirma) return true;   // el DOM se toca solo si cambió algo
    I.climaFirma = f;
    if (SK.movil) {
      el.clima.classList.remove('sin-datos');
      el.climaIco.innerHTML = SK.iconoClima(v.cond, 48);
      el.temp.textContent = v.temp + '°';
      el.desc.innerHTML = SK.esc(v.desc) + ' <span>' + SK.t('Máx {0}° · Mín {1}°', v.max, v.min) + '</span>';
      return true;
    }
    el.clima.className = 'tarjeta cl-ahora cl-' + v.familia;
    el.climaIco.innerHTML = SK.formaClima(v.familia, 116);
    el.temp.textContent = v.temp;
    el.desc.textContent = v.texto;
    el.frase.textContent = v.frase;
    el.frase.classList.remove('larga');
    el.detalle.textContent = v.detalle;
    el.barras.innerHTML = v.barras.map(function (b, i) {
      return '<div class="cl-hora cl-' + b.familia + (i ? '' : ' ahora') + '"><b>' + b.t + '°</b><div class="cl-barra" style="--h:' + b.alto + 'px">' +
        SK.formaClima(b.familia, 24) + '</div><span>' + b.hora + '</span></div>';
    }).join('');
    return true;
  }
  // Nunca hubo datos: con una lectura anterior a la vista, queda esa. Sin ubicación elegida (motivo) se borra todo.
  function sinClima(motivo) {
    if (I.climaFirma && !motivo) return;
    if (motivo) {
      I.climaFirma = null;
      el.climaIco.textContent = '';
      if (SK.movil) el.clima.classList.add('sin-datos');
      else {
        el.clima.className = 'tarjeta cl-ahora';
        el.temp.textContent = '--°';
        el.desc.textContent = SK.t('Falta la ubicación');   // en medio es lo único que se ve
        el.detalle.textContent = el.barras.textContent = '';
      }
    }
    if (SK.movil) el.desc.textContent = motivo || SK.t('Clima no disponible');
    else {
      el.frase.textContent = motivo || SK.t('Sin datos del clima');
      el.frase.classList.toggle('larga', !!motivo);
    }
  }
  function cargarClima() {
    clearTimeout(I.ct);
    SK.lx('GET', '/api/weather', null, function (s, d) {
      var ok = s === 200 && d && d.ok && pintarClima(d);   // sin lo necesario para mostrarlo, cuenta como falla y reintenta al minuto
      var sinUbicacion = s === 503 && d && d.error === 'weather_not_configured';
      if (ok) { I.climaAt = d.at = Date.now(); guardar('sk.clima', d); }
      else if (sinUbicacion) sinClima(SK.t('Elegí la ubicación del clima en la PC'));
      else sinClima();
      clearTimeout(I.ct);
      // Sin ubicación no se insiste: cuando se elija en la PC, el cambio de configuración (/api/pc/stats) lo vuelve a pedir.
      if (I.visible && !document.hidden && !E.suspendido) I.ct = setTimeout(cargarClima, ok || sinUbicacion ? 600000 : 60000);
    });
  }

  // ---------- CPU / GPU / RAM ----------
  // Anillos y, en el widget medio, una fila con barra por cada uno (inicio.css muestra unos u otras).
  function crearMetricas(raiz) {
    var filas = SK.movil ? null : SK.el('div', 'pc-filas');
    el.met = {};
    [['cpu', 'CPU'], ['gpu', 'GPU'], ['ram', 'RAM']].forEach(function (m) {
      var t = raiz.appendChild(SK.el('div', 'tarjeta metrica metrica-' + m[0])), a = SK.anillo({ valor: null });
      var n = SK.el('div', 'metrica-nombre');
      t.appendChild(a.el);
      t.appendChild(n);
      n.appendChild(document.createTextNode(m[1]));
      el.met[m[0]] = { anillo: a, temp: n.appendChild(SK.el('span')), nombre: m[1], t: t, f: filas && fila(filas, m[1]) };
    });
    if (filas) raiz.appendChild(filas);
  }
  function fila(raiz, nombre) {
    var f = raiz.appendChild(SK.el('div', 'pc-fila', '<span>' + nombre + '</span><div class="pc-barra"><i></i></div><b>–</b><small></small>'));
    f.setAttribute('role', 'img');
    return { el: f, uso: f.querySelector('i'), num: f.children[2], temp: f.lastChild };
  }
  function pintarMetrica(k, carga, temp) {
    var m = el.met[k], tx = temp != null ? ' · ' + Math.round(temp) + ' °C' : '';
    m.anillo.poner(carga);
    if (m.temp.textContent !== tx) m.temp.textContent = tx;
    tx = m.nombre + ': ' + (carga == null ? SK.t('sin datos') : Math.round(carga) + ' %') + (temp != null ? ', ' + SK.t('{0} grados', Math.round(temp)) : '');
    if (m.tx === tx) return;
    m.tx = tx;
    m.t.setAttribute('aria-label', tx);
    if (!m.f) return;
    m.f.el.setAttribute('aria-label', tx);
    // Como los anillos: solo se animan los cambios de 5 puntos o más.
    carga = carga == null ? null : SK.limitar(Math.round(carga), 0, 100);
    m.f.uso.style.transition = Math.abs((carga || 0) - (m.f.v || 0)) < 5 ? 'none' : 'transform var(--motion-normal) var(--ease-estandar)';
    m.f.uso.style.transform = 'translateX(' + ((carga || 0) - 100) + '%)';
    m.f.v = carga;
    m.f.num.textContent = carga == null ? '–' : carga + '%';
    m.f.temp.textContent = temp == null ? '' : Math.round(temp) + '°';
  }
  function estadoPc(listo) {
    var n = ++I.seq;
    clearTimeout(I.pt);
    SK.lx('GET', '/api/pc/stats', null, function (s, d) {
      var pw, viejo = n < I.minSeq;   // salió antes de que terminara un cambio de Modo juego
      if (s === 200 && d && !viejo) {
        I.pc = d;
        pintarMetrica('cpu', d.cpu && d.cpu.load, d.cpu && d.cpu.temp);
        pintarMetrica('gpu', d.gpu && d.gpu.load, d.gpu && d.gpu.temp);
        pintarMetrica('ram', d.ram && d.ram.percent, null);
        pw = d.power || {};
        E.juego = !!pw.on;   // el mezclador (Etapa 6) consulta más espaciado con Modo juego
        if (!I.ocupado) pintarJuego(pw);
        // La PC respondió y la grilla no se pudo cargar antes, o los accesos cambiaron desde la página de la PC.
        if (!I.at || (d.accesos && d.accesos !== I.version)) cargarAccesos();
        // La configuración cambió en la PC (la ubicación del clima, la app de Discord): se pide ya, sin esperar.
        if (d.config && I.config && d.config !== I.config) { cargarClima(); SK.discord.consultar(); }
        if (d.config) I.config = d.config;
      } else if (s === 0) {
        I.pc = null;
        ['cpu', 'gpu', 'ram'].forEach(function (k) { pintarMetrica(k, null, null); });
        if (!I.ocupado) pintarJuego(null);
      }
      pintarConectado();
      if (listo) listo();
      if (n !== I.seq) return;   // ya hay un pedido más nuevo que programa el siguiente
      clearTimeout(I.pt);
      if (I.visible && !document.hidden && !E.suspendido) I.pt = setTimeout(estadoPc, E.juego ? 10000 : 3000);
    });
  }

  // ---------- Conectado + apagado ----------
  function crearConectado(raiz) {
    var t = raiz.appendChild(SK.el('div', 'tarjeta estado')), tx = t.appendChild(SK.el('div', 'estado-textos'));
    el.estTit = tx.appendChild(SK.el('div', 'estado-titulo', '<i></i><span>' + SK.t('Conectando…') + '</span>'));
    el.estSub = tx.appendChild(SK.el('div', 'estado-sub'));
    el.apagar = t.appendChild(SK.el('button', 'btn btn-icono apagar t52',
      '<span class="carga" aria-hidden="true"><i class="mitad der"><b></b></i><i class="mitad izq"><b></b></i></span>' + SK.icono('apagar', 22, 2.1)));
    el.apagar.setAttribute('aria-label', SK.t('Apagar PC (mantener presionado)'));
    mantener(el.apagar, confirmarApagado);
  }
  function pintarConectado() {
    var pc = !!I.pc, sp = E.spotify === true, tit, sub, via;
    tit = pc ? SK.t('Conectado') : SK.t('Sin conexión');
    via = SK.wifi ? 'WiFi' : 'USB';
    sub = !pc ? SK.t('Sin respuesta por {0}', via) : sp ? SK.t('PC, Spotify y {0}', via) : SK.t('PC y {0} · sin Spotify', via);
    el.estTit.classList.toggle('ok', pc);
    if (el.estTit.lastChild.textContent !== tit) el.estTit.lastChild.textContent = tit;
    if (el.estSub.textContent !== sub) el.estSub.textContent = sub;
  }
  // Mantener presionado ~1 s: el anillo se llena (solo transform) y al completarse abre la confirmación.
  // Con teclado (Enter o Espacio) abre la confirmación directamente.
  function mantener(b, listo) {
    var t = 0;
    function soltar() { clearTimeout(t); t = 0; b.classList.remove('cargando'); }
    b.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      soltar();
      void b.offsetWidth;   // reinicia la transición
      b.classList.add('cargando');
      t = setTimeout(function () { soltar(); listo(); }, CARGA_MS);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (n) { b.addEventListener(n, soltar); });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    b.addEventListener('click', function (e) {
      if (e.detail === 0) listo(); else if (t === 0 && !SK.ventana.abierta()) SK.toast(SK.t('Mantené presionado para apagar'));
    });
  }
  function confirmarApagado() {
    var ocupado = false;
    function energia(accion) {
      if (ocupado) return;
      ocupado = true;
      SK.lx('POST', '/api/pc/power', { action: accion }, function (s) {
        ocupado = false;
        if (s === 200) return SK.toast(accion === 'restart' ? SK.t('Reiniciando la PC…') : SK.t('Apagando la PC…'));
        SK.toast(s === 503 ? SK.t('Apagar la PC solo funciona en Windows') : s === 0 || s === 403 ? SK.msg(s) : accion === 'restart' ? SK.t('No se pudo reiniciar la PC') : SK.t('No se pudo apagar la PC'));
      });
    }
    SK.dialogo({ titulo: SK.t('¿Apagar la PC?'), ancho: 520, cuerpo: SK.t('Se cierran todas las aplicaciones abiertas y {0} pierde la conexión.', SK.equipo),
      acciones: [{ tipo: 'contorno', texto: SK.t('Reiniciar'), accion: function () { energia('restart'); } },
        { tipo: 'peligro', texto: SK.t('Apagar'), accion: function () { energia('shutdown'); } }] });
  }

  // ---------- Modo juego ----------
  function crearJuego(raiz) {
    var t = raiz.appendChild(SK.el('div', 'tarjeta juego')), tx = t.appendChild(SK.el('div', 'estado-textos'));
    tx.appendChild(SK.texto('div', 'estado-titulo', SK.t('Modo juego')));
    el.juegoSub = tx.appendChild(SK.texto('div', 'estado-sub', '…'));
    el.juego = SK.interruptor({ etiqueta: SK.t('Modo juego'), alCambiar: cambiarJuego });
    el.juego.el.disabled = true;
    t.appendChild(el.juego.el);
  }
  function pintarJuego(pw) {
    var sub = !pw ? SK.t('Sin conexión con la PC') : !pw.supported ? SK.t('No disponible en esta PC') : pw.on ? SK.t('Activado') : SK.t('Desactivado');
    el.juego.poner(!!(pw && pw.on));
    el.juego.el.disabled = !(pw && pw.supported);
    if (el.juegoSub.textContent !== sub) el.juegoSub.textContent = sub;
  }
  function cambiarJuego(on, listo) {
    var pw = I.pc && I.pc.power;
    if (!pw || !pw.supported || I.ocupado) { el.juego.poner(pw && pw.on); if (listo) listo(); return; }
    I.ocupado = true;
    el.juego.el.disabled = true;
    SK.lx('POST', '/api/pc/powerplan', { on: on }, function (s, d) {
      I.ocupado = false;
      I.minSeq = I.seq + 1;   // los pedidos de estado que ya salieron traen el plan anterior
      if (s === 200 && d) { pw.on = !!d.on; E.juego = pw.on; SK.toast(d.on ? SK.t('Modo juego activado') : SK.t('Plan de energía restaurado')); }
      else SK.toast(s === 0 ? SK.msg(0) : SK.t('No se pudo cambiar el plan de energía'));
      pintarJuego(pw);
      if (listo) listo();
    });
  }
  // Para la ventana de Ajustes (components/equipo.js) cuando el widget de la PC no está en Inicio.
  SK.pc = {
    apagar: confirmarApagado,
    leer: estadoPc,
    juego: function () { var pw = I.pc && I.pc.power; return { on: !!(pw && pw.on), puede: !!(pw && pw.supported), texto: el.juegoSub ? el.juegoSub.textContent : '' }; },
    cambiarJuego: cambiarJuego
  };
})();
