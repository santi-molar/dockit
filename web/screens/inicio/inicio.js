// Inicio: accesos, reloj, clima y PC, y dónde va cada widget.
// Accesos (/api/apps), clima cada 10 min y estado de la PC cada 3 s.
// Son widgets y accesos sueltos en una cuadrícula que se organiza desde la PC: nucleo/cuadricula.js dice dónde va cada uno y
// colocar() los ubica. En el celular son dos páginas, que se pasan deslizando o tocando Inicio, y sus medidas están en celular.css.
// Nada se consulta con la página oculta, en suspensión, fuera de Inicio o con el pomodoro o una foto en pantalla completa.
(function () {
  'use strict';
  var SK = window.SK, E = SK.estado;

  function leer(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function guardar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin espacio: no pasa nada */ } }

  SK.pantalla('inicio', { titulo: SK.t('Inicio'), clase: 'inicio', crear: crear, mostrar: mostrar, ocultar: ocultar });

  var I = { visible: false, pt: 0, ct: 0, at: 0, firma: null, abriendo: {}, pc: null, seq: 0, gris: 0, dos: false };   // dos: la segunda página del celular
  var el = {};

  function crear(raiz) {
    el.raiz = raiz;
    raiz.addEventListener('contextmenu', function (e) { e.preventDefault(); });   // mantener presionado un ícono no abre el menú del navegador
    if (SK.movil) crearPaginas();
    SK.wgReloj.crear(caja('reloj'));
    crearClima(caja('clima'));
    SK.wgPc.crear(caja('pc'));
    SK.pomodoro.crear(caja('pomodoro')); SK.wgSpotify.crear(caja('spotify')); SK.wgClaude.crear(caja('claude')); SK.wgUso.crear(caja('uso')); SK.wgNotas.crear(caja('notas')); SK.wgMate.crear(caja('mate')); SK.wgBateria.crear(caja('bateria')); SK.wgFotos.crear(caja('fotos'));
    colocar();
    pintarAccesos(leer('sk.accesos') || []);
    var c = leer('sk.clima');
    if (c && c.ok) pintarClima(c);
    SK.on('suspension', reanudar);
    SK.on('pleno', function () { reanudar(); latir(); });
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
    var activo = SK.widgets.visible();
    clearTimeout(I.pt); clearTimeout(I.ct); I.pt = I.ct = 0;
    if (!activo) return;
    if (I.pc) I.pt = setTimeout(estadoPc, SK.ENTRADA); else estadoPc();   // con datos a la vista, después de la animación
    if (Date.now() - (I.climaAt || 0) > 600000) cargarClima(); else I.ct = setTimeout(cargarClima, 600000 - (Date.now() - I.climaAt));
  }

  // ---------- Accesos ----------
  // Cada uno va suelto en su casillero, de su color. Cuáles van y dónde se elige en la PC.
  function pintarAccesos(l) { I.lista = l; colocar(); }
  function icono(b, a) {
    var ico = b.appendChild(SK.el('span', 'acceso-ico' + (a.propio ? ' propio' : a.entero ? ' entero' : ''))), img;
    if (a.icon) {
      img = ico.appendChild(SK.el('img'));
      img.alt = '';
      img.addEventListener('error', inicial);
      if (a.falta) img.addEventListener('load', colorListo);   // el automático se está generando
      img.src = a.icon;
    } else if (a.glifo) ico.innerHTML = SK.icono(a.glifo, 44);   // acción de Windows o atajo de teclado
    else ico.appendChild(SK.texto('i', 'acceso-inicial', (a.name || '?').charAt(0).toUpperCase()));
  }
  function acceso(a) {
    var b = SK.el('button', 'btn directo');
    b.setAttribute('aria-label', SK.t('Abrir {0}', a.name));
    b._nombre = a.name;
    if (!a.propio && a.color) b.style.background = a.color;
    icono(b, a);
    b.addEventListener('click', abrir.bind(null, a));
    return b;
  }
  // Solo se rehace el que cambió. pag: la página a la vista, en el celular.
  function ubicarAccesos(pag) {
    var antes = I.sueltos || {}, id, c;
    I.sueltos = {};
    (I.lista || []).forEach(function (a) {
      var id = 'a:' + a.id, de, x;
      if (!(id in V)) return;
      de = JSON.stringify(a);
      x = I.sueltos[id] = antes[id] && antes[id].de === de ? antes[id] : { de: de, b: el.raiz.appendChild(acceso(a)) };
      c = V[id];
      x.b.classList.toggle('tapado', !c || (SK.movil && c.p !== pag));
      if (!c) return;
      ubicar(x.b, c);
      if (SK.movil) x.b.style.setProperty('--ico', Math.round(Math.min(c.w, c.h) * .6) + 'px');
    });
    for (id in antes) if (I.sueltos[id] !== antes[id]) el.raiz.removeChild(antes[id].b);
  }
  function inicial() {
    var ico = this.parentNode, b = ico && ico.parentNode;
    if (!b) return;
    ico.classList.remove('propio');
    ico.textContent = '';
    ico.appendChild(SK.texto('i', 'acceso-inicial', (b._nombre || '?').charAt(0).toUpperCase()));
  }
  // El color dominante se calcula junto con el ícono: cuando llega uno que faltaba, se relee la lista. Después de
  // actualizar pueden faltar varios, que terminan de a uno: los que llegan juntos comparten la lectura.
  function colorListo() {
    clearTimeout(I.tIcono);
    I.tIcono = setTimeout(cargarAccesos, 2000);
  }
  function cargarAccesos() {
    SK.lx('GET', '/api/apps', null, function (s, d) {
      if (s !== 200 || !d || !d.apps || typeof d.apps.length !== 'number') return;   // quedan los que ya están
      I.at = Date.now(); I.version = d.v;
      var f = JSON.stringify(d.apps);
      if (f === I.firma) return;
      I.firma = f;
      guardar('sk.accesos', d.apps);
      pintarAccesos(d.apps);
    });
  }
  // Abre la app en la PC; si ya está abierta no se abre otra vez. El de Spotify con Spotify abierto lleva a la
  // pantalla de Spotify (GUIA-ESTILO.md §6), y el de Discord con Discord abierto muestra su widget.
  function esSpotify(a) { return a.id === 'spotify' || /spotify|spotifast/i.test(a.name); }   // Spotifast: otro cliente de Spotify
  function abrir(a) {
    if (a.accion === 'control') return SK.ir('control');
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
        if (d.already && SK.lugares.esDiscord(a) && SK.pref.discord() && SK.discord.abrir()) return;
        if (a.type === 'teclas') return SK.toast(SK.t('Se apretó {0} en la PC', SK.atajo(a.teclas)));
        if (a.type === 'accion') return SK.toast(SK.t('{0} · listo en la PC', a.name));
        return SK.toast(SK.t(d.already ? '{0} ya está abierto en la PC' : 'Abriendo {0} en la PC', a.name));
      }
      SK.toast(s === 404 && d && d.reason ? d.reason : s === 503 ? SK.t('Esta PC no puede abrir aplicaciones desde acá') :
        s === 0 ? SK.msg(0) : d && d.reason ? d.reason : SK.t('No se pudo abrir {0}', a.name));
    });
  }

  // ---------- Widgets (GUIA-ESTILO.md §13) ----------
  // Los paneles se ven solo al usarlos: SK.widgets.poner(nombre, el) / quitar(nombre). Discord, donde se eligió en la PC o donde menos
  // moleste (cuadricula.js, panel); el de la PC y el de la batería, sobre lugares libres si los hay (panelDe). Lo que tapan vuelve al cerrarlos.
  // En el celular, Discord completo ('columna') tapa todo el contenido.
  var W = [], C = {}, V = {};   // W: el panel abierto, uno solo; C: cajas de los widgets de Inicio; V: la última vista de cuadricula.js
  function caja(id) { return C[id] || (C[id] = el.raiz.appendChild(SK.el('div', 'wg wg-' + id))); }
  function ubicar(n, c) {
    n.style.left = c.x + 'px'; n.style.top = c.y + 'px';
    n.style.width = c.w + 'px'; n.style.height = c.h + 'px';
  }
  // El widget del panel abierto (wgPc, wgBateria), o null si no hay o es el de Discord.
  function suyo() { return W.length ? { pc: SK.wgPc, bateria: SK.wgBateria }[W[0].nombre] || null : null; }
  // Si se pasó de página, se lo sacó de Inicio o ya no lo lleva (la PC en 2 × 2), se cierra.
  function sinWidget(l) { var x = SK.cuadricula.donde(l, W[0].nombre); return !x || !suyo().conPanel(x); }
  function colocar() {
    var Q = SK.cuadricula, i, l, o, id, c, d, m, panel = null, pag, de;
    if (!el.raiz) return;
    i = SK.interfaz();
    o = SK.pref.ocultas();
    I.ancho = SK.raiz().offsetWidth;
    de = suyo();
    if (SK.movil) {
      l = Q.deCelular(i, I.lista || []);
      pag = pagina(l);
      if (de && sinWidget(l.p[pag])) return de.cerrar();
      if (de) { panel = Q.panelDe(W[0].nombre, l.p[pag], I.lista || [], Q.CEL); m = Q.medidasCelular(o, SK.raiz().offsetWidth, Q.CEL); }
      d = W.length && !de && pag >= 0 ? Q.abre(i, true, l.grande, pag) : null;
      if (d) { panel = Q.panel(l.p[pag], I.lista || [], d); m = Q.medidasCelular(o, SK.raiz().offsetWidth, d.q); }
      V = Q.vistaCelular(l, o, SK.raiz().offsetWidth, panel, pag);
      el.raiz.classList.toggle('angosto', SK.raiz().offsetWidth < 740);
    } else {
      l = Q.de(i, I.lista || []);
      if (de && sinWidget(l)) return de.cerrar();
      if (W.length) { panel = de ? Q.panelDe(W[0].nombre, l, I.lista || []) : Q.panel(l, I.lista || [], Q.abre(i)); m = Q.medidas(o); }
      el.raiz.classList.toggle('ancha', o.lateral);
      el.raiz.classList.toggle('alta', o.musica);
      V = Q.vista(l, o, panel);
    }
    for (id in C) {
      c = V[id];
      C[id].classList.toggle('oculto', !(id in V));
      C[id].classList.toggle('tapado', c === null || (SK.movil && !!c && c.p !== pag));
      if (!c) continue;
      ubicar(C[id], c);
      // En el celular todos usan la versión media, menos el clima; los de 2 × 2, además, dejan lo principal (chico).
      C[id].classList.toggle('medio', c.z === 'm' || (SK.movil && id !== 'clima'));
      C[id].classList.toggle('chico', SK.movil && c.z === 'm');
      C[id].classList.toggle('una-fila', c.z === 'f');
      if (id === 'reloj') SK.wgReloj.poner(c);
      if (id === 'mate') SK.wgMate.poner(c);
      if (id === 'pc') SK.wgPc.poner(c);
      if (id === 'bateria') SK.wgBateria.poner(c);
      if (id === 'fotos') SK.wgFotos.poner(c);
      if (id === 'claude') SK.wgClaude.poner(c);
      if (id === 'uso') SK.wgUso.poner(c);
    }
    ubicarAccesos(pag);
    W.forEach(function (x) {
      x.el.classList.toggle('widget-columna', !panel);
      x.el.classList.toggle('una-fila', !!panel && panel.t[0] === 1);
      if (panel) ubicar(x.el, Q.en(m, panel.f, panel.c, panel.t)); else x.el.removeAttribute('style');
    });
    latir();
  }
  // Los pusieron, los sacaron, o algo los tapó o los destapó.
  function latir() {
    SK.pomodoro.latir(); SK.wgSpotify.latir(); SK.wgClaude.latir(); SK.wgUso.latir(); SK.wgNotas.latir(); SK.wgMate.latir(); SK.wgPc.latir(); SK.wgBateria.latir(); SK.wgFotos.latir(); SK.discord.latir();
  }
  // ---------- Páginas, en el celular ----------
  function crearPaginas() {
    var x, y, t = 0;
    // El aviso llega varias veces al abrir y al girar, casi siempre sin cambios. De la pantalla, acá solo importa el ancho: el alto es fijo.
    SK.on('formato', function () { if (SK.raiz().offsetWidth !== I.ancho) colocar(); });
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
  // La página a la vista, de { grande, p }: con Discord en pantalla entera, ninguna (-1). Una vacía no se ve; la primera sí,
  // mientras no llegue la lista de accesos.
  function pagina(d) {
    var todo = W.length && !suyo() && !SK.cuadricula.abre(SK.interfaz(), true, d.grande, 0), hay = d.p.map(function (l, n) {
      return (!n && !I.at && !(I.lista || []).length) || l.some(function (x) { return !SK.cuadricula.esAcceso(x.id) || I.lista.some(function (a) { return 'a:' + a.id === x.id; }); });
    });
    if (!hay[0] || !hay[1]) I.dos = false;
    el.raiz.classList.toggle('dos', I.dos);
    el.puntos.classList.toggle('oculto', !hay[0] || !hay[1] || !!todo);
    return todo ? -1 : I.dos || !hay[0] ? 1 : 0;
  }
  // Pasa a la otra página. Con Discord en pantalla entera no hace nada.
  SK.paginaInicio = function () {
    if (!el.puntos || el.puntos.classList.contains('oculto')) return;
    I.dos = !I.dos;
    colocar();
    SK.animar(el.raiz, 'entra', SK.MS.lento);
  };
  SK.widgets = {
    poner: function (nombre, w) {
      var i;
      if (!el.raiz) return;
      for (i = 0; i < W.length; i++) if (W[i].nombre === nombre) return;   // ya está
      if (W.length) { (suyo() || SK.discord).cerrar(); }   // uno solo a la vez
      W.push({ nombre: nombre, el: w });
      w.classList.add('widget');
      if (w.parentNode !== el.raiz) el.raiz.appendChild(w);
      colocar();
    },
    quitar: function (nombre) {
      var antes = W.length;
      W = W.filter(function (x) {
        if (x.nombre !== nombre) return true;
        if (x.el.parentNode) x.el.parentNode.removeChild(x.el);
        if (nombre === 'pc') SK.wgPc.cerrado(); else if (nombre === 'bateria') SK.wgBateria.cerrado();
        return false;
      });
      if (W.length !== antes) colocar();
    },
    visible: function () { return I.visible && !document.hidden && !E.suspendido && !E.pleno; }   // pleno: el pomodoro o una foto tapan todo
  };

  // ---------- Clima ----------
  // Una pieza: arriba, lo de ahora en su color, y abajo, 7 barras. En 2 × 2, solo lo de ahora (en la tablet, con 3 horas).
  function crearClima(raiz) {
    var c, x;
    raiz.classList.add('tarjeta');
    c = el.clima = raiz.appendChild(SK.el('div', 'cl-ahora'));
    el.climaIco = c.appendChild(SK.el('div', 'cl-forma'));
    el.temp = c.appendChild(SK.texto('div', 'cl-temp', '--°'));
    x = c.appendChild(SK.el('div', 'cl-textos'));
    el.frase = x.appendChild(SK.texto('div', 'cl-frase', SK.t('Cargando el clima…')));
    el.desc = x.appendChild(SK.el('div', 'cl-texto'));
    el.detalle = x.appendChild(SK.el('div', 'cl-detalle'));
    el.corto = x.appendChild(SK.el('div', 'cl-corto'));
    el.tres = c.appendChild(SK.el('div', 'cl-tres'));
    el.barras = raiz.appendChild(SK.el('div', 'cl-barras'));
  }
  // Devuelve si los datos alcanzan para mostrarse.
  function pintarClima(d) {
    var v = SK.climaDatos.vista(d);
    var f = JSON.stringify(v);
    if (!v) { sinClima(); return false; }
    if (f === I.climaFirma) return true;   // el DOM se toca solo si cambió algo
    I.climaFirma = f;
    el.clima.className = 'cl-ahora cl-' + v.familia;
    el.climaIco.innerHTML = SK.formaClima(v.familia, 104);
    el.temp.textContent = v.temp;
    el.desc.textContent = v.texto;
    el.frase.textContent = v.frase;
    el.detalle.innerHTML = (v.ciudad ? '<span class="cl-ciudad">' + SK.esc(v.ciudad) + '</span> · ' : '') + SK.esc(v.extremos);
    el.corto.textContent = v.corto;
    el.barras.innerHTML = v.barras.map(function (b, i) {
      return '<div class="cl-hora cl-' + b.familia + (i ? '' : ' ahora') + '"><b>' + b.t + '°</b><div class="cl-barra" style="--h:' + b.alto.toFixed(3) + '">' +
        SK.formaClima(b.familia, 24) + '</div><span>' + b.hora + '</span></div>';
    }).join('');
    el.tres.innerHTML = v.barras.slice(1, 4).map(function (b) { return '<div><span>' + b.hora + '</span>' + SK.formaClima(b.familia, 20) + '<b>' + b.t + '°</b></div>'; }).join('');
    return true;
  }
  // Nunca hubo datos: con una lectura anterior a la vista, queda esa. Sin ubicación elegida (motivo) se borra todo.
  function sinClima(motivo) {
    if (I.climaFirma && !motivo) return;
    if (motivo) {
      I.climaFirma = null;
      el.climaIco.textContent = '';
      el.clima.className = 'cl-ahora';
      el.temp.textContent = '--°';
      el.desc.textContent = el.detalle.textContent = el.corto.textContent = el.barras.textContent = el.tres.textContent = '';
    }
    el.frase.textContent = motivo || SK.t('Sin datos del clima');
  }
  function cargarClima() {
    clearTimeout(I.ct);
    SK.lx('GET', '/api/weather', null, function (s, d) {
      var ok = s === 200 && d && d.ok && pintarClima(d);   // sin lo necesario para mostrarlo, cuenta como falla y reintenta al minuto
      var sinUbicacion = s === 503 && d && d.error === 'weather_not_configured';
      if (ok) { I.climaAt = d.at = Date.now(); guardar('sk.clima', d); SK.emit('clima'); }
      else if (sinUbicacion) sinClima(SK.t('Elegí la ubicación del clima en la PC'));
      else sinClima();
      clearTimeout(I.ct);
      // Sin ubicación no se insiste: cuando se elija en la PC, el cambio de configuración (/api/pc/stats) lo vuelve a pedir.
      if (SK.widgets.visible()) I.ct = setTimeout(cargarClima, ok || sinUbicacion ? 600000 : 60000);
    });
  }

  // ---------- Estado de la PC ----------
  // Lo dibuja estado.js. De paso avisa si cambiaron los accesos o la configuración.
  function estadoPc() {
    var n = ++I.seq;
    clearTimeout(I.pt);
    SK.lx('GET', '/api/pc/stats', null, function (s, d) {
      if (s === 200 && d) {
        I.pc = d;
        SK.wgPc.datos(d);
        SK.wgBateria.version(d.bateria);
        // La PC respondió y la grilla no se pudo cargar antes, o los accesos cambiaron desde la página de la PC.
        if (!I.at || (d.accesos && d.accesos !== I.version)) cargarAccesos();
        // La configuración cambió en la PC (la ubicación del clima, la app de Discord): se pide ya, sin esperar.
        if (d.config && I.config && d.config !== I.config) { cargarClima(); SK.discord.consultar(); }
        if (d.config) I.config = d.config;
      } else if (s === 0) {
        I.pc = null;
        SK.wgPc.datos(null);
      }
      if (n !== I.seq) return;   // ya hay un pedido más nuevo que programa el siguiente
      clearTimeout(I.pt);
      if (SK.widgets.visible()) I.pt = setTimeout(estadoPc, 3000);
    });
  }
  SK.pc.leer = estadoPc;   // la vista previa de /pc lo llama con cada cambio (pc-muestra.js)
})();
