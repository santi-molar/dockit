// El mate: widget de 1 × 1 o 2 × 2 de Inicio (docs/PLAN-0.6.0.md, etapas 10 y 14). Vive en un patio de estancia; se elige en la PC (/pc,
// Personalización; config.interfaz.mate). Lo que hace y sus dibujos, en nucleo/mate.js.
// Es la única excepción a «sin animaciones en reposo»: cambia de un dibujo a otro de golpe, con un solo temporizador puesto para el
// próximo, y se detiene si no se lo ve. Los dibujos (assets/mate.js) se bajan recién la primera vez que está en Inicio.
(function () {
  'use strict';
  var SK = window.SK, M = SK.mate, D = null, e = null, el = {}, cola = [], reloj = 0, corre = false, suena = false, pidiendo = false;
  var prueba = '', soplo = '';   // soplo: el día que sopló la velita
  var quieto = !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function leer(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (x) { return null; } }
  function gustos() { return SK.interfaz().mate || M.FABRICA; }
  function guardar() { try { localStorage.setItem('sk.mate', JSON.stringify({ ult: e.ult, tot: e.tot, nec: e.nec, soplo: soplo })); } catch (x) { /* dura hasta recargar */ } }
  function hoy() { var d = new Date(); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }
  function fecha() { return prueba || M.fecha(new Date(), gustos()); }
  function hayVela(f) { return f === 'cumple' && (!!prueba || soplo !== hoy()); }
  function activo() { return SK.lugares.fijo('mate') && SK.widgets.visible() && !el.raiz.classList.contains('tapado'); }

  // ---------- Dibujo ----------
  function pintar(p) {
    var c = gustos(), f = fecha(), v = hayVela(f), h = M.momento(new Date().getHours(), leer('sk.clima')), tema = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim();
    var l = ubicar(p[0]), k = [c.patio, c.cuero, f, v, h, tema, p[0], p[2] || '', l.movil].join();
    el.gracias.classList.toggle('oculto', p[2] !== 'gracias');
    if (k === el.k) return;
    el.k = k;
    M.pintar(el.lienzo, D, M.grilla(D, { movil: l.movil, patio: c.patio, fecha: f, vela: v, pose: p[0], papel: /^p\d$/.test(p[2]) ? p[2] : '' }), M.colores(D, h, c.cuero, tema));
  }

  // ---------- Vida ----------
  function paso() {
    var p;
    clearTimeout(reloj);
    if (!corre) return;
    if (!cola.length) {
      M.cambiar(e, M.modoDe(new Date().getHours(), suena, SK.pomodoro.estado()));
      cola = M.sigue(e, Date.now(), Math.random(), quieto);
    }
    p = cola.shift();
    pintar(p);
    reloj = setTimeout(paso, p[1] * M.PULSO);
  }
  function hacer(l) { if (l) { cola = l; paso(); } }
  function yaMismo() { if (corre && !e.que) { cola = []; paso(); } }   // cambió algo: no espera a terminar, salvo que lo estén atendiendo
  function lado() { var r = SK.rectEnApp(el.raiz); return M.lado(r.left + r.width / 2, SK.raiz().offsetWidth / 2, el.caja.w / (el.caja.z === 'm' ? 2 : 1)); }
  function latir() {
    var on = activo();
    if (on && !D) { bajar(); on = false; }
    if (on === corre) return;
    corre = on;
    clearTimeout(reloj);
    if (on) { cola = []; e.que = ''; paso(); }
  }
  function bajar() {
    var s;
    if (pidiendo) return;
    pidiendo = true;
    s = document.createElement('script');
    s.src = 'assets/mate.js';
    s.onload = function () { D = SK.MATE; lienzo(); dormir(); acompanar(); };
    s.onerror = function () { pidiendo = false; if (s.parentNode) s.parentNode.removeChild(s); };   // se reintenta al volver a Inicio
    document.head.appendChild(s);
  }
  // Los dibujos pueden llegar antes que Inicio: si se recargó en suspensión, todavía no se armó.
  function lienzo() {
    if (!D || !el.caja || el.lienzo) return;
    el.lienzo = el.boton.insertBefore(M.lienzo(D), el.gracias);
    ubicar(el.pose);
    latir();
  }
  function tocar() {
    var v, l;
    if (!corre) return;
    v = hayVela(fecha());
    l = M.tocar(e, Date.now(), v);
    if (l && v && e.que) { soplo = hoy(); prueba = ''; }
    if (l) guardar();
    hacer(l);
  }
  // Según la pose: al cebar, en el celular se corre la vista. Devuelve lo de M.lugar.
  function ubicar(pose) {
    var c = el.caja, l = M.lugar(D, SK.movil, c.w, c.h, c.z === 'm', pose), s = el.lienzo.style, k = [l.x, l.y, l.u].join();
    el.pose = pose;
    if (k === el.donde) return l;
    el.donde = k;
    s.left = l.x + 'px'; s.top = l.y + 'px'; s.width = D.W * l.u + 'px'; s.height = D.H * l.u + 'px';
    return l;
  }
  function poner(c) {
    var z = el.caja && el.caja.z;
    el.caja = c;
    el.boton.classList.toggle('grande', c.z === 'm');
    if (!el.lienzo) return lienzo();
    ubicar(el.pose);
    if (corre && z !== c.z) { cola = []; paso(); }
  }

  // ---------- Sin patio, en una esquina ----------
  // Lo dibuja en x.raiz, apagado y recortado a lo que ocupan esas poses, para que quede apoyado en el borde.
  function suelto(x, pose, poses) {
    var u = SK.movil ? 3 : 5, s = x.raiz.style, m, t;
    function de(p) { return M.grilla(D, { movil: SK.movil, patio: null, pose: p }); }
    if (!x.lienzo || x.lienzo.parentNode !== x.raiz) x.lienzo = x.raiz.appendChild(M.lienzo(D));
    m = M.marco(D, poses.map(de));
    M.pintar(x.lienzo, D, de(pose), M.apagados(M.colores(D, 'noche', gustos().cuero, getComputedStyle(document.documentElement).getPropertyValue('--primary').trim())));
    s.width = m.w * u + 'px'; s.height = m.h * u + 'px';
    t = x.lienzo.style;
    t.width = D.W * u + 'px'; t.height = D.H * u + 'px'; t.left = -m.x * u + 'px'; t.top = -m.y * u + 'px';
  }
  // Con el pomodoro en pantalla completa, lee mientras te enfocás y en pausa mira por encima del libro, a cualquier hora. No levanta la
  // vista con los avisos. raiz: su lugar (pomodoro-pleno.js), o null; modo: 'lee' o 'pausa'.
  var A = { raiz: null, t: 0, e: null, cola: [], lienzo: null };
  function acompanar(raiz, modo) {
    var p;
    clearTimeout(A.t);
    if (raiz !== undefined) { A.raiz = raiz; A.cola = []; A.e = M.nuevo(); A.e.modo = modo; }
    if (!A.raiz) return;
    A.raiz.classList.toggle('oculto', !SK.lugares.fijo('mate'));
    if (document.hidden || !SK.lugares.fijo('mate')) return;
    if (!D) return bajar();
    if (!A.cola.length) A.cola = M.sigue(A.e, 0, 0, quieto);
    p = A.cola.shift();
    suelto(A, p[0], ['leeI', 'leeD', 'pag', 'mira', 'mirap']);
    if (!quieto) A.t = setTimeout(acompanar, p[1] * M.PULSO);
  }

  // ---------- En la suspensión ----------
  // Si está en Inicio, duerme abajo a la derecha, apoyado en el borde y sin patio, a cualquier hora. Un cambio de dibujo cada 3 s, de golpe,
  // y otra pose cada 24. raiz: su lugar en la pantalla de suspensión (suspension.js); null, al salir.
  var S = { raiz: null, t: 0, n: 0, lienzo: null };
  function dormir(raiz) {
    var hay = SK.lugares.fijo('mate'), p;
    if (raiz !== undefined) { S.raiz = raiz; S.n = 0; }
    clearTimeout(S.t);
    if (!S.raiz) return;
    S.raiz.parentNode.classList.toggle('con-mate', hay);
    if (!hay || document.hidden) return;
    if (!D) return bajar();
    p = M.DORMIDO[Math.floor(S.n / 8) % 3];
    suelto(S, p + (S.n % 2 + 1), [p + '1', p + '2']);
    if (!quieto) S.t = setTimeout(function () { S.n++; dormir(); }, 3000);
  }
  document.addEventListener('visibilitychange', function () { dormir(); acompanar(); });
  SK.on('preferencias', function (k) { if (k === 'mate' || k === 'tema' || k === 'widgets') { dormir(); acompanar(); } });

  // Los llama inicio.js: crear, con la caja del widget; poner, con su lugar; latir, si pudo cambiar que se lo vea.
  // probar(fecha): la muestra de /pc, para ver cómo queda ese día.
  SK.wgMate = { dormir: dormir, acompanar: acompanar, latir: latir, poner: poner, probar: function (f) { prueba = f || ''; if (corre) { cola = []; paso(); } }, crear: function (raiz) {
    var g = leer('sk.mate') || {};
    e = M.nuevo(g); soplo = g.soplo || '';
    if (!e.ult) e.ult = Date.now();
    el.raiz = raiz;
    el.boton = raiz.appendChild(SK.el('button', 'btn mate'));
    el.boton.setAttribute('aria-label', SK.t('El mate. Tocalo para cebarle uno'));
    el.boton.addEventListener('click', tocar);
    el.gracias = el.boton.appendChild(SK.texto('span', 'mate-gracias oculto', SK.t('¡Gracias!')));
    lienzo();
    ['pantalla', 'suspension'].forEach(function (n) { SK.on(n, latir); });
    document.addEventListener('visibilitychange', latir);
    // El del pomodoro no lo mira: le cortaría el festejo.
    SK.on('aviso', function (o) { if (corre && gustos().avisos && !(o && o.app === 'Pomodoro')) hacer(M.avisar(e, Date.now(), quieto, lado())); });
    // Empezó, se pausó o cambió de fase. fin: la que terminó sola, si terminó; festeja solo si se lo ve.
    SK.on('pomodoro', function (fin) {
      var l = corre && fin ? M.fase(e, fin, SK.pomodoro.estado() === '', quieto) : null;
      if (l) hacer(l); else yaMismo();
    });
    SK.on('preferencias', function (k) { if (corre && (k === 'mate' || k === 'tema')) { cola = []; paso(); } });
    // Empezó o paró la música: no espera a que termine de descansar, salvo que le estén cebando.
    SK.on('reproductor', function (d) {
      var s = !!(d && d.is_playing);
      if (s === suena) return;
      suena = s;
      yaMismo();
    });
  } };
})();
