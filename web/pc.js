// Accesos rápidos desde la PC (/pc, docs/bocetos/accesos-pc.html): ordenar, agregar, editar y elegir el ícono.
// Cada cambio se guarda al instante en apps.json; la tablet lo ve en la próxima consulta de Inicio (3 s).
(function () {
  'use strict';
  var SK = window.SK, $ = SK.$;
  var MAX = 16, FAVORITOS = 4, MODS = ['ctrl', 'alt', 'shift', 'win'];
  var COLORES = ['#5863d4', '#2d62a8', '#2f6f73', '#3d6b3a', '#9a6b12', '#a8432a', '#a03060', '#6c3fa0', '#3f4a5c', '#2a2a2e'];
  var ACCIONES = [['captura', SK.t('Captura'), 'captura'], ['bloquear', SK.t('Bloquear PC'), 'candado'], ['escritorio', SK.t('Escritorio'), 'escritorio'], ['tareas', SK.t('Tareas'), 'tareas'],
    ['explorador', SK.t('Explorador'), 'carpeta'], ['descargas', SK.t('Descargas'), 'descargas'], ['suspender', SK.t('Suspender'), 'luna'], ['control', SK.t('Control remoto'), 'mouse']];
  var TIPOS = { builtin: SK.t('Programa'), exe: SK.t('Programa'), desktop: SK.t('Programa'), steam: SK.t('Juego de Steam'), appx: SK.t('App de Microsoft Store'), url: SK.t('Página web'), accion: SK.t('Acción de Windows'), teclas: SK.t('Atajo de teclado') };
  // Grilla de 4 columnas con 16 lugares; la quinta fila aparece solo si quedaron guardados más, para poder manejarlos.
  var LUGARES = 20;
  var L = [], firma = '', elegido = null, cola = [], ocupado = false, tablet = false, tAviso = 0, arrastre = null, version = null;
  var apretado = false, pendiente = false;   // con el mouse apretado no se repinta: el botón desaparecería antes del clic

  // ---------- Ayudas ----------
  function boton(clase, texto, fn) { var b = SK.texto('button', clase, texto); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }
  function marcar(b, si) { b.setAttribute('aria-pressed', si ? 'true' : 'false'); }
  function campo(etiqueta, valor) {
    var i = SK.el('input', 'campo');
    i.placeholder = etiqueta; i.setAttribute('aria-label', etiqueta); i.autocomplete = 'off'; i.value = valor || '';
    return i;
  }
  function sinTildes(s) { return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function avisar(t) {
    var a = $('aviso');
    a.textContent = t;
    a.hidePopover(); a.showPopover();   // se vuelve a mostrar para quedar por encima del último diálogo abierto
    clearTimeout(tAviso);
    tAviso = setTimeout(function () { a.hidePopover(); }, 4000);
  }
  function motivo(s, d, otro) { return d && d.reason ? d.reason : s === 0 ? SK.t('Dockit no responde: fijate que esté abierto en la PC') : otro; }
  function estado(t, clase) { var e = $('estado'); e.className = clase; e.textContent = ''; e.appendChild(SK.el('i')); e.appendChild(document.createTextNode(t)); }
  function actual() { return L.filter(function (a) { return a.id === elegido; })[0] || null; }
  function ids() { return L.map(function (a) { return a.id; }); }
  function favs() { return L.filter(function (a) { return a.favorito; }).map(function (a) { return a.id; }); }
  function ordenar(l) { return l.filter(function (a) { return a.favorito; }).concat(l.filter(function (a) { return !a.favorito; })); }
  // Pedido sin el límite de 15 s de SK.lx y con cuerpo crudo: subir un ícono y Examinar….
  function pedir(url, cuerpo, cb) {
    var x = new XMLHttpRequest();
    x.open('POST', url);
    x.setRequestHeader('X-Dockit', '1');
    x.onload = function () { var d = null; try { d = JSON.parse(x.responseText); } catch (e) { /* sin JSON */ } cb(x.status, d); };
    x.onerror = function () { cb(0, null); };
    x.send(cuerpo);
  }

  // Una imagen elegida o arrastrada: se achica acá, así ni la PC ni el dispositivo cargan una foto entera, y de paso pierde sus datos
  // (dónde se sacó, por ejemplo). lado: el máximo, en px. listo(nombre), o null si no se pudo, que ya se avisó.
  function subirImagen(f, lado, ruta, listo) {
    var i = new Image(), url = URL.createObjectURL(f);
    function mal(t) { avisar(t); listo(null); }
    function no() { URL.revokeObjectURL(url); mal(SK.t('Dockit no puede abrir ese archivo como imagen')); }
    i.onerror = no;
    i.onload = function () {
      var w = i.naturalWidth, h = i.naturalHeight, z = Math.min(1, lado / Math.max(w, h)), c = document.createElement('canvas'), g = c.getContext('2d');
      if (!w) return no();
      c.width = Math.max(1, Math.round(w * z)); c.height = Math.max(1, Math.round(h * z));
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);   // lo transparente queda blanco
      g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function (b) {
        if (!b) return no();
        pedir(ruta, b, function (s, d) { if (s === 200 && d && d.img) listo(d.img); else mal(motivo(s, d, SK.t('Dockit no responde: fijate que esté abierto en la PC'))); });
      }, 'image/jpeg', 0.85);
    };
    i.src = url;
  }

  // ---------- Datos ----------
  function leer(listo) {
    SK.lx('GET', '/api/apps/detalle', null, function (s, d) {
      var f;
      if (!ocupado && !cola.length) {   // con un cambio en camino, esta respuesta ya es vieja
        if (s !== 200 || !d || !d.apps) estado(motivo(s, d, SK.t('No se pudieron leer los accesos')), 'mal');
        else {
          MAX = d.max; tablet = d.tablet;
          estado(SK.t(tablet ? 'Tablet conectada' : 'Tablet inactiva o sin conexión') + ' · ' + SK.t('cambios guardados'), tablet ? 'bien' : '');
          f = JSON.stringify(d.apps);
          if (f !== firma && apretado) pendiente = true;
          else if (f !== firma) { firma = f; version = d.v; L = ordenar(d.apps); if (!actual()) elegido = L.length ? L[0].id : null; pintar(); SK.emit('accesos'); }
        }
      }
      if (listo) listo();
    });
  }
  // Los guardados van de a uno y en orden. fn arma el pedido recién al salir, con la lista como esté en ese momento.
  function encolar(fn, listo) { cola.push({ fn: fn, listo: listo }); seguir(); }
  function seguir() {
    var t;
    if (ocupado || !cola.length) return;
    t = cola.shift(); ocupado = true;
    estado(SK.t('Guardando…'), '');
    t.fn(function (s, d) {
      ocupado = false; firma = '';
      if (d && d.v) version = d.v;
      if (s !== 200 || !d || !d.ok) { cola = []; avisar(motivo(s, d, SK.t('No se pudo guardar el cambio'))); leer(); return; }
      if (cola.length) { if (t.listo) t.listo(d); seguir(); return; }
      leer(function () { if (t.listo) t.listo(d); });
    });
  }
  function guardar(armar, listo) { encolar(function (cb) { SK.lx('POST', '/api/apps/save', armar(), cb); }, listo); }
  function guardarOrden() { guardar(function () { return { order: ids(), fav: favs(), base: version }; }); }
  function editar(id, e) { e.id = id; guardar(function () { return { order: [], editar: [e] }; }); }
  // Agrega y deja elegido lo nuevo.
  function agregar(cambio, nombre) {
    var antes = {};
    L.forEach(function (a) { antes[a.id] = 1; });
    cambio.order = [];
    $('agregar').close();
    guardar(function () { return cambio; }, function (d) {
      var n = d.apps.filter(function (a) { return !antes[a.id]; })[0];
      if (n) { elegido = n.id; if (actual()) pintar(); }
      avisar(SK.t('{0} se agregó', nombre));
    });
  }

  // ---------- Grilla ----------
  function cuadro(a) {
    var c = SK.el('span', 'cuadro' + (a.propio ? ' propio' : a.entero ? ' entero' : '')), im;
    function inicial() { c.className = 'cuadro'; c.style.background = a.color; c.textContent = a.name.charAt(0).toUpperCase(); }
    if (!a.propio) c.style.background = a.color;
    if (a.icon) { im = c.appendChild(SK.el('img')); im.alt = ''; im.draggable = false; im.addEventListener('error', inicial); im.src = a.icon; }
    else if (a.glifo) c.innerHTML = SK.icono(a.glifo, 44);
    else inicial();
    return c;
  }
  function pintar() {
    var g = $('grilla'), foco = document.activeElement && document.activeElement.getAttribute('data-id'), i, b;
    g.textContent = '';
    L.slice(0, LUGARES).forEach(function (a, n) {
      var t = boton('acceso', '', function () { if (elegido !== a.id) { elegido = a.id; pintar(); } });
      t.setAttribute('data-id', a.id);
      t.setAttribute('aria-label', a.name + (a.favorito ? ', favorito' : ''));
      t.title = a.name;
      marcar(t, a.id === elegido);
      t.appendChild(cuadro(a));
      if (a.favorito) t.appendChild(SK.el('span', 'favorito', SK.icono('estrella', 14)));
      t.addEventListener('pointerdown', empezar);
      t.addEventListener('keydown', function (e) {
        var p = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
        if (!e.altKey || !p) return;
        e.preventDefault();   // Alt y flecha es Atrás / Adelante en el navegador
        soltarEn(n, n + p);
      });
      g.appendChild(t);
      if (foco === a.id) t.focus();
    });
    for (i = L.length; i < (L.length > 16 ? LUGARES : 16); i++) {
      if (i === L.length && i < MAX) {
        b = g.appendChild(boton('acceso', '', abrirAgregar));
        b.innerHTML = '<span class="cuadro mas">' + SK.icono('agregar', 28) + '</span>';
        b.setAttribute('aria-label', SK.t('Agregar acceso'));
      } else g.appendChild(SK.el('span', 'libre'));
    }
    $('pie').textContent = SK.t('Arrastrá para cambiar el orden, o usá Alt y las flechas. Los favoritos van siempre primero. Cuáles se ven en Inicio se elige en Personalización.') + ' ' +
      (L.length > MAX ? SK.t('Hay {0} guardados, más de los {1} que se pueden agregar.', L.length, MAX) : SK.t('{0} de {1}.', L.length, MAX));
    pintarEditor();
  }
  // Dentro del mismo grupo (favoritos o los demás) se inserta; entre los dos grupos se intercambian, también la estrella.
  function soltarEn(de, a) {
    var x = L[de], y = L[a], f;
    if (!x || !y || de === a) return;
    if (x.favorito === y.favorito) { L.splice(de, 1); L.splice(a, 0, x); }
    else { f = x.favorito; x.favorito = y.favorito; y.favorito = f; L[de] = y; L[a] = x; }
    pintar();
    guardarOrden();
  }
  function empezar(e) {
    if (e.button !== 0) return;
    arrastre = { el: e.currentTarget, x: e.clientX, y: e.clientY, movido: false, sobre: null };
    document.addEventListener('pointermove', mover);
    document.addEventListener('pointerup', soltar);
    document.addEventListener('pointercancel', soltar);
  }
  function mover(e) {
    var dx = e.clientX - arrastre.x, dy = e.clientY - arrastre.y, t;
    if (!arrastre.movido && Math.abs(dx) + Math.abs(dy) < 6) return;
    arrastre.movido = true;
    arrastre.el.classList.add('llevando');
    arrastre.el.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    t = document.elementFromPoint(e.clientX, e.clientY);
    t = t && t.closest('.acceso[data-id]');
    if (t === arrastre.sobre) return;
    if (arrastre.sobre) arrastre.sobre.classList.remove('destino');
    if (t) t.classList.add('destino');
    arrastre.sobre = t;
  }
  function soltar(e) {
    var a = arrastre, lista = ids();
    document.removeEventListener('pointermove', mover);
    document.removeEventListener('pointerup', soltar);
    document.removeEventListener('pointercancel', soltar);
    arrastre = null;
    if (!a.movido) return;
    a.el.classList.remove('llevando'); a.el.style.transform = '';
    if (a.sobre) a.sobre.classList.remove('destino');
    if (a.sobre && e.type === 'pointerup') soltarEn(lista.indexOf(a.el.getAttribute('data-id')), lista.indexOf(a.sobre.getAttribute('data-id')));
  }

  // ---------- Acceso elegido ----------
  var busqueda = { id: null, texto: '', pedido: 0, foco: null }, eligiendo = null, pintando = false;   // eligiendo: acceso con la biblioteca abierta y sin ícono guardado
  function pintarEditor() {
    var p = $('editor'), a = actual(), foco = document.activeElement && document.activeElement.id, nom = $('nombre'), escrito = null, cursor = 0, detalle, fuente, d, caja, clave;
    function claveDe(b) { return b.getAttribute('data-clave') || b.getAttribute('aria-label') || b.textContent; }
    clave = p.contains(document.activeElement) ? claveDe(document.activeElement) : null;
    // Si llega un cambio mientras se escribe, lo escrito y el cursor no se pierden.
    if (foco === 'nombre' && nom.getAttribute('data-de') === elegido) escrito = nom.value;
    if (foco === 'nombre' || foco === 'buscar-marca') cursor = $(foco).selectionStart;
    pintando = true; p.textContent = ''; pintando = false;
    if (!a) { p.appendChild(SK.texto('p', 'nota', SK.t('Todavía no hay accesos. Tocá el + para agregar el primero.'))); return; }
    if (busqueda.id !== a.id) { busqueda.id = a.id; busqueda.texto = a.siTitulo || a.name; }
    if (eligiendo !== a.id) eligiendo = null;
    fuente = eligiendo ? 'si' : a.fuente;

    caja = p.appendChild(SK.el('div', 'cabeza'));
    caja.appendChild(cuadro(a));
    d = caja.appendChild(SK.el('div'));
    nom = d.appendChild(campo(SK.t('Nombre'), escrito != null ? escrito : a.name));
    nom.id = 'nombre'; nom.maxLength = 24; nom.setAttribute('data-de', a.id);
    nom.addEventListener('blur', function () {
      var n = nom.value.trim();
      if (pintando || n === a.name) return;
      if (!n) { nom.value = a.name; return avisar(SK.t('El acceso necesita un nombre')); }
      a.name = n;
      editar(a.id, { name: n });
    });
    nom.addEventListener('keydown', function (e) { if (e.key === 'Enter') nom.blur(); });
    detalle = a.type === 'teclas' ? SK.atajo(a.teclas) : a.abre;
    d.appendChild(SK.texto('p', 'abre', TIPOS[a.type] + (detalle ? ' · ' + detalle : '')));

    p.appendChild(SK.texto('h3', '', SK.t('Ícono')));
    caja = p.appendChild(SK.el('div', 'chips'));
    marcar(caja.appendChild(boton('chip', SK.t('Automático'), function () { eligiendo = null; if (a.fuente === 'auto') pintarEditor(); else editar(a.id, { fuente: 'auto' }); })), fuente === 'auto');
    marcar(caja.appendChild(boton('chip', SK.t('Biblioteca'), function () { eligiendo = a.id; pintarEditor(); $('buscar-marca').select(); })), fuente === 'si');
    marcar(caja.appendChild(boton('chip', SK.t('Archivo propio'), function () {
      var volver = a.fuente === 'archivo';
      if (volver && !eligiendo) return subir(a);
      eligiendo = null;
      pintarEditor();
      if (volver) return;
      if (a.conArchivo) editar(a.id, { fuente: 'archivo' }); else subir(a);
    })), fuente === 'archivo');
    if (fuente === 'archivo') caja.appendChild(boton('boton', SK.t('Cambiar archivo…'), function () { subir(a); }));
    if (fuente === 'si') {
      caja = p.appendChild(SK.el('div')); caja.id = 'marcas';
      d = caja.appendChild(campo(SK.t('Buscar una marca o un símbolo'), busqueda.texto)); d.id = 'buscar-marca';
      d.addEventListener('input', function () { busqueda.texto = this.value; buscarMarcas(a); });
      caja.appendChild(SK.el('div', 'resultados'));
      buscarMarcas(a);
    }

    if (!a.propio) {   // un PNG propio se ve entero, sin color de fondo
      p.appendChild(SK.texto('h3', '', 'Color'));
      caja = p.appendChild(SK.el('div', 'colores'));
      COLORES.forEach(function (h) {
        var b = caja.appendChild(boton('color', '', function () { editar(a.id, { color: h }); }));
        b.style.background = h;
        b.setAttribute('aria-label', 'Color ' + h);
        marcar(b, a.colorFijo && a.color === h);
      });
      marcar(caja.appendChild(boton('chip', a.deMarca ? SK.t('Color de la marca') : SK.t('Color automático'), function () { editar(a.id, { color: null }); })), !a.colorFijo);
    }

    caja = p.appendChild(SK.el('div', 'acciones'));
    caja.appendChild(boton('boton principal', SK.t('Probar en la PC'), function () { probar(a); }));
    d = caja.appendChild(boton('boton', '', function () { favorito(a); }));
    d.setAttribute('data-clave', 'favorito');
    d.innerHTML = SK.icono(a.favorito ? 'estrella' : 'estrella-vacia', 18);
    d.appendChild(document.createTextNode(a.favorito ? SK.t('Quitar de favoritos') : SK.t('Marcar favorito')));
    caja.appendChild(boton('boton peligro', SK.t('Quitar'), function () {
      confirmar(SK.t('¿Quitar {0}?', a.name), SK.t('Deja de aparecer en la tablet. No se borra nada de la PC.'), SK.t('Quitar'), function () {
        guardar(function () { return { order: [], remove: [a.id] }; }, function () { avisar(SK.t('{0} se quitó', a.name)); });
      });
    }));
    // Repintar no mueve el foco del teclado. Las marcas llegan después: lo recupera buscarMarcas.
    if (clave) d = [].filter.call(p.querySelectorAll('button, input'), function (b) { return claveDe(b) === clave; })[0];
    busqueda.foco = clave && !d ? clave : null;
    if (clave && d) { d.focus(); if (foco === 'nombre' || foco === 'buscar-marca') d.setSelectionRange(cursor, cursor); }
  }
  function buscarMarcas(a) {
    var n = ++busqueda.pedido, caja = document.querySelector('.resultados'), q = busqueda.texto.trim();
    SK.lx('GET', '/api/marcas?q=' + encodeURIComponent(q), null, function (s, d) {
      if (n !== busqueda.pedido || !document.contains(caja)) return;
      caja.textContent = '';
      if (s !== 200 || !d) return caja.appendChild(SK.texto('p', 'nota', motivo(s, d, SK.t('No se pudieron leer los íconos'))));
      if (!d.marcas.length) return caja.appendChild(SK.texto('p', 'nota', q ? SK.t('No hay íconos con ese nombre. Probá con otra palabra o usá un archivo propio.') : SK.t('Escribí para buscar entre {0} íconos.', SK.miles(d.total))));
      d.marcas.forEach(function (m) {
        var b = caja.appendChild(boton('marca', '', function () { eligiendo = null; editar(a.id, { fuente: 'si', si: m.slug }); })), im = b.appendChild(SK.el('img'));
        im.alt = ''; im.src = '/api/marcas/svg?s=' + encodeURIComponent(m.slug);
        b.title = m.titulo; b.setAttribute('aria-label', m.titulo);
        marcar(b, a.si === m.slug);
        if (busqueda.foco === m.titulo && document.activeElement === document.body) b.focus();
      });
    });
  }
  function subir(a) {
    var i = SK.el('input');
    i.type = 'file'; i.accept = '.png,.svg';
    i.addEventListener('change', function () {
      var f = i.files[0];
      if (!f) return;
      if (f.size > 1048576) return avisar(SK.t('El ícono puede pesar hasta 1 MB'));
      encolar(function (cb) { pedir('/api/apps/icono?id=' + encodeURIComponent(a.id), f, cb); });
    });
    i.click();
  }
  function favorito(a) {
    if (!a.favorito && favs().length >= FAVORITOS) return avisar(SK.t('Ya hay {0} favoritos: quitá uno primero', FAVORITOS));
    a.favorito = !a.favorito;
    L = ordenar(L);
    pintar();
    guardarOrden();
  }
  function probar(a) {
    if (a.accion === 'control') return avisar(SK.t('Se abre en el dispositivo, al tocarlo'));
    function ya() {
      SK.lx('POST', '/api/apps/launch', { app: a.id, frente: true }, function (s, d) {
        avisar(s === 200 ? (a.type === 'teclas' ? SK.t('Se apretó {0}', SK.atajo(a.teclas)) : a.type === 'accion' ? SK.t('{0} · listo', a.name) : SK.t('Abriendo {0}', a.name)) : motivo(s, d, SK.t('No se pudo abrir {0}', a.name)));
      });
    }
    if (a.accion === 'suspender') confirmar(SK.t('¿Suspender la PC?'), SK.t('La PC se suspende ahora mismo.'), SK.t('Suspender'), ya); else ya();
  }
  // extra: un nodo que va debajo del texto.
  function confirmar(titulo, texto, accion, fn, inofensiva, no, extra) {
    var d = $('confirmar'), f;
    d.textContent = '';
    d.appendChild(SK.texto('h2', '', titulo)).id = 'co-titulo';
    d.appendChild(SK.texto('p', '', texto));
    if (extra) d.appendChild(extra);
    f = d.appendChild(SK.el('div', 'fila'));
    f.appendChild(boton('boton', no || SK.t('Cancelar'), function () { d.close(); }));
    f.appendChild(boton(inofensiva ? 'boton principal' : 'boton peligro', accion, function () { d.close(); fn(); }));
    d.showModal();
  }

  // ---------- Agregar ----------
  function abrirAgregar() {
    var d = $('agregar'), tipos, sec, fila, programas = null;
    d.textContent = '';
    d.appendChild(SK.texto('h2', '', SK.t('Agregar acceso'))).id = 'ag-titulo';
    tipos = d.appendChild(SK.el('div', 'chips'));
    sec = d.appendChild(SK.el('div', 'seccion'));
    fila = d.appendChild(SK.el('div', 'fila'));
    [[SK.t('Programa'), verProgramas], [SK.t('Página web'), verWeb], [SK.t('Windows'), verWindows], [SK.t('Atajo'), verAtajo]].forEach(function (x) {
      var b = tipos.appendChild(boton('chip', x[0], function () {
        [].forEach.call(tipos.children, function (o) { marcar(o, o === b); });
        sec.textContent = ''; fila.textContent = '';
        fila.appendChild(boton('boton', SK.t('Cancelar'), function () { d.close(); }));
        x[1]();
      }));
    });
    d.showModal();
    tipos.firstChild.click();

    function verProgramas() {
      var q = sec.appendChild(campo(SK.t('Buscar programa'))), lista = sec.appendChild(SK.el('div', 'lista')), ex;
      function filtrar() {
        var t = sinTildes(q.value.trim()), l;
        lista.textContent = '';
        if (!programas) { lista.appendChild(SK.texto('p', 'nota', SK.t('Buscando los programas de la PC…'))); return; }
        l = programas.filter(function (x) { return !t || sinTildes(x.name).indexOf(t) >= 0; });
        if (!l.length) lista.appendChild(SK.texto('p', 'nota', SK.t('Ningún programa coincide. Con Examinar… podés elegir cualquier .exe.')));
        l.forEach(function (x) {
          var b = lista.appendChild(boton('opcion', x.name, function () { agregar({ add: [x.key] }, x.name); }));
          if (x.added) { b.disabled = true; b.appendChild(SK.texto('small', '', SK.t('Ya está'))); }
        });
      }
      q.addEventListener('input', filtrar);
      ex = boton('boton izquierda', SK.t('Examinar…'), function () {
        ex.disabled = true;
        pedir('/api/apps/examinar', null, function (s, r) {
          ex.disabled = false;
          if (s !== 200 || !r) return avisar(motivo(s, r, SK.t('No se pudo abrir la ventana')));
          if (r.key && d.open) agregar({ add: [r.key] }, r.name);
        });
      });
      fila.insertBefore(ex, fila.firstChild);
      filtrar();
      q.focus();
      if (programas) return;
      SK.lx('GET', '/api/apps/installed', null, function (s, r) {
        if (s === 200 && r) programas = r.apps;
        if (!lista.parentNode) return;
        if (programas) return filtrar();
        lista.textContent = ''; lista.appendChild(SK.texto('p', 'nota', motivo(s, r, SK.t('No se pudieron leer los programas de la PC'))));
      });
    }
    function verWeb() {
      var n = sec.appendChild(campo(SK.t('Nombre'))), u = sec.appendChild(campo(SK.t('Dirección, por ejemplo youtube.com')));
      n.maxLength = 24;
      sec.appendChild(SK.texto('p', 'nota', SK.t('Se abre en el navegador de la PC.')));
      function ok() {
        var t = u.value.trim(), nombre = n.value.trim();
        if (!nombre) { n.focus(); return avisar(SK.t('Poné un nombre')); }
        if (t && !/^https?:\/\//i.test(t)) t = 'https://' + t;
        if (!/^https?:\/\/[^\s\/]+\S*$/i.test(t)) { u.focus(); return avisar(SK.t('Revisá la dirección')); }
        agregar({ nuevos: [{ type: 'url', name: nombre, url: t }] }, nombre);
      }
      u.addEventListener('keydown', function (e) { if (e.key === 'Enter') ok(); });
      fila.appendChild(boton('boton principal', SK.t('Agregar'), ok));
      n.focus();
    }
    function verWindows() {
      var lista = sec.appendChild(SK.el('div', 'lista')), ya = {};
      L.forEach(function (a) { if (a.accion) ya[a.accion] = 1; });
      ACCIONES.forEach(function (x) {
        var b = lista.appendChild(boton('opcion', '', function () { agregar({ nuevos: [{ type: 'accion', accion: x[0] }] }, x[1]); }));
        b.innerHTML = SK.icono(x[2], 22);
        b.appendChild(document.createTextNode(x[1]));
        if (ya[x[0]]) { b.disabled = true; b.appendChild(SK.texto('small', '', SK.t('Ya está'))); }
      });
    }
    function verAtajo() {
      var n = sec.appendChild(campo(SK.t('Nombre'))), g;
      n.maxLength = 24;
      g = grabador(sec);
      sec.appendChild(SK.texto('p', 'nota', SK.t('Se aprieta en la ventana que esté al frente en la PC. Si Windows se queda con la combinación (pasa con la tecla Win), apretá solo la tecla y marcá el resto con los botones.')));
      fila.appendChild(boton('boton principal', SK.t('Agregar'), function () {
        var nombre = n.value.trim();
        if (!nombre) { n.focus(); return avisar(SK.t('Poné un nombre')); }
        if (!g.tecla()) { g.caja.focus(); return avisar(SK.t('Falta la tecla')); }
        agregar({ nuevos: [{ type: 'teclas', name: nombre, teclas: g.lista() }] }, nombre);
      }));
      n.focus();
    }
  }
  // Donde se aprieta una combinación de teclas, con los modificadores también como botones. cambio (opcional): se llama con cada cambio.
  function grabador(sec, cambio) {
    var caja, mods, m = {}, tecla = null, chips = {};
    caja = sec.appendChild(boton('teclas', ''));
    mods = sec.appendChild(SK.el('div', 'chips'));
    MODS.forEach(function (k) { chips[k] = mods.appendChild(boton('chip', SK.atajo([k]), function () { m[k] = !m[k]; ver(); })); });
    function lista() { return MODS.filter(function (k) { return m[k]; }).concat(tecla ? [tecla] : []); }
    function ver() { caja.textContent = lista().length ? SK.atajo(lista()) : SK.t('Hacé clic y apretá las teclas'); MODS.forEach(function (k) { marcar(chips[k], m[k]); }); if (cambio) cambio(lista(), tecla); }
    caja.addEventListener('keydown', function (e) {
      var k = teclaDe(e.code);
      if (e.key === 'Tab' && !e.ctrlKey && !e.altKey) return;   // Tab sigue sirviendo para moverse
      if (k === 'esc' && cambio && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) return;   // ahí Esc solo no sirve de atajo: cierra el diálogo
      e.preventDefault();
      if (!k) { if (!/^(Control|Alt|AltGraph|Shift|Meta)$/.test(e.key)) avisar(SK.t('Esa tecla no se puede usar en un atajo')); return; }
      poner(k, e);
    });
    // Sin modificadores apretados quedan los que se marcaron con los botones.
    function poner(k, e) {
      tecla = k;
      if (e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) m = { ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey, win: e.metaKey };
      ver();
    }
    caja.addEventListener('keyup', function (e) {
      e.preventDefault();
      if (e.code === 'PrintScreen') poner('imppant', e);   // Windows solo avisa cuando se suelta
    });   // la barra espaciadora no hace clic
    ver();
    return { caja: caja, lista: lista, tecla: function () { return tecla; } };
  }
  // Código de tecla del navegador → nombre que usa el servidor (TECLAS en server/teclas.js).
  var CODIGOS = { Space: 'espacio', Enter: 'enter', NumpadEnter: 'enter', Escape: 'esc', Tab: 'tab', Backspace: 'retroceso', Delete: 'supr', Insert: 'insert', Home: 'inicio', End: 'fin',
    PageUp: 'repag', PageDown: 'avpag', ArrowUp: 'arriba', ArrowDown: 'abajo', ArrowLeft: 'izquierda', ArrowRight: 'derecha', PrintScreen: 'imppant', Pause: 'pausa',
    MediaPlayPause: 'reproducir', MediaTrackNext: 'siguiente', MediaTrackPrevious: 'anterior', AudioVolumeMute: 'silencio', AudioVolumeUp: 'vol+', AudioVolumeDown: 'vol-' };
  function teclaDe(c) {
    var r = /^(?:Key([A-Z])|Digit([0-9])|(F(?:[1-9]|1[0-9]|2[0-4])))$/.exec(c);
    return r ? (r[1] || r[2] || r[3]).toLowerCase() : CODIGOS[c] || null;
  }

  document.addEventListener('pointerdown', function () { apretado = true; }, true);
  ['pointerup', 'pointercancel'].forEach(function (n) {
    document.addEventListener(n, function () {
      setTimeout(function () { apretado = false; if (pendiente) { pendiente = false; leer(); } });   // después del clic
    }, true);
  });
  // Lo usan las otras secciones. accesos(): la lista, o null si todavía no se leyó; favorito(id): la estrella; elegir(id): el que se edita.
  SK.pc = { avisar: avisar, confirmar: confirmar, pedir: pedir, subirImagen: subirImagen, grabador: grabador, accesos: function () { return version === null ? null : L; },
    favorito: function (id) { L.forEach(function (a) { if (a.id === id) favorito(a); }); SK.emit('accesos'); },
    elegir: function (id) { elegido = id; pintar(); } };
  leer();
  setInterval(function () { if (!document.hidden) leer(); }, 5000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) leer(); });
})();
