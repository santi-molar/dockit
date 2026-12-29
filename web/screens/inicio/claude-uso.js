// Claude · Uso: widget de Inicio (docs/PLAN-0.6.0.md, etapa 11) con los tokens que escribió Claude Code en la PC (/api/claude/uso). Cuenta lo que
// escribe, incluido lo que piensa, y no lo que lee. Tocarlo abre hoy, semana y mes, con un cuadrado por día.
// Con «Lo que te queda del plan» prendido en /pc (etapa 14), dos barras que se vacían al gastar, en el lugar de los proyectos o de los días.
// Se consulta cada minuto, solo con el widget a la vista.
(function () {
  'use strict';
  var SK = window.SK, T = SK.term, h = T.h, el = {}, D = null, reloj = 0, vuelo = 0, pintado = '', V = null;
  var DIAS = [SK.t('do'), SK.t('lu'), SK.t('ma'), SK.t('mi'), SK.t('ju'), SK.t('vi'), SK.t('sá')];
  var NOMBRES = { hoy: SK.t('hoy'), sem: SK.t('semana'), mes: SK.t('mes') }, per = Object.keys(NOMBRES)[1];   // la ventana abre en la semana
  // Las cifras, en cuadraditos como la mascota: 7 filas; cada número es una fila, de izquierda a derecha en bits.
  var CIFRAS = { 0: [5, 14, 17, 17, 17, 17, 17, 14], 1: [3, 2, 6, 2, 2, 2, 2, 7], 2: [5, 14, 17, 1, 6, 8, 16, 31], 3: [5, 14, 17, 1, 6, 1, 17, 14], 4: [5, 2, 6, 10, 18, 31, 2, 2], 5: [5, 31, 16, 30, 1, 1, 17, 14], 6: [5, 14, 16, 16, 30, 17, 17, 14],
    7: [5, 31, 1, 2, 4, 8, 8, 8], 8: [5, 14, 17, 17, 14, 17, 17, 14], 9: [5, 14, 17, 17, 15, 1, 1, 14], K: [5, 17, 18, 20, 24, 20, 18, 17], M: [5, 17, 27, 21, 21, 17, 17, 17], ',': [2, 0, 0, 0, 0, 0, 1, 2], '.': [1, 0, 0, 0, 0, 0, 0, 1] };
  function cifras(t, lado) {
    var x = 0, d = '', e;
    t.split('').forEach(function (c) {
      var g = CIFRAS[c], y, i;
      for (y = 0; y < 7; y++) for (i = 0; i < g[0]; i++) if (g[y + 1] >> (g[0] - 1 - i) & 1) d += 'M' + (x + i) + ' ' + y + 'h1.04v1.04h-1.04z';
      x += g[0] + 1;
    });
    e = SK.el('div', 't-cifras', '<svg width="' + (x - 1) * lado + '" height="' + 7 * lado + '" viewBox="0 0 ' + (x - 1) + ' 7" shape-rendering="crispEdges" aria-hidden="true"><path d="' + d + '"/></svg>');
    e.setAttribute('aria-label', t); e.setAttribute('role', 'img');
    return e;
  }

  // l: [{ l: nombre, t: tokens }]; ya: la de ahora; filas: cuántos cuadrados de alto; o: { valores, nombres }.
  function barras(l, ya, filas, o) {
    var max = Math.max.apply(null, l.map(function (x) { return x.t; })) || 1;
    return h('t-barras', l.map(function (x, n) {
      var q = x.t ? Math.max(1, Math.round(x.t / max * filas)) : 0, i, c = '';
      for (i = 0; i < filas; i++) c += filas - i <= q ? '<i class="x"></i>' : '<i></i>';
      return h(n === ya ? 't-ya' : '', [o.valores && SK.texto('span', '', T.miles(x.t)), SK.el('div', '', c), o.nombres && SK.texto('span', '', x.l)]);
    }));
  }
  function semana() { return D.sem.barras.map(function (x, n) { return { t: x.t, l: n === 6 ? SK.t('hoy') : DIAS[x.d] }; }); }
  function periodo(k) {
    return D[k] === D.sem ? semana() : D[k].barras.map(function (x, n) { return { t: x.t, l: 'h' in x ? SK.t('{0} h', x.h) : n === 3 ? SK.t('ahora') : (SK.idioma === 'es' ? x.f : [x.f[1], x.f[0]]).join('/') }; });
  }
  function proyectos(l) {
    var t = l.reduce(function (a, x) { return a + x.t; }, 0) || 1;
    return l.map(function (x) { return h('', [h('t-ro t-sep', [h('t-cu t-e', x.n), h('t-n', T.miles(x.t))]), T.cuadros('t-sg', 20, Math.max(1, Math.round(x.t / t * 20)))]); });
  }

  // ---------- Lo que queda del plan ----------
  // x: { queda: %, renovado, en: segundos hasta que se renueva, dia: el de la semana }. corto: en el celular.
  function cuando(x, corto) {
    var p = D.plan, dia;
    if (x.renovado) return SK.t('ya se renovó');
    if (p.viejo) return corto ? T.hace(p.hace) : SK.t('dato de {0}', T.hace(p.hace));
    if (x.en === null) return '';
    if (x.en >= 86400) {
      dia = SK.t('Domingo Lunes Martes Miércoles Jueves Viernes Sábado').split(' ')[x.dia];
      if (SK.idioma === 'es') dia = dia.toLowerCase();
      return corto ? SK.t('el {0}', dia) : x.queda ? SK.t('se renueva el {0}', dia) : SK.t('vuelve el {0}', dia);
    }
    dia = T.tiempo(Math.round(x.en / 60));
    return corto ? SK.t('en {0}', dia) : x.queda ? SK.t('se renueva en {0}', dia) : SK.t('vuelve en {0}', dia);
  }
  function queda(x) { return x.queda ? SK.t('queda {0}%', x.queda) : SK.t('se terminó'); }
  function ventanas() { return [['cinco', SK.t('5 horas'), SK.t('5 h')], ['siete', SK.t('semana'), SK.t('sem')]].filter(function (v) { return D.plan[v[0]]; }); }
  function plan(z) {
    var m = SK.movil, chico = m && (z === 'f' || z === 'm'), fila = m && z === 'f' && !el.angosto, n = chico ? 14 : 20;
    return h('t-pros t-plan' + (fila ? ' en-fila' : el.angosto ? ' angosto' : ''), ventanas().map(function (v) {
      var x = D.plan[v[0]], nombre = v[chico ? 2 : 1], c = D.plan.viejo || x.renovado ? ' viejo' : x.queda < 20 ? ' poco' : '', b = T.cuadros('t-sg', n, x.queda ? Math.max(1, Math.round(x.queda / 100 * n)) : 0), q = T.s('t-n t-queda', queda(x));
      return fila ? h('t-ro' + c, [T.s('t-corto', nombre), h('t-cu', b), q]) : h(c, [h('t-ro t-sep', [h('t-cu t-n', nombre), q]), b, !chico && z !== 'f' && h('t-d t-e t-cuando', cuando(x, m) || '\u00a0')]);
    }));
  }
  function dicho() { return ventanas().map(function (v) { var x = D.plan[v[0]]; return '. ' + v[1] + ': ' + [queda(x), cuando(x)].filter(Boolean).join(', '); }).join(''); }

  // ---------- Widget ----------
  function pintar() {
    var z = el.z, m = SK.movil, f = JSON.stringify([z, el.angosto, D]), chico = m && z === 'm', una = z === 'f', cab, e, p;
    if (f === pintado) return;
    pintado = f;
    el.raiz.textContent = '';
    if (!D || !D.activo || (D.leyendo && !D.sem.total)) {
      el.raiz.appendChild(h('t-nada', [h('t-n', SK.t('uso de Claude')), h('t-d', !D ? SK.t('Consultando…') : D.activo ? SK.t('Leyendo las conversaciones por primera vez…') : SK.t('Prendé «Detalle y uso» en la PC, en Conexiones.'))]));
      return;
    }
    p = D.plan && !D.plan.pide ? plan(z) : null;
    cab = h('t-total', [h('t-d', p && una && m ? SK.t('hoy') : SK.t('tokens hoy')), cifras(T.miles(D.hoy.total), chico ? 4 : m ? 5 : 7)]);
    e = T.b('t-uso ' + z + (p ? ' con-plan' : ''), [z === 'a' ? h('t-cl', [cab, barras(semana(), 6, 12, { nombres: true })]) : cab,
      p ? p : z === 'a' ? h('t-pros', proyectos(D.sem.proyectos)) : una || chico ? barras(semana().slice(2), 4, una && m ? 5 : 6, { nombres: una && !m }) : barras(semana(), 6, 12, { nombres: true })], abrir, SK.t('Uso de Claude: {0} tokens hoy', T.miles(D.hoy.total)) + (p ? dicho() : ''));
    el.raiz.appendChild(e);
  }
  function activo() { return SK.lugares.fijo('uso') && SK.widgets.visible() && !el.raiz.classList.contains('tapado'); }
  function leer() {
    clearTimeout(reloj);
    if (vuelo || !activo()) return;
    vuelo = 1;
    SK.lx('GET', '/api/claude/uso', null, function (s, d) {
      vuelo = 0;
      if (s === 200 && d) { D = d; if (V) V(); }
      if (!activo()) return;
      pintar();
      reloj = setTimeout(leer, D && D.activo && !D.leyendo && !(D.plan && D.plan.pregunta) ? 60000 : 5000);
    });
  }
  function latir() { clearTimeout(reloj); if (!activo()) return; pintar(); reloj = setTimeout(leer, D ? SK.ENTRADA : 0); }

  // ---------- Hoy, semana y mes ----------
  function abrir() {
    var e = T.ventana('t-ventana-uso', SK.t('uso de Claude'), function () { V = null; }), firma = '';
    function dato(n, v) { return h('t-ro', [h('t-d t-cu', n), h('t-n', v + '')]); }
    V = function () {
      var p = D[per], f = per + JSON.stringify(D), m = SK.movil, calor, i;
      if (f === firma) return;
      firma = f;
      e.textContent = '';
      e.appendChild(h('t-tb', [h('t-n t-nom', SK.t('uso de Claude')), h('t-tm', Object.keys(NOMBRES).map(function (x) {
        var k = T.b('', NOMBRES[x], function () { per = x; V(); });
        k.setAttribute('aria-pressed', per === x ? 'true' : 'false');
        return k;
      })), T.cerrar(e)]));
      e.appendChild(h('t-bd', [h('t-cl', [m ? h('t-ro', [h('t-cu', cifras(T.miles(p.total), 5)), h('t-d', SK.t('{0} chats', p.chats) + ' · ' + T.tiempo(p.min))]) : h('', [h('t-d t-sep', SK.t('tokens que escribió')), cifras(T.miles(p.total), 8)]),
        barras(periodo(per), p.ya, m ? 11 : 12, { valores: true, nombres: true })]), h('t-info', [h('t-d', SK.t('por proyecto'))].concat(p.proyectos.length ? proyectos(p.proyectos) : h('', SK.t('Nada todavía'))))]));
      if (m) return;
      calor = '';
      for (i = 0; i < D.cuadros.length; i++) calor += '<i class="n' + D.cuadros.charAt(i) + '"></i>';
      e.appendChild(h('t-ra', h('t-ro', [SK.el('div', 't-calor', calor), h('t-datos', [dato(SK.t('chats'), p.chats), dato(SK.t('tiempo'), T.tiempo(p.min)), dato(SK.t('días seguidos'), D.seguidos)])])));
    };
    V();
  }
  SK.wgUso = { latir: latir, poner: function (c) { el.z = c.z; el.angosto = SK.movil && c.w < (c.z === 'f' ? 320 : 150); if (D) pintar(); }, crear: function (raiz) {
    el.raiz = raiz; el.z = 'a';
    raiz.classList.add('ter');
    ['pantalla', 'suspension'].forEach(function (n) { SK.on(n, latir); });
    document.addEventListener('visibilitychange', latir);
  } };
})();
