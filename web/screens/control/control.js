// Control remoto: el dispositivo como mouse y teclado de la PC. Un dedo mueve, un toque hace clic, dos dedos desplazan y un toque con dos es
// clic derecho. Con «Clic» apretado y otro dedo se arrastra. Va por un WebSocket (server/modules/control) abierto solo mientras se ve.
// Se escribe con el teclado de Android. Clases de la pantalla: con-tec (teclado abierto), con-ata (atajos, en el celular) y sin (un aviso la ocupa).
(function () {
  'use strict';
  var SK = window.SK, el = {}, C = { ws: null, marco: null, fallas: 0, visible: false, t: 0, latido: 0, demoras: [], tec: false };
  var ESPERA = 6000, QUIETO = 8, TOQUE_MS = 300, RUEDA = SK.movil ? 5 : 3, ESCALA = SK.movil ? 2 : 1.3;   // el lienzo del celular tiene menos puntos

  function crear(raiz) {
    var b = raiz.appendChild(SK.el('button', 'btn ct-volver', SK.icono('volver', 26)));
    b.setAttribute('aria-label', SK.t('Volver'));
    b.addEventListener('click', SK.volver);
    el.pad = raiz.appendChild(SK.el('div', 'ct-pad'));
    el.demora = raiz.appendChild(SK.el('div', 'ct-demora'));
    b = raiz.appendChild(SK.el('div', 'ct-botones'));
    boton(b, SK.t('Clic'), 'i');
    boton(b, SK.t('Clic derecho'), 'd');
    tocar(el.pad);
    el.raiz = raiz;
    raiz.appendChild(SK.texto('div', 'ct-titulo', SK.t('Control remoto')));
    el.bTec = panel('ct-bt-tec', 'teclado', SK.t('Teclado'), function () { teclado(!C.tec); });
    el.bAta = panel('ct-bt-ata', 'atajos', SK.t('Atajos'), function () { atajos(!raiz.classList.contains('con-ata')); });
    armarAtajos(raiz.appendChild(SK.el('div', 'ct-atajos')));
    if (!SK.movil) FLECHAS_PC.forEach(tecla, raiz.appendChild(SK.el('div', 'ct-cruz')));
    armarTeclado(raiz);
    // Tocar un botón no le saca el foco al campo: el teclado de Android se cerraría.
    raiz.addEventListener('mousedown', function (e) { if (C.tec && e.target !== el.txt) e.preventDefault(); });
  }

  // ---------- Conexión ----------
  function mandar(m) { if (C.ws && C.ws.readyState === 1) C.ws.send(m); }
  // El canal lo abre un marco servido por la PC: a una página que salió de la caché del service worker (casi siempre), el WebView de
  // Android le niega el WebSocket («page loaded over HTTPS»), aunque sea http. En Chrome no pasa.
  function conectar() {
    var m, ws, abierto = false;
    clearTimeout(C.t);
    if (C.marco || !C.visible || document.hidden) return;
    m = C.marco = SK.el('iframe');
    m.hidden = true;
    m.src = '/canal.html';
    m.onload = function () {
      if (C.marco !== m || ws) return;
      try { ws = C.ws = new m.contentWindow.WebSocket('ws://' + location.host + '/api/control?equipo=' + (SK.movil ? 'celular' : 'tablet')); } catch (e) { return fallo(0); }   // sin la PC, el marco es una página de error
      ws.onopen = function () {
        abierto = true;
        clearTimeout(C.t);
        C.demoras = [];
        latir();
        C.latido = setInterval(latir, 1000);
      };
      ws.onmessage = function (e) {
        var p = String(e.data).split(','), l;
        if (p[0] === 'l') { C.fallas = 0; return guia(); }   // la primera vez, la PC tarda un par de segundos en estar lista
        if (p[0] === 'a') return aviso(SK.t('Aceptá el permiso en la pantalla de la PC'));   // Linux, la primera vez
        if (p[0] !== 'p') return;
        C.demoras.push(performance.now() - p[1]);
        if (C.demoras.length > 9) C.demoras.shift();
        l = C.demoras.slice().sort(function (a, b) { return a - b; });
        el.demora.textContent = SK.t('{0} ms de demora', Math.round(l[l.length >> 1]));
      };
      ws.onclose = function (e) { fallo(e.code); };
    };
    C.t = setTimeout(function () { fallo(0); }, ESPERA);
    document.body.appendChild(m);

    function fallo(codigo) {
      if (C.marco !== m) return;   // lo cerramos nosotros
      desconectar();   // la PC ya soltó los botones
      C.frenado = codigo === 4001 || codigo === 4002;   // se retoma solo con el botón
      if (codigo === 4002) return aviso(SK.t('Se cortó desde la PC'), SK.t('Volver a usar'), SK.t('Podés retomarlo cuando quieras.'));
      if (codigo === 4001) return aviso(SK.t('Otro dispositivo está controlando la PC'), SK.t('Usar este'));
      if (codigo === 4005) return aviso(SK.t('La PC no pudo empezar el control remoto.'), SK.t('Reintentar'));
      if (abierto) aviso(SK.t('Conectando…'));
      C.fallas++;
      // Si no abre, el navegador no dice por qué: se le pregunta a la PC.
      SK.lx('GET', '/api/control', null, function (s, d) {
        if (C.marco || !C.visible) return;
        if (s === 403 || s === 501) return aviso(d && d.reason || SK.msg(s), SK.t('Reintentar'));
        if (s === 0) aviso(SK.msg(0));
        else if (C.fallas >= 3) return aviso(SK.t('No se pudo abrir el control remoto.'), SK.t('Reintentar'));
        C.t = setTimeout(conectar, 1000);
      });
    }
  }
  function latir() { mandar('p,' + performance.now().toFixed(1)); }
  function desconectar() {
    var ws = C.ws, m = C.marco;
    clearTimeout(C.t); clearInterval(C.latido);
    C.ws = C.marco = null;
    el.demora.textContent = '';
    if (ws) ws.close();   // la PC suelta los botones
    if (m) m.parentNode.removeChild(m);
    soltarTodo();
  }

  // ---------- Lo que se ve en el touchpad ----------
  function guia() {
    var g = SK.el('div', 'ct-guia');
    [[SK.t('Un dedo'), SK.t('mover')], [SK.t('Un toque'), SK.t('clic')], [SK.t('Dos dedos'), SK.t('desplazar')], [SK.t('Un toque con dos dedos'), SK.t('clic derecho')]].forEach(function (x) {
      g.appendChild(SK.texto('b', '', x[0])); g.appendChild(SK.texto('span', '', x[1]));
    });
    el.raiz.classList.remove('sin');
    el.pad.textContent = '';
    el.guia = el.pad.appendChild(g);
  }
  // Con un botón, el control se frenó: el aviso ocupa toda la pantalla.
  function aviso(texto, boton, detalle) {
    var a = SK.el('div', 'ct-aviso', boton ? SK.icono('mouse', SK.movil ? 40 : 56, 1.6) : ''), b;
    a.appendChild(SK.texto('div', 'ct-aviso-t', texto));
    if (detalle) a.appendChild(SK.texto('div', 'ct-aviso-d', detalle));
    el.raiz.classList.toggle('sin', !!boton);
    if (boton) { teclado(false); atajos(false); }
    if (boton) {
      b = a.appendChild(SK.texto('button', 'btn btn-tonal', boton));
      b.addEventListener('click', mostrar);
    }
    el.guia = null;
    el.pad.textContent = '';
    el.pad.appendChild(a);
  }

  // ---------- Botones ----------
  var botones = [], sostenidos = 0;
  function boton(caja, texto, cual) {
    var b = caja.appendChild(SK.texto('button', 'btn ct-btn', texto)), dedo = null;
    function soltar() { if (dedo === null) return; dedo = null; sostenidos--; b.classList.remove('apretado'); enviar(true); mandar('b,' + cual + ',0'); }
    b.addEventListener('pointerdown', function (e) { if (dedo !== null || e.button) return; dedo = e.pointerId; limpiar(); sostenidos++; G.con = true; b.classList.add('apretado'); enviar(true); mandar('b,' + cual + ',1'); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { b.addEventListener(n, function (e) { if (e.pointerId === dedo) soltar(); }); });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    b.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) clic(cual); });
    botones.push(soltar);
  }
  function clic(cual) { limpiar(); mandar('b,' + cual + ',1'); mandar('b,' + cual + ',0'); }
  function soltarTodo() { botones.concat(paradas).forEach(function (f) { f(); }); D = {}; G.dedos = 0; }

  // ---------- Touchpad ----------
  var D = {}, G = { dedos: 0, max: 0, camino: 0, t: 0, x: 0, y: 0, r: 0, hora: 0 };   // D: los dedos apoyados; con: hubo un botón sostenido durante el gesto; x, y, r: lo que todavía no llega a un punto entero
  function tocar(pad) {
    pad.addEventListener('pointerdown', function (e) {
      if (e.button || !el.guia) return;
      if (!G.dedos) { G.max = 0; G.con = sostenidos > 0; G.camino = 0; G.t = G.hora = e.timeStamp; G.x = G.y = G.r = 0; }
      if (D[e.pointerId]) return;
      D[e.pointerId] = { x: e.clientX, y: e.clientY };
      G.dedos++;
      G.max = Math.max(G.max, G.dedos);
    });
    pad.addEventListener('pointermove', function (e) {
      var a = D[e.pointerId], dx, dy, d, v;
      if (!a) return;
      dx = e.clientX - a.x; dy = e.clientY - a.y;
      a.x = e.clientX; a.y = e.clientY;
      d = Math.sqrt(dx * dx + dy * dy);
      G.camino += d;
      if (G.max === 1) {
        v = d / Math.max(4, e.timeStamp - G.hora);   // puntos por ms: despacio, fino; rápido, cruza la pantalla
        G.hora = e.timeStamp;
        v = ESCALA * (0.8 + Math.min(1.6, v));
        G.x += dx * v; G.y += dy * v;
      } else if (G.dedos > 1) G.r += dy * RUEDA / G.dedos;   // al levantar uno de los dos, no salta a mover
      if (quieto()) return;
      if (el.guia && !el.guia.classList.contains('oculto')) el.guia.classList.add('oculto');
      enviar();
    });
    ['pointerup', 'pointercancel'].forEach(function (n) {
      pad.addEventListener(n, function (e) {
        if (!D[e.pointerId]) return;
        delete D[e.pointerId];
        G.dedos--;
        enviar(true);
        // Con un botón sostenido se está arrastrando: un toque lo soltaría.
        if (!G.dedos && !G.con && n === 'pointerup' && quieto() && e.timeStamp - G.t < TOQUE_MS && G.max < 3) clic(G.max > 1 ? 'd' : 'i');
      });
    });
    pad.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }
  function quieto() { return G.camino < QUIETO * Math.max(1, G.max); }   // todavía puede ser un toque
  // ya: aunque la red esté frenada, para que lo último llegue antes que soltar el botón.
  function enviar(ya) {
    var x = Math.trunc(G.x), y = Math.trunc(G.y), r = Math.trunc(G.r);
    if (quieto() || !C.ws || (C.ws.bufferedAmount && !ya)) return;   // la red está frenada: se junta y sale con el movimiento siguiente
    if (x || y) { mandar('m,' + x + ',' + y); G.x -= x; G.y -= y; }
    if (r) { mandar('r,' + r); G.r -= r; }
  }

  // ---------- Teclas y atajos ----------
  // [nombre en server/teclas.js, lo que se ve, nombre para el lector de pantalla, si se repite al mantenerla]
  function flecha(k, nombre, giro) { return [k, SK.icono('derecha', SK.movil ? 18 : 22).replace('<svg ', '<svg style="transform:rotate(' + giro + 'deg)" '), nombre, true]; }
  var ESC = ['esc', 'Esc', 'Esc'], SUPR = ['supr', SK.t('Supr'), SK.t('Suprimir'), true], IZQ = flecha('izquierda', SK.t('Flecha izquierda'), 180), ARR = flecha('arriba', SK.t('Flecha arriba'), 270),
    ABA = flecha('abajo', SK.t('Flecha abajo'), 90), DER = flecha('derecha', SK.t('Flecha derecha'), 0), FLECHAS_PC = [ESC, ARR, SUPR, IZQ, ABA, DER];
  var mods = {}, bMods = [];
  function combinar(k) {
    limpiar();
    mandar('k,' + ['ctrl', 'alt', 'shift', 'win'].filter(function (m) { return mods[m]; }).concat([k]).join(','));
    soltarMods();
  }
  function soltarMods() { mods = {}; bMods.forEach(function (b) { b.setAttribute('aria-pressed', 'false'); }); }
  function conMods() { return Object.keys(mods).length > 0; }
  function panel(clase, icono, texto, fn) {
    var b = el.raiz.appendChild(SK.el('button', 'btn ct-bt ' + clase, SK.icono(icono, SK.movil ? 24 : 26)));
    b.appendChild(SK.texto('span', '', texto));
    b.setAttribute('aria-label', texto);
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', fn);
    return b;
  }
  // this: la caja. Las que se repiten, al mantenerlas: a los 400 ms y después 14 por segundo.
  function tecla(t) {
    var b = this.appendChild(SK.el('button', 'btn ct-tecla', t[1])), reloj = 0, repitio = false;
    function parar() { clearTimeout(reloj); reloj = 0; }
    function otra() { if (!C.ws) return parar(); repitio = true; combinar(t[0]); reloj = setTimeout(otra, 70); }
    b.setAttribute('aria-label', t[2]);
    b.addEventListener('click', function () { if (!repitio) combinar(t[0]); repitio = false; });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    if (!t[3]) return;
    b.addEventListener('pointerdown', function () { parar(); repitio = false; reloj = setTimeout(otra, 400); });
    ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture'].forEach(function (n) { b.addEventListener(n, parar); });
    paradas.push(parar);
  }
  var paradas = [];
  function modificador(caja, k, texto) {
    var b = caja.appendChild(SK.texto('button', 'btn ct-tecla', texto));
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', function () { if (mods[k]) delete mods[k]; else mods[k] = 1; b.setAttribute('aria-pressed', mods[k] ? 'true' : 'false'); });
    bMods.push(b);
  }
  function armarAtajos(caja) {
    [[SK.t('Copiar'), 'Ctrl + C'], [SK.t('Pegar'), 'Ctrl + V'], [SK.t('Deshacer'), 'Ctrl + Z'], [SK.t('Elegir todo'), 'Ctrl + A'], [SK.t('Cambiar ventana'), 'Alt + Tab'], [SK.t('Escritorio'), 'Win + D'], [SK.t('Buscar'), 'Win + S'], [SK.t('Cerrar ventana'), 'Alt + F4']].forEach(function (a) {
      var b = caja.appendChild(SK.texto('button', 'btn ct-atajo', a[0]));
      b.appendChild(SK.texto('span', '', a[1]));
      b.addEventListener('click', function () { soltarMods(); limpiar(); mandar('k,' + a[1].toLowerCase().replace(' + ', ',')); });
    });
  }
  function atajos(si) {
    if (si) teclado(false);
    el.raiz.classList.toggle('con-ata', si);
    el.bAta.setAttribute('aria-pressed', si ? 'true' : 'false');
  }

  // ---------- Teclado ----------
  // Lo escribe el teclado de Android en un campo que no se ve; a la PC va la diferencia con lo que había: así andan también las
  // sugerencias, los acentos y el dictado, que cambian lo ya escrito. RELLENO: para que borrar siempre tenga qué borrar.
  var RELLENO = '            ', antes = RELLENO, T = { alto: 0, visto: false, base: 0 };
  function armarTeclado(raiz) {
    var f = SK.el('div', 'ct-teclas'), b;
    el.txt = raiz.appendChild(SK.el('textarea', 'ct-texto'));
    [['autocomplete', 'off'], ['autocorrect', 'off'], ['autocapitalize', 'off'], ['spellcheck', 'false'], ['tabindex', '-1'], ['aria-label', SK.t('Texto para la PC')]].forEach(function (x) { el.txt.setAttribute(x[0], x[1]); });
    el.txt.addEventListener('input', function (e) { escribir(el.txt.value, e.isComposing); });
    el.txt.addEventListener('compositionend', function () { if (el.txt.value === antes) reponer(false); });
    // Al abrirse, el teclado de Android le saca el foco un instante: solo cuenta si no vuelve.
    el.txt.addEventListener('blur', function () { setTimeout(function () { if (C.tec && document.activeElement !== el.txt) teclado(false); }, 250); });
    raiz.appendChild(f);
    tecla.call(f, ESC);
    tecla.call(f, ['tab', 'Tab', 'Tab']);
    modificador(f, 'ctrl', 'Ctrl'); modificador(f, 'alt', 'Alt'); modificador(f, 'win', 'Win'); modificador(f, 'shift', SK.t('Mayús'));
    [SUPR, IZQ, ARR, ABA, DER].forEach(tecla, f);
    b = f.appendChild(SK.texto('button', 'btn ct-tecla ct-cerrar', SK.t('Cerrar')));
    b.setAttribute('aria-label', SK.t('Cerrar el teclado'));
    b.addEventListener('click', function () { teclado(false); });
  }
  function escribir(ahora, armando) {
    var i = 0, n = Math.min(ahora.length, antes.length), borra, pone, c;
    while (i < n && ahora.charAt(i) === antes.charAt(i)) i++;
    if (i && /[\uD800-\uDBFF]/.test(ahora.charAt(i - 1))) i--;   // no partir un emoji
    // Un emoji se borra de una vez, también los que son varios unidos o llevan color de piel.
    borra = antes.slice(i).replace(/\uD83C[\uDFFB-\uDFFF]|\uFE0F/g, '').replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '.').replace(/\u200D./g, '').length;
    pone = ahora.slice(i);
    antes = ahora;
    if (conMods() && (pone || borra)) {   // con Ctrl, Alt, Win o Mayús marcados, la letra es una combinación
      c = pone.slice(-1).toLowerCase();
      c = !pone ? 'retroceso' : c === ' ' ? 'espacio' : c === '\n' ? 'enter' : c;
      if (/^([a-z0-9]|[a-z]{5,})$/.test(c)) return combinar(c);
      c = Object.keys(mods).join() === 'shift';
      soltarMods();
      if (!c) return reponer(armando);
      pone = pone.toUpperCase();   // Mayús y una letra que no es tecla: ñ, á
    }
    for (; borra > 0; borra--) mandar('k,retroceso');
    for (i = 0; i < pone.length; i = n) {
      n = i + 200;
      if (/[\uD800-\uDBFF]/.test(pone.charAt(n - 1))) n--;
      mandar('e,' + pone.slice(i, n));
    }
    reponer(armando);
  }
  function reponer(armando) { if (!armando && (antes.length < 6 || antes.length > 300)) limpiar(); }
  // Al hacer clic o tocar una tecla, lo próximo se escribe en otro lado: no hay que corregir lo de antes.
  function limpiar() {
    if (!C.tec || (el.txt.value === RELLENO && antes === RELLENO)) return;
    antes = el.txt.value = RELLENO;
    el.txt.setSelectionRange(RELLENO.length, RELLENO.length);
  }
  function teclado(si) {
    if (si === C.tec) return;
    if (si) atajos(false);
    C.tec = si;
    el.raiz.classList.toggle('con-tec', si);
    el.bTec.setAttribute('aria-pressed', si ? 'true' : 'false');
    soltarMods();
    if (!si) return el.txt.blur();
    T.visto = false; T.base = altoVisible();
    if (!T.alto) altoTeclado(0);
    antes = el.txt.value = RELLENO;
    el.txt.focus();
    el.txt.setSelectionRange(RELLENO.length, RELLENO.length);
  }
  function esVertical() { return document.documentElement.classList.contains('vertical'); }
  function altoVisible() { var v = window.visualViewport; return v ? v.height * v.scale : 0; }
  // Cuánto tapa, de 0 a 1. Si no se sabe, lo que ocupa en general.
  function altoTeclado(f) {
    var v = esVertical();
    el.raiz.style.setProperty('--tec', Math.round(el.raiz.offsetHeight * (f || (!SK.movil ? 0.56 : v ? 0.42 : 0.6))) + 'px');
  }
  // La app de Android avisa lo que tapa el teclado; en el navegador se achica la ventana. En 0 después de verse: se cerró.
  SK.teclado = function (f) {
    if (!C.tec) return;
    if (f > 0.15) { T.visto = true; T.alto = f; altoTeclado(f); } else if (T.visto) teclado(false);
  };
  if (window.visualViewport && !(window.DockitAndroid && window.DockitAndroid.control)) window.visualViewport.addEventListener('resize', function () { if (C.tec && T.base) SK.teclado(1 - altoVisible() / T.base); });

  // ---------- Entrar y salir ----------
  // En el celular se puede usar también en vertical: la app de Android lo deja girar solo acá.
  function avisarApp(si) {
    var app = window.DockitAndroid;
    document.documentElement.classList.toggle('en-control', si);
    if (app && app.control) app.control(si);
  }
  // Al girar cambia el lugar del teclado: se cierra. 'formato' también llega sin giro.
  function girado() {
    var v = esVertical();
    if (v === T.vertical) return;
    T.vertical = v; T.alto = 0;
    if (C.tec) teclado(false);
  }
  SK.on('formato', girado);
  window.addEventListener('orientationchange', function () { if (C.tec) teclado(false); });   // con el teclado abierto no hay 'formato'
  function mostrar() { C.visible = true; C.frenado = false; C.fallas = 0; aviso(SK.t('Conectando…')); conectar(); }
  function ocultar() { C.visible = false; teclado(false); atajos(false); desconectar(); avisarApp(false); }
  document.addEventListener('visibilitychange', function () {
    if (!C.visible) return;
    if (document.hidden) desconectar(); else if (!C.frenado) mostrar();
  });
  SK.pantalla('control', { titulo: SK.t('Control remoto'), completa: true, lateral: '', clase: 'control', crear: crear, mostrar: function () { avisarApp(true); mostrar(); }, ocultar: ocultar });
})();
