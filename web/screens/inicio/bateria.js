// La batería de los dispositivos inalámbricos de la PC (server/modules/bateria). Una barra por dispositivo, primero el que menos tiene; con
// uno solo, el widget entero es la barra. Si hay más de los que entran, tocarlo abre un panel con todos, donde menos moleste
// (cuadricula.js, panelDe). Pregunta cada 5 minutos en cualquier pantalla, por el aviso de batería baja, y solo con el widget en Inicio y
// el dispositivo despierto; si cambió algo antes, se entera con el estado de la PC (inicio.js).
(function () {
  'use strict';
  var SK = window.SK, E = SK.estado, CADA = 300000, BAJA = 20;
  var ICONOS = { mouse: 'mouse', teclado: 'teclado', auriculares: 'auriculares', buds: 'buds', joystick: 'joystick' };
  // d: lo último que dijo la PC; z: el tamaño (cuadricula.js); firma: cómo está armado el dibujo; pide: el pedido en camino.
  var B = { d: null, z: '', at: 0, t: 0, pide: false, abierto: false, firma: '', ta: 0 }, el = {};

  function lista() { return (B.d && B.d.l) || []; }
  function entran() { return B.z === 'm' ? 5 : B.z === 'h' ? 2 : SK.movil ? 3 : 4; }
  function icono(x, tam) { return SK.icono(ICONOS[x.t] || 'bateria', tam); }
  function baja(x) { return x.p <= BAJA && !x.c; }
  function dicho(x) { return x.n + ', ' + (x.c ? SK.t('{0} %, cargando', x.p) : x.p + ' %'); }

  // ---------- El dibujo ----------
  function clase(x) { return baja(x) ? ' baja' : ''; }
  function uno(x) {
    var g = SK.movil ? 22 : 32;
    return '<div class="bt-uno' + clase(x) + '"><i class="bt-nivel"></i><span>' + icono(x, g) + (x.c ? SK.icono('rayo', SK.movil ? 18 : 26) : '') + '</span><div><b><span>' + x.p + '</span><i>%</i></b><small class="recorte">' + SK.esc(x.n) + '</small></div></div>';
  }
  function columnas(l) {
    var g = l.length > 3 ? 20 : SK.movil ? 18 : 24;
    return '<div class="bt-columnas' + (l.length > 3 ? ' cuatro' : '') + '">' + l.map(function (x) {
      return '<span class="' + clase(x) + '"><b>' + x.p + '</b><i class="bt-tubo"><i class="bt-nivel"></i>' + (x.c ? SK.icono('rayo', g) : icono(x, g)) + '</i></span>';
    }).join('') + '</div>';
  }
  function filas(l) {   // cargando, el rayo va junto al porcentaje; en el celular, que no tiene lugar, en vez del ícono
    return '<div class="bt-filas' + (l.length > 5 ? ' muchas' : '') + '">' + l.map(function (x) {
      return '<div class="bt-fila' + clase(x) + '"><i class="bt-nivel"></i>' + (!SK.movil ? icono(x, 28) : x.c ? SK.icono('rayo', 18) : icono(x, 18)) + '<span class="recorte">' + SK.esc(x.n) + '</span><b>' + (x.c && !SK.movil ? SK.icono('rayo', 20) : '') + '<span>' + x.p + '</span>&#8239;%</b></div>';
    }).join('') + '</div>';
  }
  function nada() {
    var t = !B.d ? '' : B.d.ninguno ? SK.t('Ninguno elegido') : B.z === 'u' ? SK.t('Nada prendido') : SK.t('Ningún dispositivo inalámbrico prendido');
    return '<div class="bt-nada">' + SK.icono('bateria', SK.movil ? 24 : 30) + (t ? '<span>' + t + '</span>' : '') + '</div>';
  }
  // El nivel se corre; no cambia de tamaño (solo se anima transform).
  function niveles(caja, l, ancho) {
    [].forEach.call(caja.querySelectorAll('.bt-nivel'), function (n, i) { n.style.transform = ancho ? 'translateX(-' + (100 - l[i].p) + '%)' : 'translateY(' + (100 - l[i].p) + '%)'; });
  }
  // Si es lo mismo con otro porcentaje, se corren los niveles y nada más.
  function dibujar(caja, html, l, ancho) {
    var f = html.replace(/(<span>|<b>)\d+(<\/span>|<\/b>)/g, '');
    if (caja._f === f) [].forEach.call(caja.querySelectorAll('.bt-uno b > span, .bt-columnas b, .bt-fila b > span'), function (n, i) { n.textContent = l[i].p; });
    else { caja.innerHTML = html; caja._f = f; }
    niveles(caja, l, ancho);
  }
  function pintar() {
    var todos = lista(), l = todos.slice(0, B.z ? entran() : 0), mas = todos.length > l.length;
    if (!B.z) return;
    el.raiz.className = el.raiz.className.replace(/ bt-(u|h|m)\b/g, '') + ' bt-' + B.z;
    dibujar(el.boton, !l.length ? nada() : l.length === 1 ? uno(l[0]) : B.z === 'u' ? columnas(l) : filas(l), l, B.z === 'h' || (B.z === 'm' && l.length > 1));
    el.boton.setAttribute('aria-label', SK.t('Batería') + '. ' + (l.length ? todos.map(dicho).join('. ') : el.boton.textContent));
    el.boton.setAttribute('aria-disabled', mas ? 'false' : 'true');
    if (mas) el.boton.setAttribute('aria-expanded', B.abierto ? 'true' : 'false'); else el.boton.removeAttribute('aria-expanded');
    if (B.abierto && !mas) return cerrar();
    if (B.abierto) dibujar(el.panel, filas(todos), todos, true);
  }
  function tocar() {
    if (B.abierto) return cerrar();
    if (lista().length <= entran()) return;
    if (!el.panel) {
      el.panel = SK.el('div', 'tarjeta bt-panel');
      el.panel.setAttribute('role', 'group'); el.panel.setAttribute('aria-label', SK.t('Batería'));
      el.panel.addEventListener('click', cerrar);
    }
    B.abierto = true;
    SK.widgets.poner('bateria', el.panel);
    pintar();
  }
  function cerrar() { SK.widgets.quitar('bateria'); }

  // ---------- Lo que dice la PC ----------
  function activo() { return !document.hidden && !E.suspendido && !SK.avisosQuietos() && SK.cuadricula.fijo('bateria'); }
  function latir() {
    clearTimeout(B.t); B.t = 0;
    if (!activo()) return;
    B.t = setTimeout(pedir, Math.max(0, B.at + CADA - Date.now()));
    avisar();
  }
  function pedir() {
    if (B.pide || !activo()) return;
    B.pide = true;
    SK.lx('GET', '/api/bateria', null, function (s, d) {
      B.pide = false;
      B.at = Date.now() - (s === 200 ? 0 : CADA - 30000);   // si no contestó, en medio minuto
      if (s === 200 && d && d.l) {
        B.d = d;
        if (!d.puesto) B.at = 0;   // el widget se está guardando: se vuelve a pedir con el próximo cambio
        else pintar();
      }
      clearTimeout(B.t);
      if (activo()) B.t = setTimeout(pedir, d && d.puesto === false ? 5000 : Math.max(0, B.at + CADA - Date.now()));
      avisar();
    });
  }

  // ---------- Batería baja ----------
  // La PC dice cuándo bajó cada uno (ev, una vez hasta que vuelva a pasar de 30 %), y acá se recuerda lo que ya se avisó. Lo que llegó en
  // suspensión sale al despertar, si sigue bajo.
  function avisados() { try { return JSON.parse(localStorage.getItem('sk.bateria')); } catch (e) { return null; } }
  function avisar() {
    var ya, x;
    if (!B.d || !B.d.puesto || SK.aviso.abierto() || !activo()) return;   // de a uno: si hay otro, espera
    ya = avisados();
    x = lista().filter(function (y) { return y.ev && baja(y) && (!ya || ya[y.id] !== y.ev); })[0];
    if (!x && ya) return;
    ya = ya || {};
    if (x) ya[x.id] = x.ev;
    try { localStorage.setItem('sk.bateria', JSON.stringify(ya)); } catch (e) { x = null; /* sin dónde recordarlo, saldría cada vez */ }
    if (!x || SK.pref.avisos() === 'off') return;
    SK.aviso({ app: SK.t('Batería'), icono: ICONOS[x.t] || 'bateria', nombre: x.n, texto: SK.t('Queda {0} % de batería', x.p) });
  }

  SK.on('suspension', latir);
  SK.on('pleno', latir);
  SK.on('aviso-fin', function () { SK.despues(avisar); });
  SK.on('preferencias', function (k) { if (k === 'widgets') latir(); });
  document.addEventListener('visibilitychange', latir);

  // Los llama inicio.js: crear, con la caja del widget; poner, con su lugar; version, con la de cada estado de la PC; latir, cuando algo
  // cambió de lugar; cerrado, al sacar el panel.
  SK.wgBateria = {
    crear: function (raiz) {
      el.raiz = raiz;
      el.boton = raiz.appendChild(SK.el('button', 'bt-boton'));
      el.boton.type = 'button';
      el.boton.addEventListener('click', tocar);
    },
    poner: function (c) { if (c.z !== B.z) { B.z = c.z; pintar(); } },
    version: function (v) { if (v && B.d && v !== B.d.v) pedir(); },
    avisar: avisar,
    conPanel: function () { return true; },
    latir: latir,
    cerrar: cerrar,
    cerrado: function () { B.abierto = false; pintar(); }
  };
})();
