// Notas en la página de la PC (/pc): el mismo tablero que se ve en la tablet, en grande, donde se agregan, escriben, mueven, giran y
// borran. Todo pasa sobre el papel; la barrita de la elegida lleva el color, el tamaño y borrar. Cada cambio se guarda solo.
// El dibujo y las medidas son los de nucleo/notas.js; los datos, los de la PC (server/modules/notas).
(function () {
  'use strict';
  var SK = window.SK, $ = SK.$, N = SK.notas;
  var CADA = 2000, ESPERA = 400, DESHACER = 6000, LADO = 800, FLECHA = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] };
  var COLORES = [['amarillo', SK.t('Amarillo')], ['rosa', SK.t('Rosa')], ['celeste', SK.t('Celeste')], ['verde', SK.t('Verde')], ['violeta', SK.t('Violeta')]], TAMANOS = [[SK.t('Chica'), 4], [SK.t('Mediana'), 6], [SK.t('Grande'), 9]];
  // notas: lo que se ve. v: la versión de la PC. sel: la elegida (id); ed: si se está escribiendo en ella. pend: las que falta guardar
  // ({ id: { t: temporizador, n: cuántos cambios lleva } }). antes: cómo estaba la nota al empezar a escribir. borrada: la última, para deshacer. foco: en qué tarea se escribe. t: lo que mide el tablero, como en la tablet; z: su escala.
  var O = { notas: [], v: null, sel: '', ed: false, pend: {}, borrada: null, antes: null, foco: '', t: N.DE_FABRICA, z: 1, arrastra: null };
  var cola = [], fallo = false;   // pedidos, de a uno para que lleguen en orden; fallo: ya se avisó que no se puede guardar
  var el = {}, reloj = 0, tBorrada = 0;

  function boton(clase, texto, fn) { var b = SK.texto('button', clase, texto); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }
  function nuevoId() { return (Date.now().toString(36) + Math.random().toString(36).slice(2)).slice(0, 16); }
  function buscar(id) { return O.notas.filter(function (n) { return n.id === id; })[0]; }
  function elegida() { return buscar(O.sel); }
  function vacia(n) { return n.k === 'imagen' ? !n.img : n.k === 'dibujo' ? !n.trazos.length : n.k === 'texto' ? !n.t.trim() : !n.items.some(function (m) { return m.t.trim(); }); }
  function copia(n) { return JSON.parse(JSON.stringify(n)); }
  function aLaVista() { return document.body.getAttribute('data-seccion') === 'notas' && !document.hidden; }

  // ---------- Datos ----------
  function pedir(ruta, cuerpo, fn) {
    cola.push({ ruta: ruta, cuerpo: cuerpo, fn: fn });
    if (cola.length === 1) seguirCola();
  }
  function seguirCola() {
    var p = cola[0], cuerpo = p.cuerpo;
    SK.lx(cuerpo ? 'POST' : 'GET', '/api/notas' + p.ruta, cuerpo, function (s, d) {
      cola.shift();
      if (s === 200) fallo = false;
      // Lo que no se guardó se vuelve a leer de la PC, salvo lo escrito, que se reintenta (enviar).
      else if (cuerpo) O.v = null;
      if (s !== 200 && cuerpo && !fallo) SK.pc.avisar(d && d.reason ? d.reason : s === 0 ? SK.t('Dockit no responde: fijate que esté abierto en la PC') : SK.t('No se pudo guardar el cambio'));
      if (s !== 200 && cuerpo) fallo = true;
      if (p.fn) p.fn(s, d);
      if (d && d.notas) tomar(d);
      if (cola.length) seguirCola();
    });
  }
  function leer() {
    clearTimeout(reloj);
    if (!aLaVista()) return;
    if (!cola.length) { Object.keys(O.pend).forEach(function (id) { if (!O.pend[id].t) enviar(id); }); if (!cola.length) pedir('', null); }
    reloj = setTimeout(leer, CADA);
  }
  // Lo que llega de la PC no pisa lo que falta guardar ni lo que se está moviendo o escribiendo: de esas, solo se toman las tildes.
  function tomar(d) {
    var antes = JSON.stringify(O.notas), l, tildes = false;
    if (cola.length || O.arrastra || d.v === O.v && !hayPendientes()) return;
    O.v = d.v;
    l = d.notas.map(function (n) {
      var mia = buscar(n.id), k;
      if (!mia) return copia(n);
      // Sobre la misma nota, que es la que usa lo ya dibujado.
      if (!O.pend[n.id] && !(O.ed && O.sel === n.id)) { for (k in n) mia[k] = copia(n[k]); return mia; }
      if (mia.items) mia.items.forEach(function (m) {
        var x = (n.items || []).filter(function (y) { return y.id === m.id; })[0];
        if (x && x.ok !== m.ok) { m.ok = x.ok; tildes = true; }
      });
      return mia;
    });
    O.notas.forEach(function (n) { if (!l.some(function (x) { return x.id === n.id; }) && (O.pend[n.id] || (n.id === O.sel && vacia(n)))) l.push(n); });   // todavía sin guardar
    O.notas = l;
    if (O.sel && !elegida()) { O.sel = ''; O.ed = false; }
    if (tildes || JSON.stringify(l) !== antes) dibujar(true);
  }
  function hayPendientes() { for (var k in O.pend) return true; return false; }
  // Guarda la nota un rato después del último cambio. Una vacía no se guarda.
  function guardar(n, ya) {
    var p = O.pend[n.id] || { n: 0 };
    if (buscar(n.id) !== n) return;   // se borró mientras tanto
    clearTimeout(p.t);
    if (vacia(n)) { delete O.pend[n.id]; return; }
    p.n++; O.pend[n.id] = p;
    p.t = setTimeout(function () { enviar(n.id); }, ya ? 0 : ESPERA);
  }
  function enviar(id) {
    var n = buscar(id), p = O.pend[id], van = p.n;
    clearTimeout(p.t); p.t = 0;
    if (!n) { delete O.pend[id]; return; }
    // Sigue pendiente hasta que la PC la guardó, o si dijo que no la va a aceptar; si falló por otra cosa, se reintenta (leer).
    pedir('', copia(n), function (s) { if (O.pend[id] === p && (s === 200 ? p.n === van : s >= 400 && s < 500)) delete O.pend[id]; });
  }
  function enviarTodo() { Object.keys(O.pend).forEach(enviar); }
  // Al cerrar la página no hay tiempo para ir de a uno: salen todos juntos.
  function alCerrar() {
    var l = cola.filter(function (p) { return p.cuerpo; });
    Object.keys(O.pend).forEach(function (id) { l.push({ ruta: '', cuerpo: buscar(id) }); });
    l.forEach(function (p) { SK.lx('POST', '/api/notas' + p.ruta, p.cuerpo); });
  }

  // ---------- Cambios ----------
  function arriba() { return O.notas.reduce(function (a, n) { return Math.max(a, n.z); }, 0) + 1; }
  function crear(k, en, img) {
    var n, p = { x: 0, y: 0 }, i = O.notas.length;
    soltar();
    if (O.notas.length >= N.MAX) { dibujar(); return SK.pc.avisar(SK.t('Entran hasta {0} notas: borrá alguna para agregar otra', N.MAX)); }
    if (!en) p = N.hueco(O.notas, k, 1, O.t);
    n = { id: nuevoId(), k: k, c: COLORES[i % 5][0], s: 1, x: p.x, y: p.y, g: [-4, 3, -2, 5][i % 4], z: arriba() };
    if (k === 'lista') n.items = [{ id: nuevoId(), t: '', ok: false }]; else if (k === 'dibujo') n.trazos = []; else n.t = '';
    if (img) n.img = img;
    if (en) N.poner(n, en.x, en.y, O.t);
    O.notas.push(n);
    O.sel = n.id; O.ed = true; O.antes = null; O.foco = k === 'lista' ? n.items[0].id : '';
    guardar(n, true); dibujar();
  }
  // ---------- Imágenes ----------
  function usarImagen(f, listo) { SK.pc.subirImagen(f, LADO, '/api/notas/imagen', function (img) { if (img) listo(img); }); }
  function agregarImagen(f, en) {
    usarImagen(f, function listo(img) { if (O.arrastra) setTimeout(function () { listo(img); }, 200); else crear('imagen', en, img); });   // no corta un trazo por la mitad
  }
  function buscarImagen(listo) {
    var i = SK.el('input');
    i.type = 'file'; i.accept = 'image/*';
    i.addEventListener('change', function () { if (i.files[0]) listo(i.files[0]); });
    i.click();
  }
  function cambiarImagen(n) {
    buscarImagen(function (f) { usarImagen(f, function (img) { n = buscar(n.id); if (n) { n.img = img; guardar(n, true); dibujar(); } }); });
  }
  function deArchivos(t) { return [].filter.call((t && t.files) || [], function (f) { return f.type.indexOf('image/') === 0; })[0]; }
  function sacarTrazo(n) {
    if (!n.trazos.length) return;
    if (!O.ed) escribir();   // así, si queda vacío, se borra y se puede deshacer
    n.trazos.pop();
    guardar(n); dibujar();
  }
  function cambiar(k, v) {
    var n = elegida(), p;
    if (!n) return;
    p = N.parte(n);
    n[k] = v;
    if (k === 's') N.ponerParte(n, p);   // contra un borde, sigue contra ese borde
    guardar(n, true); dibujar();
  }
  function elegir(id) {
    var n;
    if (O.sel === id) return;
    soltar();
    n = buscar(id); O.sel = id;
    if (n.z < arriba() - 1) { n.z = arriba(); guardar(n); }
  }
  function escribir(tarea) {
    var n = elegida();
    if (!n) return;
    if (!O.ed) O.antes = copia(n);
    O.ed = true; O.foco = n.k === 'lista' ? tarea || n.items[n.items.length - 1].id : '';
    dibujar();
  }
  // Deja de escribir. Las tareas vacías se sacan, y una nota que quedó vacía se borra.
  function terminar() {
    var n = elegida(), otras;
    if (!O.ed) return;
    O.ed = false; O.foco = '';
    if (!n) return;
    if (vacia(n)) { quitar(n); ofrecer(n); return; }
    if (n.k === 'lista') { otras = n.items.filter(function (m) { return m.t.trim(); }); if (otras.length !== n.items.length) n.items = otras; }
    if (O.pend[n.id]) enviar(n.id);
  }
  function soltar() { terminar(); O.sel = ''; }
  function quitar(n) {
    if (O.pend[n.id]) clearTimeout(O.pend[n.id].t);
    delete O.pend[n.id];
    O.notas = O.notas.filter(function (x) { return x !== n; });
    if (O.sel === n.id) { O.sel = ''; O.ed = false; }
    pedir('/borrar', { id: n.id });
  }
  // Deja deshacer el borrado. Si se borró después de vaciarla, vuelve como estaba antes de escribir; si nunca tuvo nada, no se ofrece.
  function ofrecer(n) {
    if (vacia(n)) n = O.antes && O.antes.id === n.id ? O.antes : null;
    if (!n) return;
    clearTimeout(tBorrada);
    O.borrada = n; tBorrada = setTimeout(function () { O.borrada = null; pie(); }, DESHACER);
  }
  function borrar() {
    var n = elegida();
    if (!n) return;
    quitar(n);
    ofrecer(n);
    dibujar();
    el.tablero.focus();
  }
  function deshacer() {
    var n = O.borrada;
    soltar();
    clearTimeout(tBorrada); O.borrada = null;
    if (O.notas.length >= N.MAX) { dibujar(); return SK.pc.avisar(SK.t('Entran hasta {0} notas: borrá alguna para agregar otra', N.MAX)); }
    O.notas.push(n); O.sel = n.id;
    guardar(n, true); dibujar();
  }
  function tildar(n, m) {
    m.ok = !m.ok;
    dibujar();
    if (!m.t.trim()) return;
    // Una tarea recién escrita puede no estar guardada: primero va la nota.
    if (O.pend[n.id]) enviar(n.id);
    pedir('/tilde', { nota: n.id, tarea: m.id, ok: m.ok });
  }
  function agregarTarea(n, despues) {
    var i = n.items.indexOf(despues), m = { id: nuevoId(), t: '', ok: false };
    if (n.items.length >= 30) return SK.pc.avisar(SK.t('Una lista tiene hasta {0} tareas', 30));
    n.items.splice(i < 0 ? n.items.length : i + 1, 0, m);
    if (!O.ed) O.antes = copia(n);
    if (el.barra.contains(document.activeElement)) el.tablero.focus();   // para que el cursor pase al renglón nuevo
    O.ed = true; O.foco = m.id;
    dibujar();
  }

  // ---------- Nota rápida: la abre la app de la PC con un atajo (app/NotaRapida.cs) ----------
  function pedirAtajo() { SK.lx('GET', '/api/notas/atajo', null, function (s, d) { if (s === 200 && d) verAtajo(d); }); }
  function verAtajo(d) {
    var l = d.teclas || [], mal = d.estado === 'ocupado' || d.estado === 'nohay' || d.estado === 'sinapp';
    O.atajo = d;
    clearTimeout(O.tAtajo);
    if (d.estado === 'preguntando') O.tAtajo = setTimeout(function () { if (aLaVista()) pedirAtajo(); }, 2000);
    el.rapida.textContent = !l.length ? SK.t('Sin atajo: elegí uno para usarla.') : d.estado === 'ocupado' ? SK.t('Otro programa ya usa este atajo: elegí otro.') : d.estado === 'nohay' ? SK.t('Este escritorio no deja que Dockit escuche atajos: en sus ajustes de teclado, asignale uno a la orden «dockit --nota».') : d.estado === 'preguntando' ? SK.t('Falta que lo aceptes en la ventana del sistema.') : d.estado === 'sinapp' ? SK.t('El atajo anda con la app de Dockit abierta.') : SK.t('Desde cualquier programa, sin abrir Dockit.');
    el.rapida.classList.toggle('ojo', mal && !!l.length);
    el.teclas.textContent = '';
    l.forEach(function (k) { el.teclas.appendChild(SK.texto('kbd', 'nt-tecla', SK.atajo([k]))); });
    el.cambiar.textContent = l.length ? SK.t('Cambiar') : SK.t('Elegir');
    el.cambiar.setAttribute('aria-label', l.length ? SK.t('Cambiar el atajo de la nota rápida') : SK.t('Elegir el atajo de la nota rápida'));
  }
  function cambiarAtajo() {
    var d = $('atajo'), sec, fila, g, simbolos, guardarlo;
    d.textContent = '';
    d.appendChild(SK.texto('h2', '', SK.t('Atajo de la nota rápida'))).id = 'at-titulo';
    sec = d.appendChild(SK.el('div', 'nt-atajo'));
    simbolos = SK.texto('p', 'nota', '');
    simbolos.setAttribute('role', 'status');
    function mandar(teclas) {
      guardarlo.disabled = true;
      SK.lx('POST', '/api/notas/atajo', { teclas: teclas }, function (s, r) {
        guardarlo.disabled = false;
        if (r && r.estado) verAtajo(r);
        if (s !== 200) return SK.pc.avisar(r && r.reason ? r.reason : SK.t('Dockit no responde: fijate que esté abierto en la PC'));
        d.close();
        SK.pc.avisar(teclas ? SK.t('La nota rápida se abre con {0}', SK.atajo(teclas)) : SK.t('La nota rápida quedó sin atajo'));
      });
    }
    // Dos modificadores como mínimo (server/teclas.js).
    g = SK.pc.grabador(sec, function (l, tecla) {
      var altGr = l.indexOf('ctrl') >= 0 && l.indexOf('alt') >= 0 && l.length === 3 && tecla && tecla.length === 1;
      simbolos.textContent = altGr ? SK.t('Ojo: en algunos teclados, Ctrl + Alt con una letra o un número escribe un símbolo, como la @. Con Shift es más raro.') : SK.t('Una tecla y al menos dos entre Ctrl, Alt, Shift y Win, para no pisar los atajos de otros programas.');
      if (guardarlo) guardarlo.disabled = !tecla || l.length < 3;
    });
    sec.appendChild(simbolos);
    fila = d.appendChild(SK.el('div', 'fila'));
    if (O.atajo && O.atajo.teclas) fila.appendChild(boton('boton izquierda', SK.t('Quitar'), function () { mandar(null); }));
    fila.appendChild(boton('boton', SK.t('Cancelar'), function () { d.close(); }));
    guardarlo = fila.appendChild(boton('boton principal', SK.t('Guardar'), function () { mandar(g.lista()); }));
    guardarlo.disabled = true;
    d.showModal();
    g.caja.focus();
  }

  // ---------- Página ----------
  function armar() {
    var s = $('notas'), izq = s.appendChild(SK.el('div', 'nt-izq')), g;
    izq.appendChild(SK.texto('p', 'nota nt-intro', SK.t('Lo que hacés sobre este tablero se ve igual en la tablet.')));
    izq.appendChild(SK.texto('h3', '', SK.t('Agregar')));
    g = izq.appendChild(SK.el('div', 'nt-agregar'));
    [['texto', SK.t('Texto'), 'texto'], ['lista', SK.t('Lista de tareas'), 'tareas'], ['imagen', SK.t('Imagen'), 'imagen'], ['dibujo', SK.t('Dibujo'), 'lapiz']].forEach(function (x) {
      var b = g.appendChild(boton('nt-ag', '', function () { if (x[0] === 'imagen') buscarImagen(agregarImagen); else crear(x[0]); }));
      b.appendChild(SK.el('span', 'org-ico', SK.icono(x[2], 20)));
      b.appendChild(SK.texto('span', '', x[1]));
    });
    izq.appendChild(SK.texto('p', 'nota nt-pegar', SK.t('También podés pegar una imagen con Ctrl+V o arrastrarla al tablero.')));
    g = izq.appendChild(SK.el('div', 'nt-rapida'));
    g.appendChild(SK.texto('b', '', SK.t('Nota rápida')));
    el.rapida = g.appendChild(SK.texto('p', 'nota', ''));
    g = g.appendChild(SK.el('div', 'nt-teclas'));
    el.teclas = g.appendChild(SK.el('span'));
    el.cambiar = g.appendChild(boton('tj-enlace', SK.t('Cambiar'), cambiarAtajo));

    el.tablero = s.appendChild(SK.el('div', 'nt-tablero'));
    el.tablero.tabIndex = -1;
    el.tablero.setAttribute('role', 'group');
    el.tablero.setAttribute('aria-label', SK.t('Tablero de notas'));
    el.hojas = el.tablero.appendChild(SK.el('div', 'nt-hojas'));
    el.barra = el.tablero.appendChild(SK.el('div', 'nt-barra'));
    el.barra.setAttribute('role', 'toolbar');
    el.barra.setAttribute('aria-label', SK.t('Nota elegida'));
    el.pie = el.tablero.appendChild(SK.el('div', 'nt-pie'));
    el.pie.setAttribute('role', 'status');
    el.tablero.addEventListener('pointerdown', function (e) { if (e.target === el.tablero || e.target === el.hojas) { soltar(); dibujar(); } });
    el.tablero.addEventListener('dblclick', function (e) {
      var r;
      if (e.target !== el.tablero && e.target !== el.hojas) return;
      r = el.hojas.getBoundingClientRect();
      crear('texto', { x: (e.clientX - r.left) / O.z - 84, y: (e.clientY - r.top) / O.z - 20 });
    });
    el.tablero.addEventListener('keydown', tecla);
    document.addEventListener('paste', function (e) {
      var f = aLaVista() && deArchivos(e.clipboardData);
      if (e.target.tagName === 'TEXTAREA' && e.clipboardData && e.clipboardData.getData('text/plain')) return;   // Excel y Word copian el texto y también una imagen
      if (f) { e.preventDefault(); agregarImagen(f); }
    });
    // En toda la sección: soltar un archivo afuera del tablero abriría el archivo en lugar de la página.
    window.addEventListener('dragover', function (e) { if (aLaVista()) e.preventDefault(); });
    window.addEventListener('drop', function (e) {
      var f, r;
      if (!aLaVista() || !e.dataTransfer || !e.dataTransfer.files.length) return;
      e.preventDefault();
      f = deArchivos(e.dataTransfer); r = el.hojas.getBoundingClientRect();
      if (!f) return SK.pc.avisar(SK.t('Dockit no puede abrir ese archivo como imagen'));
      agregarImagen(f, el.tablero.contains(e.target) ? { x: (e.clientX - r.left) / O.z - 90, y: (e.clientY - r.top) / O.z - 75 } : null);
    });
    if (window.ResizeObserver) new ResizeObserver(medir).observe(el.tablero);
    medir();
  }
  // El tablero entero, tan grande como entre; arriba queda lugar para la barrita y abajo para el pie; en uno angosto, a los costados, para el círculo de girar.
  function medir() {
    var w = el.tablero.clientWidth, h = el.tablero.clientHeight, angosto = w < 640, techo = angosto ? 28 : 68, z;
    if (!w) return;
    el.tablero.classList.toggle('angosto', angosto);
    z = Math.max(0.5, Math.min(2.1, (angosto ? w - 16 : w) / O.t.w, (h - techo - 68) / O.t.h));
    O.z = z;
    el.hojas.style.left = (w - O.t.w * z) / 2 + 'px';
    el.hojas.style.top = techo + Math.max(0, (h - techo - 68 - O.t.h * z) / 2) + 'px';
    el.hojas.style.width = O.t.w + 'px'; el.hojas.style.height = O.t.h + 'px';
    el.hojas.style.transform = 'scale(' + z + ')';
    el.hojas.style.setProperty('--mano', Math.max(1, 1.8 / z));   // el círculo para girar no se achica con el tablero
    ubicarBarra();
  }
  function tecla(e) {
    var n = elegida(), f = FLECHA[e.key], otra = !O.ed && e.target.classList.contains('pap') && e.target._id, p;
    if (O.arrastra) return;   // en medio de un trazo o de un arrastre
    if (otra && otra !== O.sel && (f || e.key === 'Delete')) { elegir(otra); n = elegida(); }
    if (!n) return;
    if (e.key === 'Escape') { if (O.ed) { terminar(); dibujar(); enfocar(n.id); } else { soltar(); dibujar(); } e.preventDefault(); return; }
    if (O.ed && n.k === 'dibujo' && (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); return sacarTrazo(n); }
    if ((O.ed && n.k !== 'dibujo') || !e.target.classList.contains('pap')) return;
    if (e.key === 'Delete') { e.preventDefault(); borrar(); }
    else if (f) { e.preventDefault(); p = N.lugar(n, O.t); N.poner(n, p.x + f[0], p.y + f[1], O.t); guardar(n); dibujar(); }
  }
  function enfocar(id) { [].forEach.call(el.hojas.children, function (h) { if (h._id === id) h.focus(); }); }

  // ---------- Dibujo ----------
  // desdePC: llegó algo mientras se escribe. La hoja en la que se escribe queda como está, para no cortar la escritura.
  function dibujar(desdePC) {
    var viva = desdePC && O.ed && suya(O.sel), lista = el.hojas.querySelector('.nt-lista'), alto = lista ? lista.scrollTop : 0;
    var activo = document.activeElement, foco = activo && el.hojas.contains(activo) && activo.classList.contains('pap') ? activo._id : '';
    // Mientras se escribe, el campo con el cursor no se vuelve a crear salvo que cambie de tarea: se guarda dónde estaba.
    var campo = activo && el.hojas.contains(activo) && activo.tagName === 'TEXTAREA' ? { k: activo._tarea || '', de: activo.selectionStart, a: activo.selectionEnd } : null;
    if (viva) {
      [].slice.call(el.hojas.children).forEach(function (h) { if (h !== viva) el.hojas.removeChild(h); });
      O.notas.forEach(function (n) { if (n.id !== O.sel) el.hojas.appendChild(hoja(n)); });
      if (viva._tildes) viva._tildes();
      pie();
      return;
    }
    el.hojas.textContent = '';
    O.notas.forEach(function (n) { el.hojas.appendChild(hoja(n)); });
    lista = el.hojas.querySelector('.nt-lista');
    if (lista) lista.scrollTop = alto;
    if (O.ed && !el.barra.contains(activo)) {
      [].forEach.call(el.hojas.querySelectorAll('textarea'), function (t) {
        if ((t._tarea || '') !== O.foco) return;
        t.focus({ preventScroll: true });
        if (campo && campo.k === O.foco) t.setSelectionRange(campo.de, campo.a); else t.setSelectionRange(t.value.length, t.value.length);
        if (lista) lista.scrollTop = Math.max(Math.min(lista.scrollTop, t.parentNode.offsetTop), t.parentNode.offsetTop + t.parentNode.offsetHeight - lista.clientHeight);
      });
      if (elegida().k === 'dibujo') enfocar(O.sel);   // para Esc y Ctrl+Z
    } else if (foco) enfocar(foco);
    barra();
    pie();
  }
  function nombre(n) { if (n.k === 'imagen' && !n.t) return SK.t('Imagen'); if (n.k === 'dibujo') return SK.t('Dibujo'); return SK.t('Nota: {0}', n.k !== 'lista' ? n.t : n.items.map(function (m) { return m.t; }).join(', ')); }
  function hoja(n) {
    var h = N.hoja(n, O.t), si = O.sel === n.id, c;
    h._id = n.id;
    h.tabIndex = 0;
    if (si) { h.classList.add('elegida'); h.appendChild(mano(n, h)); }
    if (si && O.ed && (n.k === 'imagen' || n.k === 'dibujo')) (n.k === 'imagen' ? editarImagen : editarDibujo)(n, h);
    else if (si && O.ed) h.appendChild(n.k === 'texto' ? editarTexto(n) : editarLista(n, h));
    else {
      c = N.cuerpo(n, N.caja(n), null);
      h.appendChild(c);
      h.setAttribute('role', 'button');
      h.setAttribute('aria-label', nombre(n));
    }
    h.addEventListener('keydown', function (e) { if (e.target === h && e.key === 'Enter') { e.preventDefault(); elegir(n.id); escribir(); } });
    mover(h, n);
    return h;
  }
  // Arrastrar mueve; un toque sin mover elige la nota y deja escribir. Al elegirla se vuelve a dibujar: el gesto sigue en la página.
  function mover(h, n) {
    h.addEventListener('pointerdown', function (e) {
      var l = N.lugar(n, O.t), x = e.clientX, y = e.clientY, movio = false, tarea;
      if (e.button || /^(TEXTAREA|BUTTON)$/.test(e.target.tagName) || O.arrastra) return;
      e.preventDefault();
      tarea = [].indexOf.call(h.querySelectorAll('.pap-tarea'), e.target.closest('.pap-tarea'));
      tarea = tarea >= 0 ? N.ajustar(n, N.caja(n), N.medir).items[tarea] : null;
      if (O.sel !== n.id) { elegir(n.id); dibujar(); }
      if (!buscar(n.id)) return;
      seguir(function (f) {
        var p, dx = (f.clientX - x) / O.z, dy = (f.clientY - y) / O.z, a;
        if (!movio && Math.abs(dx) + Math.abs(dy) < 3) return;
        movio = true;
        N.poner(n, l.x + dx, l.y + dy, O.t);
        p = N.lugar(n, O.t);
        a = suya(n.id);
        if (a) { a.style.left = p.x + 'px'; a.style.top = p.y + 'px'; }
        bordes(n);
        ubicarBarra();
      }, function (f) {
        bordes(null);
        if (movio) { if (!O.ed) enfocar(n.id); return guardar(n, true); }
        if (f.type === 'pointerup' && !O.ed && n.k !== 'dibujo') escribir(tarea && tarea.id);
      });
    });
  }
  // Una línea en cada borde del tablero al que llegó la que se arrastra; sin n, ninguna.
  function bordes(n) {
    var l = n && N.lugar(n, O.t), p = n && N.parte(n), g = 2 / O.z;
    function linea(si, x, y, w, h) {
      var b = si && el.hojas.appendChild(SK.el('i', 'nt-borde'));
      if (b) { b.style.left = x + 'px'; b.style.top = y + 'px'; b.style.width = w + 'px'; b.style.height = h + 'px'; }
    }
    [].forEach.call(el.hojas.querySelectorAll('.nt-borde'), function (b) { el.hojas.removeChild(b); });
    if (!n) return;
    linea(p.x === 0, 0, l.y, g, l.h); linea(p.x === 1, O.t.w - g, l.y, g, l.h);
    linea(p.y === 0, l.x, 0, l.w, g); linea(p.y === 1, l.x, O.t.h - g, l.w, g);
  }
  function suya(id) { return [].filter.call(el.hojas.children, function (h) { return h._id === id; })[0]; }
  // Sigue el puntero hasta que se suelta, aunque se vuelva a dibujar la nota.
  function seguir(mueve, fin) {
    function soltarlo(e) {
      window.removeEventListener('pointermove', mueve); window.removeEventListener('pointerup', soltarlo); window.removeEventListener('pointercancel', soltarlo);
      O.arrastra = null;
      fin(e);
    }
    O.arrastra = true;
    window.addEventListener('pointermove', mueve); window.addEventListener('pointerup', soltarlo); window.addEventListener('pointercancel', soltarlo);
  }
  function mano(n, h) {
    var m = SK.el('div', 'nt-mano', SK.icono('reiniciar', 12));
    m.title = SK.t('Arrastrá para girar');
    m.addEventListener('pointerdown', function (e) {
      var r = h.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, de = n.g;
      function angulo(f) { return Math.atan2(f.clientY - y, f.clientX - x) * 180 / Math.PI; }
      var a = angulo(e);
      e.preventDefault(); e.stopPropagation();
      seguir(function (f) {
        var d = (angulo(f) - a + 540) % 360 - 180, p;
        n.g = Math.round(SK.limitar(de + d, -N.GIRO, N.GIRO));
        h.style.transform = 'rotate(' + n.g + 'deg)';
        p = N.lugar(n, O.t);   // contra un borde, se corre lo justo para no salirse
        h.style.left = p.x + 'px'; h.style.top = p.y + 'px';
        ubicarBarra();
      }, function () { guardar(n, true); });
    });
    return m;
  }
  function area(etiqueta, valor, max) {
    var t = SK.el('textarea', 'nt-campo');
    t.setAttribute('aria-label', etiqueta); t.placeholder = etiqueta; t.maxLength = max; t.spellcheck = false; t.value = valor; t.rows = 1;
    return t;
  }
  function editarTexto(n) {
    var c = N.caja(n), t = area(SK.t('Escribí…'), n.t, 500);
    function letra() { var a = N.ajustar(n, c, N.medir); t.style.fontSize = a.fs + 'px'; t.style.lineHeight = a.lh + 'px'; }
    t.className += ' pap-texto';
    t.style.width = c.w + 'px'; t.style.height = c.h + 'px';
    t.addEventListener('input', function () { n.t = t.value; letra(); guardar(n); });
    letra();
    return t;
  }
  function editarImagen(n, h) {
    var c = h.appendChild(N.cuerpo(n)), t = area(SK.t('Texto (opcional)'), n.t, 80);
    c.replaceChild(t, c.lastChild);
    t.className += ' pap-epigrafe';
    t.addEventListener('input', function () { n.t = t.value.replace(/\s*\n\s*/g, ' '); if (n.t !== t.value) t.value = n.t; guardar(n); });
    t.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); terminar(); dibujar(); enfocar(n.id); } });
  }
  // Toda la hoja es para dibujar; para moverla se apaga «Dibujar» en la barrita.
  function editarDibujo(n, h) {
    var svg = h.appendChild(N.dibujo(n)).firstChild, zona = h.appendChild(SK.el('div', 'nt-lienzo'));
    zona.addEventListener('pointerdown', function (e) {
      var r = h.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, a = -n.g * Math.PI / 180, m = N.medidas(n), t, ult, camino, lleno = false;
      function en(f) {
        var x = (f.clientX - cx) / O.z, y = (f.clientY - cy) / O.z;
        return N.punto(x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), m.w, m.h);
      }
      if (e.button || O.arrastra) return;
      e.preventDefault(); e.stopPropagation();
      if (n.trazos.join('').length > N.TRAZOS - 200) return SK.pc.avisar(SK.t('No entran más trazos en este dibujo'));
      ult = en(e); t = ult.join(' ');
      camino = svg.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'path'));
      camino.setAttribute('d', N.curva(t));
      enfocar(n.id);
      seguir(function (f) {
        var l = f.getCoalescedEvents ? f.getCoalescedEvents() : [];   // los movimientos rápidos, que el navegador junta en uno
        (l.length ? l : [f]).forEach(function (g) {
          var p = en(g);
          if (lleno || Math.abs(p[0] - ult[0]) + Math.abs(p[1] - ult[1]) < 8) return;   // sin puntos de más
          if (n.trazos.join('').length + t.length > N.TRAZOS - 20) { lleno = true; return; }
          ult = p; t += ' ' + p.join(' ');
        });
        camino.setAttribute('d', N.curva(t));
      }, function () { n.trazos.push(t); guardar(n); });
    });
  }
  // En orden y con todas las tareas: si no entran, se desplaza.
  function editarLista(n, h) {
    var c = N.caja(n), p = SK.el('div', 'pap-lista nt-lista'), filas = [];
    p.style.width = c.w + 'px'; p.style.height = c.h + 'px';
    function letra() {
      var a = N.ajustar(n, c, N.medir);
      p.style.fontSize = a.fs + 'px'; p.style.lineHeight = a.lh + 'px';
      filas.forEach(function (f) { f.t.style.height = N.renglones(f.m.t || ' ', c.w - a.fs * 1.5, a.fs, N.medir) * a.lh + 'px'; });
    }
    n.items.forEach(function (m, i) {
      var f = p.appendChild(SK.el('div', 'pap-tarea')), b = f.appendChild(boton('nt-tilde', '', function () { tildar(n, m); })), t = f.appendChild(area(SK.t('Tarea'), m.t, 120));
      f.style.minHeight = c.fila + 'px';
      b.setAttribute('role', 'checkbox'); b.setAttribute('aria-label', SK.t('Hecha'));
      t._tarea = m.id;
      t.addEventListener('focus', function () { O.foco = m.id; });
      t.addEventListener('input', function () {
        var v = t.value.replace(/\s*\n\s*/g, ' ');
        if (v !== t.value) t.value = v;
        m.t = v; letra(); guardar(n);
      });
      t.addEventListener('keydown', function (e) {
        if (e.isComposing) return;
        if (e.key === 'Enter') { e.preventDefault(); if (m.t.trim()) agregarTarea(n, m); }
        if (e.key === 'Backspace' && !t.value && n.items.length > 1) {
          e.preventDefault();
          n.items.splice(i, 1);
          O.foco = n.items[Math.max(0, i - 1)].id;
          guardar(n); dibujar();
        }
      });
      filas.push({ m: m, t: t, f: f, b: b });
    });
    h._tildes = function () {
      filas.forEach(function (x) {
        x.f.classList.toggle('hecha', x.m.ok);
        x.b.innerHTML = N.casilla(x.m.ok, N.COLORES[n.c]);
        x.b.setAttribute('aria-checked', x.m.ok ? 'true' : 'false');
      });
    };
    h._tildes();
    letra();
    return p;
  }

  function barra() {
    var n = elegida(), b = el.barra, foco = b.contains(document.activeElement) ? document.activeElement.getAttribute('data-clave') : '';
    b.hidden = !n;
    b.textContent = '';
    if (!n) return;
    function sumar(clave, texto, html, si, fn) {
      var x = b.appendChild(boton('', '', fn));
      x.innerHTML = html;
      x.setAttribute('data-clave', clave); x.setAttribute('aria-label', texto); x.title = texto;
      if (si !== null) x.setAttribute('aria-pressed', si ? 'true' : 'false');
      // Con el mouse el cursor se queda en la nota; con el teclado se llega con Tab.
      x.addEventListener('pointerdown', function (e) { e.preventDefault(); });
      return x;
    }
    COLORES.forEach(function (c) {
      var x = sumar('c-' + c[0], c[1], '<i>' + (n.c === c[0] ? SK.icono('tilde', 18) : '') + '</i>', n.c === c[0], function () { cambiar('c', c[0]); });
      x.className = 'nt-color'; x.firstChild.style.background = N.COLORES[c[0]][0]; x.firstChild.style.color = N.COLORES[c[0]][2];
    });
    b.appendChild(SK.el('u'));
    TAMANOS.forEach(function (t, i) {
      sumar('t-' + i, t[0], '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><rect x="' + (12 - t[1]) + '" y="' + (12 - t[1]) + '" width="' + t[1] * 2 + '" height="' + t[1] * 2 + '"/></svg>', n.s === i, function () { cambiar('s', i); });
    });
    b.appendChild(SK.el('u'));
    if (n.k === 'lista') {
      sumar('tarea', SK.t('Agregar tarea'), SK.icono('agregar', 18), null, function () { agregarTarea(n); }).appendChild(SK.texto('span', '', SK.t('Tarea')));
      b.lastChild.className = 'nt-tarea';
      b.appendChild(SK.el('u'));
    }
    if (n.k === 'imagen') {
      sumar('imagen', SK.t('Cambiar imagen'), SK.icono('imagen', 18), null, function () { cambiarImagen(n); }).appendChild(SK.texto('span', '', SK.t('Cambiar imagen')));
      b.lastChild.className = 'nt-tarea';
      b.appendChild(SK.el('u'));
    }
    if (n.k === 'dibujo') {
      sumar('dibujar', SK.t('Dibujar'), SK.icono('lapiz', 18), O.ed, function () { if (O.ed) { terminar(); dibujar(); } else escribir(); }).appendChild(SK.texto('span', '', SK.t('Dibujar')));
      b.lastChild.className = 'nt-tarea';
      sumar('trazo', SK.t('Sacar el último trazo'), SK.icono('atras', 20), null, function () { sacarTrazo(n); });
      b.appendChild(SK.el('u'));
    }
    sumar('borrar', SK.t('Borrar nota (Supr)'), SK.icono('papelera', 22), null, borrar).className = 'nt-borrar';
    if (foco) [].forEach.call(b.children, function (x) { if (x.getAttribute('data-clave') === foco) x.focus(); });
    ubicarBarra();
  }
  // Arriba de la elegida, sin salirse; en una ventana angosta va fija al pie (pc.css).
  function ubicarBarra() {
    var n = elegida(), l, w, mitad;
    if (!n) return;
    l = N.lugar(n, O.t); w = el.tablero.clientWidth; mitad = el.barra.offsetWidth / 2 + 8;
    el.barra.style.left = SK.limitar(el.hojas.offsetLeft + (l.x + l.w / 2) * O.z, mitad, Math.max(mitad, w - mitad)) + 'px';
    el.barra.style.top = Math.max(8, el.hojas.offsetTop + l.y * O.z - 82) + 'px';
  }
  function pie() {
    var p = el.pie, clave = O.borrada ? O.borrada.id : O.notas.length ? 'ayuda' : 'vacio', c;
    if (p._clave === clave) return;
    p._clave = clave;
    p.textContent = '';
    p.className = 'nt-pie' + (O.borrada ? ' borrada' : '');
    if (!O.borrada) { p.appendChild(SK.texto('p', 'nota', O.notas.length ? SK.t('Tocá una nota para escribir en ella y arrastrala para moverla. Doble clic en un lugar vacío: nota nueva.') : SK.t('Todavía no hay notas. Agregá una con los botones o con doble clic en el tablero.'))); return; }
    c = p.appendChild(SK.el('div', 'nt-deshacer'));
    c.appendChild(SK.texto('span', '', SK.t('Nota borrada')));
    c.appendChild(boton('boton principal', SK.t('Deshacer'), deshacer));
  }

  // El tablero mide lo que el widget en la tablet, con las barras que tenga (pc-personalizacion.js lo avisa en cada cambio).
  SK.medidaNotas = function (i) {
    var d = SK.cuadricula.de(i, []), x = SK.cuadricula.donde(d, 'notas'), c = x && x.z === 'a' ? SK.cuadricula.vista(d, i.ocultar.tablet).notas : N.DE_FABRICA;
    if (c.w === O.t.w && c.h === O.t.h) return;
    O.t = { w: c.w, h: c.h };
    medir(); dibujar();
  };

  // ---------- Entrar y salir de la sección ----------
  function entrar() {
    if (!aLaVista()) { clearTimeout(reloj); if (O.sel) { soltar(); dibujar(); } enviarTodo(); return; }
    medir();
    pedirAtajo();
    leer();
  }
  armar();
  dibujar();
  N.conLetra(function () { if (!O.ed) dibujar(); });
  window.addEventListener('hashchange', entrar);
  window.addEventListener('pagehide', alCerrar);
  document.addEventListener('visibilitychange', function () { if (document.hidden) { clearTimeout(reloj); enviarTodo(); } else if (location.hash === '#notas') entrar(); });
  entrar();
})();
