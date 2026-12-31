// Claude · Chats: widget de Inicio (docs/PLAN-0.6.0.md, etapas 11 y 12) con los chats de Claude Code en la PC. Con estética de terminal, solo acá
// y en Claude · Uso (claude-uso.js): sus colores no siguen el tema. Arriba, una franja con el estado; en el medio, el chat que más importa;
// abajo, una pestaña por chat. Tocar la franja o la mascota abre el detalle. Permitir, rechazar y pedirle que siga, si se prendió en /pc.
// Se consulta cada 4 s, solo con el widget a la vista. Los pedidos y avisos llegan a cualquier pantalla por la cabecera X-Claude (nucleo/api.js).
(function () {
  'use strict';
  var SK = window.SK, el = {}, D = null, reloj = 0, vuelo = 0, fallos = 0, pintado = '', elegido = '', vistos = {}, V = null;   // V: el detalle abierto
  var CADA = 4000, CALMA = 500;   // CALMA: lo que tardan en activarse los botones de un pedido nuevo

  function r(x, y, w, h, clase) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '"' + (clase ? ' class="' + clase + '"' : '') + '/>'; }
  // La mascota (boceto): 24 × 18 cuadrados. Cambian los brazos y los ojos.
  function mascota(estado, ancho) {
    var ojo = 'clau-ojo', ojos = estado === 'reposo' ? r(5.25, 9.5, 3, 1, ojo) + r(15.75, 9.5, 3, 1, ojo) :
      estado === 'listo' ? [5.25, 15.75].map(function (x) { return r(x, 8.75, 1, 1.5, ojo) + r(x + 1, 7.75, 1, 1.5, ojo) + r(x + 2, 8.75, 1, 1.5, ojo); }).join('') :
      r(6, 7.5, 1.5, 3, ojo) + r(16.5, 7.5, 1.5, 3, ojo);
    return '<svg class="clau-mascota ' + estado + '" width="' + ancho + '" height="' + ancho * 0.75 + '" viewBox="0 2.5 24 18" shape-rendering="crispEdges" aria-hidden="true"><g class="clau-todo">' +
      '<g class="clau-paso">' + r(4.5, 16, 1.5, 3.5) + r(15, 16, 1.5, 3.5) + '</g><g class="clau-paso b">' + r(7.5, 16, 1.5, 3.5) + r(18, 16, 1.5, 3.5) + '</g>' +
      '<g class="clau-cuerpo">' + r(3, 4.5, 18, 12) + r(0, estado === 'listo' ? 4.5 : 10.5, 3, 3) + r(21, estado === 'listo' ? 4.5 : estado === 'espera' ? 6 : 10.5, 3, 3, 'clau-mano') + ojos + '</g></g></svg>';
  }

  // ---------- Piezas de la terminal, también para claude-uso.js ----------
  // h(clase, contenido): un div. contenido: texto, un nodo o una lista de los dos. b(clase, contenido, fn, etiqueta): un botón.
  function llenar(e, c) { (Array.isArray(c) ? c : [c]).forEach(function (x) { if (x || x === 0) e.appendChild(x.nodeType ? x : document.createTextNode(x)); }); return e; }
  function h(clase, c) { return llenar(SK.el('div', clase), c); }
  function s(clase, c) { return llenar(SK.el('span', clase), c); }
  function b(clase, c, fn, etiqueta) { var e = llenar(SK.el('button', 'btn ' + clase), c); e.type = 'button'; if (etiqueta) e.setAttribute('aria-label', etiqueta); if (fn) e.addEventListener('click', fn); return e; }
  function cuadros(clase, n, llenos) { var t = '', i; for (i = 0; i < n; i++) t += i < llenos ? '<i class="x"></i>' : '<i></i>'; return SK.el('div', clase, t); }
  function miles(t) { return !t ? '0' : t >= 999500 ? (t / 1e6).toFixed(1).replace('.', SK.idioma === 'es' ? ',' : '.') + 'M' : Math.max(1, Math.round(t / 1000)) + 'K'; }
  function tiempo(m) { return m < 1 ? SK.t('1 min') : m < 60 ? SK.t('{0} min', m) : m < 600 && m % 60 ? SK.t('{0} h {1}', Math.floor(m / 60), m % 60) : SK.t('{0} h', Math.round(m / 60)); }
  // Una ventana de Claude: en la tablet, sobre lo oscurecido; en el celular, la pantalla entera.
  function ventana(clase, etiqueta, alCerrar) {
    var e = SK.el('div', 'ter ter-ventana ' + clase);
    e.setAttribute('role', 'dialog'); e.setAttribute('aria-modal', 'true'); e.setAttribute('aria-label', etiqueta); e.setAttribute('tabindex', '-1');
    SK.ventana.abrir(e, { oscurecer: true, alCerrar: alCerrar });
    SK.animar(e, 'entra', SK.MS.normal);
    e.focus();
    return e;
  }
  function hace(n) { return n < 60 ? SK.t('recién') : n < 3600 ? SK.t('hace {0} min', Math.floor(n / 60)) : n < 86400 ? SK.t('hace {0} h', Math.floor(n / 3600)) : SK.t('hace {0} d', Math.floor(n / 86400)); }
  function cerrar(e) { var x = b('t-x', '', function () { SK.ventana.cerrarSi(e); }, SK.t('Cerrar')); x.innerHTML = SK.icono('cerrar', 22); return x; }
  SK.term = { h: h, s: s, b: b, cuadros: cuadros, miles: miles, tiempo: tiempo, hace: hace, ventana: ventana, cerrar: cerrar };

  // ---------- Textos ----------
  function titulo(m) { return m.estado === 'espera' ? (m.permiso || m.pedido ? SK.t('pide permiso') : SK.t('te está esperando')) : { trabaja: SK.t('trabajando'), listo: SK.t('terminó'), reposo: SK.t('en reposo') }[m.estado]; }
  function dura(m) { return tiempo(Math.round((m.estado === 'listo' ? m.tardo : m.hace) / 60)); }
  function haciendo(d) {
    return !d ? SK.t('Pensando') : d[0] === 'texto' ? d[1] : d[0] === 'lee' ? SK.t('Leyendo {0}', d[1]) : d[0] === 'edita' ? SK.t('Editando {0}', d[1]) : d[0] === 'busca' ? SK.t('Buscando') : d[0] === 'comando' ? SK.t('Corriendo un comando') : SK.t('Usando {0}', d[1]);
  }
  var FRASES = [SK.t('seguí con lo que falta'), SK.t('corré las pruebas'), SK.t('hacé el commit')], SIGNO = { u: '❯', ok: '✓', no: '✕', tx: '●', run: '✻' };

  // ---------- Responder ----------
  function mandar(cuerpo, m) {
    m.estado = 'trabaja'; m.pedido = null; m.sigue = 0; m.hace = 0;   // se ve enseguida; si no era, lo corrige la próxima consulta
    pintar(); if (V) V.pintar(m);
    SK.lx('POST', '/api/claude/responder', cuerpo, function (st, d) {
      if (st !== 200) SK.toast(d && d.reason ? d.reason : st === 0 ? SK.msg(0) : SK.t('No se pudo responder'));
      leer(); if (V) V.leer();
    });
  }
  var leidos = {};   // los pedidos que se vieron enteros
  function calmar(id, l) {
    var t = Date.now();
    vistos[id] = vistos[id] || t;
    if (t - vistos[id] < CALMA) l.forEach(function (x) { x.disabled = true; setTimeout(function () { x.disabled = false; }, CALMA - t + vistos[id]); });
  }
  // c: el comando (codigo). Si no entra entero, «Permitir» no aparece hasta haber llegado al final.
  function permiso(p, c, fn) {
    var no = b('t-bt', '✕ ' + SK.t('Rechazar'), function () { fn(false); }), si = b('t-bt si', '✓ ' + SK.t('Permitir'), function () { if (!falta) return fn(true); c.scrollTop += c.clientHeight - 20; ver(); }), falta = false;
    function ver() {
      var f = !leidos[p.id] && c.scrollTop + c.clientHeight < c.scrollHeight - 4;
      if (f === falta) return;
      falta = f;
      si.textContent = f ? '↓ ' + SK.t('Ver más') : '✓ ' + SK.t('Permitir');
      if (f) return;
      leidos[p.id] = 1;
      si.disabled = true;   // el último toque para leer no puede ser el que permite
      setTimeout(function () { si.disabled = false; }, CALMA);
    }
    c.addEventListener('scroll', ver);
    SK.despues(ver);
    calmar(p.id, [no, si]);
    return h('t-ro', [no, si]);
  }
  function codigo(p) { var e = h('t-co', p.c.map(function (l) { return h(l[0] && 't-' + l[0], l[1]); })); e.setAttribute('tabindex', '0'); return e; }
  function frases(m) { return h('t-pds', FRASES.map(function (x, n) { return b('t-pd', [s('t-or t-n', '❯'), s('t-cu t-e', x)], function () { mandar({ id: m.id, n: n }, m); }); })); }
  function linea(l, corta) { return h('t-lg ' + l.k, [SK.texto('b', '', SIGNO[l.k] || '·'), l.h && SK.texto('i', '', l.h), s(corta ? 't-cu t-e' : 't-cu', l.t)]); }

  // ---------- Widget ----------
  function vacio(tit, texto, pie) { return { estado: 'reposo', tit: tit, texto: texto, pie: pie || '' }; }
  // El chat a la vista: el que se eligió en las pestañas o el que más importa. O por qué no hay ninguno.
  function actual() {
    var l, u;
    if (fallos > 1) return vacio(SK.t('sin conexión'), SK.t('La PC no responde'));
    if (!D) return vacio('claude', SK.t('Consultando…'));
    if (!D.supported) return vacio('claude', SK.t('Falta Claude Code en la PC'));
    l = D.chats.filter(function (c) { return c.id === elegido; })[0] || D.chats[0];
    if (l) return l;
    u = D.ultimo;
    return vacio(SK.t('sin chats'), SK.t('Acá van a aparecer los chats de Claude Code que abras en la PC.'), u ? SK.t('Último: {0}', u.nombre) + ' · ' + hace(u.hace) : '');
  }
  function cuerpo(m) {
    var co, pasos = (m.lc || []).map(function (l) { return linea(l, true); }), n = s('t-n', m.nombre);
    if (!m.nombre) return [h('t-d', m.texto), h('t-d t-e t-abajo', m.pie)];
    if (m.estado === 'espera') return m.pedido ? [h('t-e t-tit', [s('t-n', m.pedido.h), s('t-d', ' · ' + m.nombre)]), co = codigo(m.pedido), permiso(m.pedido, co, function (si) { mandar({ id: m.pedido.id, si: si }, m); })] :
      [h('t-n t-e t-tit', m.nombre)].concat(pasos, h('t-am t-abajo', m.permiso ? SK.t('Pide permiso en la PC') : SK.t('Respondé en la PC')));
    if (m.estado === 'trabaja') return [h('t-n t-e t-tit', m.nombre)].concat(pasos, h('t-e t-or t-abajo', '✻ ' + (D.detalle ? haciendo(m.paso) : SK.t('Trabajando')) + '…'), h('t-d t-e', dura(m) + (m.tk ? ' · ' + (SK.movil ? miles(m.tk) : SK.t('{0} tokens', miles(m.tk))) : '')));
    if (m.estado === 'listo') return [h('t-e t-tit', [s('t-ve t-n', '✓ '), m.nombre, s('t-d', ' · ' + dura(m))])].concat(m.sigue ? frases(m) : pasos);
    return [h('t-e t-tit', n)].concat(pasos, h('t-d t-e t-abajo', hace(m.hace)));
  }
  function firmaDe(m) { return [m.id, m.estado, m.nombre, m.permiso, m.pedido && m.pedido.id, !!m.sigue, dura(m), hace(m.hace), m.lc, m.lo, m.ta, m.paso, m.tk && miles(m.tk), m.cx, m.ra, m.texto, m.pie, m.tit]; }
  function pestanas(actualId, fn, cortas) {
    return h('t-tm', D.chats.map(function (c, n) {
      var e = b('', [s('t-sq ' + c.estado), cortas ? n + 1 + '' : s('t-e', c.nombre)], function () { fn(c.id); }, c.nombre + ', ' + titulo(c));
      e.setAttribute('aria-pressed', c.id === actualId ? 'true' : 'false');
      return e;
    }));
  }
  // Solo si cambió algo de lo que se ve.
  function pintar() {
    var raiz = el.raiz, z = el.z, chica = z === 'm' && SK.movil, m = actual(), firma = JSON.stringify([z, firmaDe(m), D && D.chats.map(function (c) { return [c.id, c.nombre, c.estado]; })]), t, abre = m.nombre && function () { detalle(m.id); };
    if (firma === pintado) return;
    pintado = firma;
    if (!el.fig || el.de !== m.estado || el.deZ !== z) {   // la mascota se vuelve a dibujar solo al cambiar de estado, para no cortar el movimiento
      el.fig = SK.el('span', 't-fig', mascota(m.estado, chica ? 92 : 116)); el.de = m.estado; el.deZ = z;
    }
    t = [b('t-hd ' + m.estado, [s('t-cu t-e', m.tit || titulo(m)), z === 'a' && m.ra && SK.texto('small', 't-e', m.ra)], abre, m.nombre && SK.t('Abrir el chat'))];
    if (chica) t.push(b('t-solo', [el.fig, s('t-e', m.nombre || m.texto)], abre));
    else {
      t.push(h('t-bd', [z === 'a' && b('t-lado', el.fig, abre, SK.t('Abrir el chat')), h('t-cl', cuerpo(m))]));
      if (D && D.chats.length && m.nombre) t.push(pestanas(m.id, function (id) { elegido = id; pintar(); }, z !== 'a'));
    }
    raiz.textContent = '';
    llenar(raiz, t);
  }

  function activo() { return SK.lugares.fijo('claude') && SK.widgets.visible() && !el.raiz.classList.contains('tapado'); }
  function leer() {
    clearTimeout(reloj);
    if (vuelo || !activo()) return;
    vuelo = 1;
    SK.lx('GET', '/api/claude', null, function (st, d) {
      vuelo = 0;
      // puesto: false llega si la PC todavía no guardó el widget: se espera a la próxima.
      if (st === 200 && d) { fallos = 0; if (d.puesto) tomar(d); } else fallos++;
      if (!activo()) return;
      pintar();
      reloj = setTimeout(leer, CADA);
    });
  }
  // Un pedido nuevo se pone adelante aunque se esté mirando otro chat.
  function tomar(d) {
    if (d.chats.some(function (c) { return c.pedido && !vistos[c.pedido.id]; })) elegido = '';
    D = d;
  }
  // Lo llama inicio.js al ubicar los widgets. El movimiento se corta cuando no se ve.
  function latir() {
    var on = activo();
    clearTimeout(reloj);
    el.raiz.classList.toggle('quieta', !on);
    avisar();
    if (!on) return;
    pintar();
    reloj = setTimeout(leer, D ? SK.ENTRADA : 0);
  }

  // ---------- Detalle ----------
  function detalle(id) {
    var e = ventana('', SK.t('Chat de Claude'), function () { clearTimeout(v.t); V = null; }), firma = '', de = '', v = V = { t: 0, leer: pedir, pintar: dibujar };
    function dibujar(m) {
      var f = JSON.stringify([firmaDe(m), D.chats.map(function (c) { return [c.id, c.nombre, c.estado]; })]), log, lado, pie, abajo, viejo, arriba, tabla, co;
      if (f === firma) return;
      firma = f;
      viejo = e.querySelector('.t-log');
      arriba = viejo && de === m.id && viejo.scrollTop + viejo.clientHeight < viejo.scrollHeight - 30 ? viejo.scrollTop : null;
      tabla = de === m.id && e.querySelector('.t-info') ? e.querySelector('.t-info').scrollTop : 0;
      de = m.id;
      log = h('t-log', m.lo ? m.lo.map(function (l) { return linea(l); }) : h('t-d', m.lc ? SK.t('Consultando…') : SK.t('Para ver los pasos, las tareas y el contexto, prendé «Detalle y uso» en la PC, en Conexiones.')));
      lado = [m.cx && h('', [h('t-ro t-sep', [h('t-cu t-d', SK.t('contexto')), h('t-n', m.cx + '%')]), cuadros('t-cx', 100, m.cx)]),
        m.ta && m.ta.length && h('t-tareas', [h('t-d', SK.t('sus tareas'))].concat(m.ta.map(function (t) { return h('t-tk ' + t.k, [SK.texto('b', '', t.k === 'h' ? '[x]' : '[ ]'), s('t-cu t-e', t.t)]); }))),
        !SK.movil && h('t-ro', [h('t-cu', [h('t-d', SK.t('tiempo')), h('t-n', dura(m))]), m.tk && h('t-cu', [h('t-d', 'tokens'), h('t-n', miles(m.tk))])])];
      if (m.pedido) pie = [h('t-n t-am t-sep', SK.t('Pide permiso') + ' · ' + m.pedido.h), co = codigo(m.pedido), permiso(m.pedido, co, function (si) { mandar({ id: m.pedido.id, si: si }, m); })];
      else if (m.sigue) pie = [h('t-n t-ve t-sep', SK.t('Terminó · pedile que siga')), frases(m)];
      else pie = m.estado === 'trabaja' ? [h('t-or t-n t-e', '✻ ' + (m.lo ? haciendo(m.paso) : SK.t('Trabajando')) + '…')] : m.estado === 'espera' ? [h('t-am t-n', m.permiso ? SK.t('Pide permiso en la PC') : SK.t('Respondé en la PC'))] : m.estado === 'listo' ? [h('t-ve t-n', '✓ ' + SK.t('Terminó en {0}', dura(m)))] : null;
      e.textContent = '';
      // En el celular, lo que hay que responder ocupa el costado; en la tablet, va abajo de todo.
      if (SK.movil) { lado = m.pedido || m.sigue ? [h('t-pie', pie)] : [pie && h('t-pie t-sep', pie)].concat(lado); pie = null; }
      if (pie) abajo = h('t-ra' + (m.pedido ? ' con-pedido' : ''), pie);
      llenar(e, [h('t-tb', [pestanas(m.id, function (x) { id = x; firma = ''; clearTimeout(v.t); pedir(); }), cerrar(e)]),
        h('t-bd', [h('t-cl', [!SK.movil && h('t-d t-e t-tit', (m.ra || m.nombre) + (m.modelo ? ' · ' + m.modelo.replace(/^claude-/, '') : '')), log]), h('t-info', lado)]), abajo]);
      // Sigue lo último, salvo que se esté leyendo más atrás.
      log.scrollTop = arriba === null ? log.scrollHeight : arriba;
      if (tabla && (viejo = e.querySelector('.t-info'))) viejo.scrollTop = tabla;
    }
    function pedir() {
      clearTimeout(v.t);
      SK.lx('GET', '/api/claude/chat?id=' + encodeURIComponent(id), null, function (st, m) {
        if (V !== v) return;
        if (st === 404) return SK.ventana.cerrarSi(e);   // se cerró en la PC
        if (st === 200 && m && m.id === id) dibujar(m);
        clearTimeout(v.t);
        v.t = setTimeout(pedir, 3000);
      });
    }
    D.chats.forEach(function (c) { if (c.id === id) dibujar(c); });
    pedir();
  }

  // ---------- En cualquier pantalla ----------
  // Un pedido, o que terminó o falló: con el widget a la vista se ve ahí; si no, sale como aviso, y el pedido se responde ahí mismo.
  var N = { v: null, d: null, visto: '', av: null, id: '', vuelo: 0, no: {} };   // visto: el último aviso mostrado; no: los pedidos que se corrieron
  SK.claudePC = function (v) {
    if (v === null || v === N.v || N.vuelo || !el.raiz) return;
    if (!v) { N.v = v; N.d = null; return avisar(); }
    N.vuelo = 1;
    SK.lx('GET', '/api/claude/novedades', null, function (st, d) {
      N.vuelo = 0;
      if (st !== 200 || !d) return;
      if (N.v === null && d.aviso) N.visto = cual(d);   // al abrir, lo que ya pasó no se avisa
      N.v = d.v; N.d = d;
      avisar();
      if (activo()) leer();
    });
  };
  function cual(d) { return d.v.slice(0, 6) + d.aviso.n; }   // con la marca de este arranque de la PC: al reiniciarla, la cuenta vuelve a empezar
  function avisar() {
    var quieto = SK.estado.suspendido || SK.avisosQuietos(), d = N.d, p = d && !activo() && !quieto && d.pedidos.filter(function (x) { return !N.no[x.id]; })[0], a = d && d.aviso;
    if (N.av && N.id && (!p || p.id !== N.id)) { N.id = ''; N.av.cerrar(); }
    if (p) { if (N.id !== p.id && !SK.aviso.abierto()) mostrarPedido(p); return; }
    if (!a || cual(d) === N.visto) return;
    N.visto = cual(d);
    if (activo() || quieto) return;
    SK.aviso({ app: 'Claude', nodo: h('ter t-av', [SK.el('span', 't-fig', mascota(a.tipo === 'fallo' ? 'reposo' : a.tipo, 60)), h('t-cu', [h('t-n t-e', a.nombre),
      h('t-e ' + (a.tipo === 'listo' ? 't-ve' : 't-am'), a.tipo === 'listo' ? '✓ ' + (a.tardo ? SK.t('Terminó en {0}', tiempo(Math.round(a.tardo / 60000))) : SK.t('Terminó')) : a.tipo === 'fallo' ? SK.t('Se cortó por un error') : SK.t('Respondé en la PC'))])]) });
  }
  function mostrarPedido(p) {
    var c = codigo(p);
    c.addEventListener('touchstart', function (e) { e.stopPropagation(); }, { passive: true });   // se desplaza; el resto del aviso se corre
    N.id = p.id;
    N.av = SK.aviso({ app: 'Claude', fijo: true, nodo: h('ter t-av', [SK.el('span', 't-fig', mascota('espera', 60)), h('t-cu', [h('t-e t-tit', [s('t-n', p.h), s('t-d', ' · ' + p.nombre)]), c]), permiso(p, c, function (si) {
      N.no[p.id] = 1; N.av.cerrar();
      SK.lx('POST', '/api/claude/responder', { id: p.id, si: si }, function (st, d) { if (st !== 200) SK.toast(d && d.reason ? d.reason : st === 0 ? SK.msg(0) : SK.t('No se pudo responder')); });
    })]), alCerrar: function (gesto) { if (N.id === p.id) N.id = ''; N.av = null; if (gesto) N.no[p.id] = 1; } });
  }
  SK.on('aviso-fin', function () { SK.despues(avisar); });   // si lo tapó otro aviso, vuelve cuando ese se va
  SK.on('pleno', function () { if (el.raiz) avisar(); });   // el pomodoro en pantalla completa lo retuvo

  SK.wgClaude = { latir: latir, poner: function (c) { el.z = c.z; if (D) pintar(); }, crear: function (raiz) {
    el.raiz = raiz; el.z = 'a';
    raiz.classList.add('ter');
    raiz.setAttribute('role', 'group');
    raiz.setAttribute('aria-label', 'Claude');
    ['pantalla', 'suspension'].forEach(function (n) { SK.on(n, latir); });
    document.addEventListener('visibilitychange', latir);
  } };
})();
