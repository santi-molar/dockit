// Claude: widget de Inicio (GUIA-ESTILO.md §13, solo en la tablet) con el estado de los chats de Claude Code en la PC
// (/api/claude). Medio: el chat que más importa; ancho: el resumen y hasta tres chats. No se toca: se responde en la PC.
// Se consulta cada 4 s, solo con el widget a la vista.
(function () {
  'use strict';
  var SK = window.SK, el = {}, D = null, reloj = 0, vuelo = 0, fallos = 0, pintado = '';
  var CADA = 4000;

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

  // ---------- Textos ----------
  function hace(s) { return s < 60 ? SK.t('recién') : s < 3600 ? SK.t('hace {0} min', Math.floor(s / 60)) : s < 86400 ? SK.t('hace {0} h', Math.floor(s / 3600)) : SK.t('hace {0} d', Math.floor(s / 86400)); }
  function mayuscula(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function tardo(s) { return s < 60 ? SK.t('Tardó menos de 1 min') : s < 3600 ? SK.t('Tardó {0} min', Math.round(s / 60)) : SK.t('Tardó {0} h', Math.round(s / 3600)); }
  // Lo que se ve en medio: { estado, titulo, linea, pie }.
  function resumen() {
    var c, e;
    if (fallos > 1) return { estado: 'reposo', titulo: SK.t('Sin conexión'), linea: SK.t('La PC no responde'), pie: '' };
    if (!D) return { estado: 'reposo', titulo: 'Claude', linea: SK.t('Consultando…'), pie: '' };
    if (!D.supported) return { estado: 'reposo', titulo: 'Claude', linea: SK.t('Falta Claude Code en la PC'), pie: '' };
    c = D.chats[0]; e = c ? c.estado : 'reposo';
    if (e === 'espera') return { estado: e, titulo: SK.t('Te está esperando'), linea: c.nombre, pie: c.permiso ? SK.t('Pide permiso en la PC') : SK.t('Respondé en la PC') };
    if (e === 'trabaja') return { estado: e, titulo: SK.t('Trabajando'), linea: c.nombre, pie: mayuscula(hace(c.hace)) };
    if (e === 'listo') return { estado: e, titulo: SK.t('Terminó'), linea: c.nombre, pie: tardo(c.tardo) };
    c = D.ultimo;
    return { estado: e, titulo: SK.t('Sin chats activos'), linea: c ? SK.t('Último: {0}', c.nombre) : '', pie: c ? mayuscula(hace(c.hace)) : '' };
  }
  function titular(v) {
    var n = (D && D.cuenta && D.cuenta[v.estado]) || 0;
    if (fallos > 1 || !D || !D.supported) return v.linea;
    if (v.estado === 'espera') return n > 1 ? SK.t('{0} chats te están esperando', n) : SK.t('Un chat te está esperando');
    if (v.estado === 'trabaja' && n > 1) return SK.t('{0} chats trabajando', n);
    return v.titulo;
  }

  // ---------- Dibujo: solo si cambió algo ----------
  function pintar() {
    var ancho = !el.raiz.classList.contains('medio'), v = resumen(), chats = ancho && D && fallos < 2 ? D.chats : [], firma, p, l;
    firma = JSON.stringify([ancho, v, titular(v), chats.map(function (c) { return [c.nombre, c.carpeta, c.estado, hace(c.hace)]; })]);
    if (firma === pintado) return;
    pintado = firma;
    ['espera', 'trabaja', 'listo', 'reposo'].forEach(function (e) { el.raiz.classList.toggle('en-' + e, v.estado === e); });
    // La mascota se vuelve a dibujar solo al cambiar de estado, para no cortar el movimiento.
    if (el.de !== v.estado + ancho) { el.de = v.estado + ancho; el.fig.innerHTML = mascota(v.estado, ancho ? 124 : 136); }
    p = el.textos; p.textContent = '';
    p.appendChild(SK.texto('div', 'clau-tit', ancho ? titular(v) : v.titulo));
    if (!ancho) { p.appendChild(SK.texto('div', 'clau-linea', v.linea)); p.appendChild(SK.texto('div', 'clau-pie', v.pie)); }
    l = el.lista; l.textContent = '';
    chats.forEach(function (c) {
      var f = l.appendChild(SK.el('div', 'clau-chat')), t = f.appendChild(SK.el('div', 'clau-chat-tx'));
      var txt = { espera: SK.t('Te espera'), trabaja: SK.t('Trabajando'), listo: SK.t('Terminó') }[c.estado];
      t.appendChild(SK.texto('div', 'clau-chat-n', c.nombre));
      t.appendChild(SK.texto('div', 'clau-chat-s', (c.carpeta ? c.carpeta + ' · ' : '') + hace(c.hace)));
      if (txt) f.appendChild(SK.texto('div', 'clau-estado ' + c.estado, txt));
    });
    if (ancho && !chats.length) l.appendChild(SK.texto('div', 'clau-nada', D && D.supported && fallos < 2 ? SK.t('Acá van a aparecer los chats de Claude Code que abras en la PC.') : ''));
  }

  function activo() { return SK.lugares.fijo('claude') && SK.widgets.visible() && !el.raiz.classList.contains('tapado'); }
  function leer() {
    clearTimeout(reloj);
    if (vuelo || !activo()) return;
    vuelo = 1;
    SK.lx('GET', '/api/claude', null, function (s, d) {
      vuelo = 0;
      // puesto: false llega si la PC todavía no guardó el widget: se espera a la próxima.
      if (s === 200 && d) { fallos = 0; if (d.puesto) D = d; } else fallos++;
      if (!activo()) return;
      pintar();
      reloj = setTimeout(leer, CADA);
    });
  }
  // Lo llama inicio.js al ubicar los widgets. El movimiento se corta cuando no se ve.
  function latir() {
    var on = activo();
    clearTimeout(reloj);
    el.raiz.classList.toggle('quieta', !on);
    if (!on) return;
    pintar();
    reloj = setTimeout(leer, D ? SK.ENTRADA : 0);
  }
  SK.wgClaude = { latir: latir, crear: function (raiz) {
    el.raiz = raiz;
    raiz.classList.add('tarjeta');
    raiz.setAttribute('role', 'group');
    raiz.setAttribute('aria-label', 'Claude');
    raiz = el.raiz.appendChild(SK.el('div', 'clau-lado'));
    el.fig = raiz.appendChild(SK.el('div', 'clau-fig'));
    el.textos = raiz.appendChild(SK.el('div', 'clau-textos'));
    el.lista = el.raiz.appendChild(SK.el('div', 'clau-lista'));
    ['pantalla', 'suspension'].forEach(function (n) { SK.on(n, latir); });
    document.addEventListener('visibilitychange', latir);
  } };
})();
