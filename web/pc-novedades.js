// Las novedades de cada versión: solas una vez, después de actualizar; siempre, en General › Versión; y antes de actualizar, lo
// que se publicó en GitHub. Los textos están en novedades.json, que se baja recién al abrir la ventana (server: modules/instalacion/novedades.js).
(function () {
  'use strict';
  var SK = window.SK, d = SK.$('novedades'), D = null, sola = false, REPO = 'https://github.com/santi-molar/dockit/releases', ANTERIORES = 5;
  function svg(s) { return '<svg width="72" height="72" viewBox="0 0 72 72" aria-hidden="true">' + s + '</svg>'; }
  var DIBUJOS = {
    pomodoro: svg('<circle cx="36" cy="36" r="23" fill="none" stroke="#3a3942" stroke-width="6"/><circle cx="36" cy="36" r="23" fill="none" stroke="#34d399" stroke-width="6" stroke-linecap="round" stroke-dasharray="108 145" transform="rotate(-90 36 36)"/><text x="36" y="42.5" text-anchor="middle" font-size="18" font-weight="600" fill="#f4f3f7">19</text>'),
    bateria: svg('<rect x="31" y="13" width="10" height="6" rx="2" fill="#8ee0a8"/><rect x="23" y="18" width="26" height="41" rx="8" fill="#3a3942"/><path d="M23 34h26v17a8 8 0 0 1-8 8H31a8 8 0 0 1-8-8z" fill="#8ee0a8"/>'),
    pc: svg('<rect x="14" y="14" width="19" height="44" rx="8" fill="#3a3942"/><path d="M14 36h19v14a8 8 0 0 1-8 8h-3a8 8 0 0 1-8-8z" fill="#a8c7fa"/><rect x="39" y="14" width="19" height="20" rx="8" fill="#ffb68a"/><rect x="39" y="38" width="19" height="20" rx="10" fill="#4a2321"/><path d="M48.5 43v5M45.3 45.3a4.5 4.5 0 1 0 6.4 0" fill="none" stroke="#ffb4ab" stroke-width="1.8" stroke-linecap="round"/>'),
    fotos: svg('<rect x="21" y="13" width="38" height="38" rx="9" fill="#3a3942"/><clipPath id="nov-foto"><rect x="13" y="21" width="38" height="38" rx="9"/></clipPath><g clip-path="url(#nov-foto)"><path fill="#a8c7fa" d="M13 21h38v38H13z"/><circle cx="40" cy="31" r="4.5" fill="#fff0c9"/><path fill="#34d399" d="M13 50l11-13 8 9 6-6 13 12v7H13z"/></g>'),
    mate: leyendo
  };
  // El mismo del widget, sin patio: un recorte de 38 × 38 cuadraditos.
  function leyendo() {
    var M = SK.MATE, m = SK.mate, x = m.lienzo(M), z = 72 / 38;
    m.pintar(x, M, m.grilla(M, { patio: null, fecha: '', pose: 'leeI' }), m.colores(M, 'dia', 'bordo', '#34d399'));
    x.style.width = M.W * z + 'px'; x.style.height = M.H * z + 'px'; x.style.left = -15 * z + 'px'; x.style.top = -13 * z + 'px';
    return x;
  }

  // ---------- Piezas ----------
  function boton(clase, texto, fn) { var b = SK.texto('button', clase, texto); b.type = 'button'; b.addEventListener('click', fn); return b; }
  // Los títulos van en negrita: «**Título.** Línea».
  function lista(caja, l) {
    var u = caja.appendChild(SK.el('ul', 'nov-lista'));
    l.forEach(function (t) {
      var m = /^\*\*(.+?)\*\*(.*)$/.exec(t), li = u.appendChild(SK.el('li'));
      if (m) { li.appendChild(SK.texto('b', '', m[1])); li.appendChild(SK.texto('span', '', m[2])); } else li.textContent = t;
    });
  }
  function novedad(caja, n) {
    var f = caja.appendChild(SK.el('div', 'nov')), t = n[SK.idioma], i = f.appendChild(SK.el('span', 'nov-dibujo')), x = DIBUJOS[n.dibujo], p = (n.probar || 'w:').split(':'), s;
    if (typeof x === 'function') i.appendChild(x()); else if (x) i.innerHTML = x;
    else { s = SK.seccion(p[0] === 's' ? p[1] : 'personalizacion'); i.className += ' nov-icono'; i.innerHTML = SK.icono(s[3], 36); i.style.color = 'var(--' + s[4] + ')'; }
    x = f.appendChild(SK.el('div', 'nov-texto'));
    x.appendChild(SK.texto('b', '', t[0])); x.appendChild(SK.texto('p', '', t[1]));
    if (!n.probar) return;
    f.appendChild(boton('nov-probar', SK.t('Probarlo'), function () {
      d.close();
      if (p[0] === 'w') SK.mostrarWidget(p[1]); else location.replace('#' + p[1]);
    })).setAttribute('aria-label', SK.t('Probar: {0}', t[0]));
  }
  // Todo lo de una versión en renglones, para las anteriores.
  function renglones(v) {
    return (v.novedades || []).map(function (n) { return '**' + n[SK.idioma][0] + '.** ' + n[SK.idioma][1]; }).concat(v.otros ? v.otros[SK.idioma] : []);
  }
  function arreglos(caja, v) {
    (v.arreglos || []).forEach(function (a) { caja.appendChild(SK.texto('h4', '', SK.t('Arreglos de la {0}', a.v))); lista(caja, a[SK.idioma]); });
  }
  function plegada(caja, v) {
    var b = caja.appendChild(boton('nov-anterior', '', function () { var si = c.hidden; c.hidden = !si; b.setAttribute('aria-expanded', String(si)); })), c = caja.appendChild(SK.el('div', 'nov-dentro'));
    b.appendChild(SK.texto('b', '', v.v)); b.appendChild(SK.el('span', '', SK.icono('abajo', 20)));
    b.setAttribute('aria-expanded', 'false'); c.hidden = true;
    arreglos(c, v);
    if (v.arreglos) c.appendChild(SK.texto('h4', '', SK.t('Lo nuevo de la {0}', v.v)));
    lista(c, renglones(v));
  }

  // El saludo de año nuevo, el 31/12/2026 y el 1/1/2027. El GIF dice «¡Feliz 2027!» y otros textos en español: en inglés, solo el dibujo.
  function saludo(caja, hoy) {
    var f, i;
    if ([20261231, 20270101].indexOf(hoy.getFullYear() * 10000 + (hoy.getMonth() + 1) * 100 + hoy.getDate()) < 0) return;
    f = caja.appendChild(SK.el('div', 'nov-saludo' + (SK.idioma === 'es' ? '' : ' sin-texto')));
    f.appendChild(SK.texto('b', '', SK.t('¡Feliz año nuevo!')));
    i = f.appendChild(SK.el('span')).appendChild(new Image());
    i.alt = ''; i.width = 290; i.height = 380; i.src = '/assets/feliz-2027.gif';
  }

  // ---------- La ventana ----------
  // El título y los botones quedan fijos; se desplaza lo del medio, que es lo que devuelve.
  function armar(titulo, bajada, botones) {
    var c, f;
    d.textContent = '';
    d.appendChild(SK.texto('h2', '', titulo)).id = 'nov-titulo';
    d.appendChild(SK.texto('p', 'nov-bajada', bajada));
    c = d.appendChild(SK.el('div', 'nov-medio'));
    c.tabIndex = -1;
    f = d.appendChild(SK.el('div', 'fila'));
    botones.forEach(function (b) { f.appendChild(b); });
    return c;
  }
  function mostrar(foco) { d.showModal(); foco.focus({ preventScroll: true }); }
  function cerrar() { d.close(); }

  // faltan: las versiones sin ver, si se abre sola. Si no, la última que trajo novedades.
  function ventana(version, faltan) {
    var v = D.versiones, ve = v.filter(function (x, i) { return faltan ? faltan.indexOf(x.v) >= 0 : !i; }), n = [version].concat(ve.slice(1).map(function (x) { return x.v; })), listo = boton('boton principal', SK.t('Listo'), cerrar), c, a, viejas;
    c = armar(faltan ? SK.t('Qué hay de nuevo') : SK.t('Novedades'), 'Dockit ' + (n.length > 1 ? SK.t('{0} y {1}', n.slice(0, -1).join(', '), n[n.length - 1]) : n[0]), [listo]);
    saludo(c, new Date());
    ve.forEach(function (x) {
      arreglos(c, x);
      if (ve.length > 1 || x.arreglos) c.appendChild(SK.texto('h3', '', x.v));
      (x.novedades || []).forEach(function (y) { novedad(c, y); });
      if (!x.otros) return;
      if (x.novedades) c.appendChild(SK.texto('h4', '', SK.t('Otros cambios')));
      lista(c, x.otros[SK.idioma]);
    });
    viejas = v.slice(v.indexOf(ve[ve.length - 1]) + 1).slice(0, ANTERIORES);
    if (viejas.length) c.appendChild(SK.texto('h4', '', SK.t('Versiones anteriores')));
    viejas.forEach(function (x) { plegada(c, x); });
    a = c.appendChild(SK.el('p', 'nov-github')).appendChild(SK.texto('a', '', SK.t('Todas las versiones, en GitHub')));
    a.href = REPO; a.target = '_blank'; a.rel = 'noopener';
    mostrar(listo);
  }
  function abrir(version, faltan) {
    if (!D) return SK.lx('GET', '/novedades.json', null, function (s, x) {
      if (s !== 200 || !x) { if (!faltan) SK.pc.avisar(SK.t('No se pudieron leer las novedades')); return; }
      D = x; abrir(version, faltan);
    });
    if (document.querySelector('dialog[open]')) return;   // se abrió otra mientras bajaba: la próxima
    sola = !!faltan;
    ventana(version, faltan);
  }
  // Se dan por vistas al cerrarla, de la forma que sea; si Dockit se cierra antes, vuelve a salir.
  d.addEventListener('close', function () {
    if (!sola) return;
    sola = false; visto = true;
    SK.lx('POST', '/api/instalacion/vistas', null, function () {});
  });

  var visto = false;
  SK.novedades = {
    abrir: abrir,
    // La llama pc-config.js con cada lectura: con otra ventana abierta, espera.
    pendientes: function (version, l) { if (!visto && l && l.length && !document.querySelector('dialog[open]')) abrir(version, l); },
    // Antes de actualizar: lo que dice GitHub, solo texto.
    antes: function (nueva, version, l, actualizar) {
      var si = boton('boton principal', SK.t('Actualizar'), function () { d.close(); actualizar(); });
      lista(armar(SK.t('Qué trae la {0}', nueva), SK.t('Ahora tenés la {0}.', version), [boton('boton', SK.t('Ahora no'), cerrar), si]), l);
      mostrar(si);
    }
  };
})();
