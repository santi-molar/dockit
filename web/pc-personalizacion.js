// Personalización en la página de la PC (/pc). Dos partes: Inicio, qué hay en cada dispositivo y dónde (pc-organizar.js), y Aspecto: tema de
// color, tamaño de la letra y cuándo se suspende. Es una sola para todos los dispositivos (server/config.js, interfaz), que la toman solos
// (nucleo/preferencias.js). Cada cambio se ve enseguida y se guarda después: si no se pudo, vuelve a lo guardado.
(function () {
  'use strict';
  var SK = window.SK, raiz = SK.$('personalizacion');
  // Los de styles/temas.css, con sus nombres. Dockit (los verdes del logo) es el de tokens.css.
  var TEMAS = [
    ['dockit', 'Dockit'], ['lavanda', SK.t('Lavanda')], ['cielo', SK.t('Cielo')], ['turquesa', SK.t('Turquesa')], ['menta', SK.t('Menta')],
    ['lima', SK.t('Lima')], ['durazno', SK.t('Durazno')], ['rosa', SK.t('Rosa')], ['grafito', SK.t('Grafito')]
  ];
  // C: la configuración guardada; I: la interfaz como se ve, con los cambios que todavía se están guardando (cola).
  var C = null, I = null, cola = [], enviando = false, guardar = null, solapa = 'inicio', el = {};
  var PL = null, plNota = '', plPidiendo = false;   // las playlists de la cuenta: se piden una vez

  // Al conectar o desconectar la cuenta (pc-config.js) se vuelven a pedir.
  SK.olvidarPlaylists = function () { PL = null; plNota = ''; };

  // Si el widget de notas está puesto en alguno de los dos: sin él, su sección no aparece (pc-nav.js).
  SK.hayNotas = function (i) { var Q = SK.cuadricula; return !!Q.donde(Q.de(i, []), 'notas') || !!Q.dondeCelular(i, 'notas'); };

  function notas() { SK.seccionNotas(SK.hayNotas(I)); SK.medidaNotas(I); }

  // La llama pc-config.js cada vez que lee o guarda la configuración. fn(cambio, listo, fin): la guarda.
  SK.personalizacion = function (config, fn) {
    var antes = JSON.stringify([I, C && [C.discord, C.clima, C.claude]]);
    C = config; guardar = fn;
    if (!cola.length && !enviando) I = JSON.parse(JSON.stringify(C.interfaz));
    if (!el.inicio) crear();
    notas();
    if (antes !== JSON.stringify([I, [C.discord, C.clima, C.claude]])) pintar();
  };

  var SUYO = { inicio: 1, ocultar: 1, disenos: 1, discordAbre: 1, discord: 1 };   // va por dispositivo: { tablet, celular }, uno o los dos
  function cambiar(x) {
    Object.keys(x).forEach(function (k) {
      if (!SUYO[k]) { I[k] = x[k]; return; }
      Object.keys(x[k]).forEach(function (d) { I[k][d] = x[k][d]; });
    });
    notas();
    cola.push(x);
    pintar();
    mandar();
  }
  // De a uno y en orden.
  function mandar() {
    var bien = false;
    if (enviando || !cola.length) return;
    enviando = true;
    guardar({ interfaz: cola[0] }, null, function (s) {
      enviando = false; bien = s === 200;
      if (bien) cola.shift(); else cola = [];
      if (cola.length) return mandar();
      if (!bien) { I = JSON.parse(JSON.stringify(C.interfaz)); notas(); SK.organizador.olvidar(); pintar(); }
    });
  }

  function crear() {
    var g = raiz.appendChild(SK.el('div', 'segmentos ps-solapas'));
    g.setAttribute('role', 'group'); g.setAttribute('aria-label', SK.t('Qué se personaliza'));
    el.solapas = [['inicio', SK.t('Inicio')], ['aspecto', SK.t('Aspecto')]].map(function (x) {
      var b = g.appendChild(SK.texto('button', '', x[1]));
      b.type = 'button'; b._k = x[0];
      b.addEventListener('click', function () { solapa = x[0]; pintar(); document.querySelector('main').scrollTop = 0; });
      return b;
    });
    el.inicio = raiz.appendChild(SK.el('div', 'ps-inicio'));
    el.aspecto = raiz.appendChild(SK.el('div', 'ps-aspecto'));
    SK.organizador.crear(el.inicio, { interfaz: function () { return I; }, config: function () { return C; }, cambiar: cambiar, estilos: estilos, opciones: opciones, discord: discord, cumple: function () { return cal.abierto && cal.ver && !!I.mate.cumple; } });
  }
  function pintar() {
    el.solapas.forEach(function (b) { b.setAttribute('aria-pressed', b._k === solapa ? 'true' : 'false'); });
    el.inicio.hidden = solapa !== 'inicio'; el.aspecto.hidden = solapa !== 'aspecto';
    if (solapa === 'inicio') SK.organizador.pintar(); else aspecto();
  }

  // «Probarlo», en las novedades: el panel del widget, en Personalización › Inicio.
  SK.mostrarWidget = function (id) {
    location.replace('#personalizacion');
    if (!I || !SK.pc.accesos()) return;
    solapa = 'inicio';
    setTimeout(function () { pintar(); SK.organizador.verPanel(id); }, 0);   // con la sección ya a la vista
  };

  // ---------- Piezas ----------
  function boton(caja, clase, texto, k, si, fn) {
    var b = caja.appendChild(SK.texto('button', clase, texto));
    b.type = 'button';
    b.setAttribute('data-clave', k);
    if (si !== null) b.setAttribute('aria-pressed', si ? 'true' : 'false');
    b.addEventListener('click', fn);
    return b;
  }
  function chips(caja, nombre, k, lista, elegido, fn) {
    var g = caja.appendChild(SK.el('div', 'chips'));
    g.setAttribute('role', 'group'); g.setAttribute('aria-label', nombre);
    lista.forEach(function (x) { boton(g, 'chip', x[1], k + '-' + x[0], x[0] === elegido, function () { if (x[0] !== elegido) fn(x[0]); }); });
    return g;
  }
  // Un texto y lo suyo a la derecha. chico: la aclaración de abajo.
  function fila(caja, texto, chico) {
    var f = caja.appendChild(SK.el('div', 'ps-fila')), t = f.appendChild(SK.el('div'));
    t.appendChild(SK.texto(chico ? 'b' : 'span', '', texto));
    if (chico) t.appendChild(SK.texto('small', '', chico));
    return f;
  }
  function llave(caja, texto, chico, k, si, fn) {
    var b = boton(fila(caja, texto, chico), 'interruptor', '', k, null, fn);
    b.appendChild(SK.el('i'));
    b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', si ? 'true' : 'false'); b.setAttribute('aria-label', texto);
  }
  function relojes(caja, elegido, fn) {
    var g = caja.appendChild(SK.el('div', 'ps-relojes'));
    g.setAttribute('role', 'group'); g.setAttribute('aria-label', SK.t('Estilo del reloj'));
    SK.relojPC.ESTILOS.forEach(function (e) {
      var b = boton(g, '', '', 'reloj-' + e[0], e[0] === elegido, function () { if (e[0] !== elegido) fn(e[0], e[1]); });
      b.innerHTML = SK.relojPC.tarjeta(e[0]);
      b.title = e[1]; b.setAttribute('aria-label', e[1]);
    });
  }

  // ---------- Lo de cada widget, en el panel de Inicio ----------
  function con(de, x) { var n = {}; [de, x].forEach(function (o) { Object.keys(o).forEach(function (k) { n[k] = o[k]; }); }); return n; }
  function conMate(x) { return con(I.mate, x); }
  function conPomodoro(x) { return con(I.pomodoro, x); }
  // Lo que se elige también antes de agregarlo: el estilo del reloj, el lugar y el cuero del mate, el pomodoro en pantalla completa y las
  // fotos. z: el tamaño.
  function estilos(p, id, z) {
    var g, hacer = SK.organizador.hacer;
    if (id === 'reloj') {
      p.appendChild(SK.texto('h3', '', SK.t('Estilo')));
      relojes(p, I.reloj === 'ninguno' ? I.relojSus : I.reloj, function (v, n) { hacer({ reloj: v }, SK.t('Reloj {0}.', n), SK.t('También en la suspensión.')); });
      p.appendChild(SK.texto('p', 'nota', SK.t('También es el de la suspensión, en grande.')));
      llave(p, SK.t('Mostrar el clima'), '', 'reloj-clima', I.relojClima, function () { hacer({ relojClima: !I.relojClima }); });
    }
    if (id === 'pomodoro') llave(p, SK.t('Pantalla completa al enfocarte'), SK.t('Tapa Inicio y no muestra avisos hasta el descanso.'), 'pom-pleno', !!I.pomodoro.pleno, function () { hacer({ pomodoro: conPomodoro({ pleno: !I.pomodoro.pleno }) }); });
    if (id === 'fotos') SK.album.dibujar(p, { f: I.fotos, z: z, chips: chips });
    if (id !== 'mate') return;
    p.appendChild(SK.texto('h3', '', SK.t('Lugar')));
    g = p.appendChild(SK.el('div', 'ps-mate'));
    g.setAttribute('role', 'group'); g.setAttribute('aria-label', SK.t('Lugar'));
    [['galeria', SK.t('Galería')], ['aljibe', 'Aljibe'], ['fogon', SK.t('Fogón')]].forEach(function (x) {
      var b = boton(g, 'ps-patio', '', 'patio-' + x[0], I.mate.patio === x[0], function () { if (I.mate.patio !== x[0]) hacer({ mate: conMate({ patio: x[0] }) }); });
      b.appendChild(SK.miniMate({ patio: x[0], cuero: I.mate.cuero }, 143, 167, 76 / 143));
      b.appendChild(SK.texto('span', '', x[1]));
    });
    p.appendChild(SK.texto('h3', '', SK.t('Cuero')));
    g = p.appendChild(SK.el('div', 'ps-cueros'));
    g.setAttribute('role', 'group'); g.setAttribute('aria-label', SK.t('Cuero'));
    [['bordo', SK.t('Bordó')], ['suela', SK.t('Suela')], ['negro', SK.t('Negro')], ['verde', SK.t('Verde')]].forEach(function (x) {
      var b = boton(g, '', '', 'cuero-' + x[0], I.mate.cuero === x[0], function () { if (I.mate.cuero !== x[0]) hacer({ mate: conMate({ cuero: x[0] }) }); });
      b.style.background = SK.MATE.cueros[x[0]].split(' ')[0];
      b.title = x[1]; b.setAttribute('aria-label', x[1]);
    });
  }
  function opciones(p, id, a, d) {
    if (id === 'reloj') estilos(p, id);
    if (id === 'fotos') estilos(p, id, SK.organizar.donde(d, id).x.z);
    if (id === 'pomodoro') pomodoro(p);
    if (id === 'mate') mate(p); else cal.abierto = false;
    if (id === 'bateria') bateria(p); else bt.ed = null;
    if (id === 'spotify' && !d.movil) playlists(p);
    if (id === 'clima') ir(p, SK.t('Cambiar la ciudad'), 'general');
    if (id === 'notas') ir(p, SK.t('Ir a Notas'), 'notas');
    if (!a) return;
    if (!d.movil && C.discord) llave(p, SK.t('Favorito'), SK.t('Queda a la vista cuando se abre Discord. Hasta 4.'), 'favorito', a.favorito, function () { SK.organizador.fijar(); SK.pc.favorito(a.id); });
    ir(p, SK.t('Editar en Accesos'), 'accesos', a.id);
  }
  function ir(p, texto, seccion, acceso) { boton(p, 'boton ps-ir', texto, 'ir', null, function () { if (acceso) SK.pc.elegir(acceso); location.replace('#' + seccion); }); }
  // Discord al usarlo. d: { dev, abre, como: { t, l, pe, so }, poner(cambio, b, t), abrir(si), lugar() }, de pc-organizar.js.
  function discord(p, d) {
    var g, D = d.como, tablet = d.dev === 'tablet';
    function muestra(k) {
      return function () {
        var x = { pe: D.pe, so: D.so };
        x[k] = !x[k];
        if (x.pe || x.so) d.poner(x); else d.poner({ t: 1, pe: true, so: true }, SK.t('Pasó a Simple.'), SK.t('Sin personas ni sonidos, el panel es solo botones.'));
      };
    }
    llave(p, SK.t('Abrir su panel en Inicio'), '', 'discord-abre', d.abre, function () { d.abrir(!d.abre); });
    if (!d.abre) return;
    p.appendChild(SK.texto('h3', '', SK.t('Tamaño del panel')));
    g = p.appendChild(SK.el('div', 'ps-tamanos'));
    [[2, SK.t('Completo')], [1, SK.t('Simple')]].forEach(function (x) {
      var b = boton(g, '', '', 'dc-t' + x[0], D.t === x[0], function () { if (D.t !== x[0]) d.poner({ t: x[0] }); }), i = b.appendChild(SK.el('i'));
      i.style.width = x[0] === 2 && !tablet ? '72px' : '52px'; i.style.height = x[0] === 1 ? '13px' : tablet ? '26px' : '34px';
      b.appendChild(SK.texto('span', '', x[1]));
    });
    if (tablet && D.t === 2) {
      p.appendChild(SK.texto('h3', '', SK.t('Qué muestra')));
      llave(p, SK.t('Personas del canal'), '', 'dc-personas', D.pe, muestra('pe'));
      llave(p, SK.t('Sonidos'), '', 'dc-sonidos', D.so, muestra('so'));
    }
    if (!tablet && D.t === 2) return;   // ocupa la pantalla entera
    p.appendChild(SK.texto('h3', '', SK.t('Dónde se abre')));
    d.lugar();
    boton(p, 'chip ps-automatico', SK.t('Que elija {0}', 'Dockit'), 'dc-auto', !D.l, function () { if (D.l) d.poner({ l: null }); });
  }
  // Patio, cuero, cumpleaños y lo demás. El calendario ocupa el lugar de las opciones, y la vista muestra el mate vestido.
  var MESES = SK.t('enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre').split(' '), cal = { abierto: false, mes: 0, ver: false };
  function mate(p) {
    var b, c = I.mate.cumple;
    function pon(x) { cambiar({ mate: conMate(x) }); }
    if (cal.abierto) return calendario(p, pon);
    estilos(p, 'mate');
    b = boton(p, 'ps-uso ps-cumple', '', 'cumple', null, function () { cal.abierto = true; cal.ver = !!c; cal.mes = c ? c[0] - 1 : new Date().getMonth(); pintar(); });
    b.appendChild(SK.texto('span', '', SK.t('Tu cumpleaños')));
    b.appendChild(SK.texto('span', '', c ? SK.t('{0} de {1}', c[1], MESES[c[0] - 1]) : SK.t('Elegir')));
    b.insertAdjacentHTML('beforeend', SK.icono('flecha-derecha', 18));
    llave(p, SK.t('Vestirlo en las otras fechas'), '', 'mate-fechas', I.mate.fechas, function () { pon({ fechas: !I.mate.fechas }); });
    llave(p, SK.t('Que chusmee los avisos'), '', 'mate-avisos', I.mate.avisos, function () { pon({ avisos: !I.mate.avisos }); });
  }
  function calendario(p, pon) {
    var c = I.mate.cumple, g, i, n;
    function flecha(icono, texto, k, d) { var b = boton(g, '', '', k, null, function () { cal.mes = (cal.mes + d) % 12; pintar(); }); b.innerHTML = SK.icono(icono, 20); b.setAttribute('aria-label', texto); }
    p.appendChild(SK.texto('h3', '', SK.t('Tu cumpleaños')));
    g = p.appendChild(SK.el('div', 'ps-mes'));
    flecha('flecha-izquierda', SK.t('Mes anterior'), 'mes-antes', 11);
    g.appendChild(SK.texto('b', '', MESES[cal.mes].charAt(0).toUpperCase() + MESES[cal.mes].slice(1)));
    flecha('flecha-derecha', SK.t('Mes siguiente'), 'mes-sigue', 1);
    g = p.appendChild(SK.el('div', 'ps-dias'));
    function dia(d) {
      var b = boton(g, '', String(d), 'dia-' + d, !!c && c[0] === cal.mes + 1 && c[1] === d, function () { cal.ver = true; pon({ cumple: [cal.mes + 1, d] }); });
      b.setAttribute('aria-label', SK.t('{0} de {1}', d, MESES[cal.mes]));
    }
    n = new Date(2024, cal.mes + 1, 0).getDate();   // con 29 de febrero
    for (i = 1; i <= n; i++) dia(i);
    n = c && SK.t('{0} de {1}', c[1], MESES[c[0] - 1]);
    p.appendChild(SK.texto('p', 'nota ps-frase', !c ? SK.t('Elegí el día. El año no hace falta.') : c[0] === 2 && c[1] === 29 ? SK.t('Lo festeja el {0}, o el 28 si no hay 29.', n) : SK.t('Lo festeja el {0} en la tablet y el celular.', n))).setAttribute('role', 'status');
    g = p.appendChild(SK.el('div', 'ps-botones'));
    if (c) {
      boton(g, 'boton', cal.ver ? SK.t('Volver al patio') : SK.t('Ver cómo queda'), 'cal-ver', null, function () { cal.ver = !cal.ver; pintar(); });
      boton(g, 'boton', SK.t('Borrar'), 'cal-borrar', null, function () { cal.ver = false; pon({ cumple: null }); });
    }
    boton(g, 'boton', SK.t('Listo'), 'cumple', null, function () { cal.abierto = false; pintar(); });
  }
  // Los dispositivos que se vieron: cuáles se muestran y con qué nombre. No van en la configuración: los guarda modules/bateria.
  // l: la lista de la PC; at: cuándo se pidió; ed: el que se está nombrando, { id, n }.
  var bt = { l: null, at: 0, ed: null, pide: false };
  function bateria(p) {
    p.appendChild(SK.texto('h3', '', SK.t('Dispositivos')));
    if (Date.now() - bt.at > 60000) pedirBateria();
    if (!bt.l) { p.appendChild(SK.texto('p', 'nota ps-bt-nota', SK.t('Buscando…'))); return; }
    bt.l.forEach(function (x) {
      var f = p.appendChild(SK.el('div', 'ps-bt')), ed = bt.ed && bt.ed.id === x.id, t, b, estado = x.p === null ? SK.t('Apagado') : x.c ? SK.t('{0} % · cargando', x.p) : x.p + ' %';
      f.innerHTML = SK.icono(x.t || 'bateria', 26);
      if (ed) {
        t = f.appendChild(SK.el('input'));
        t.type = 'text'; t.maxLength = 24; t.value = bt.ed.n; t.placeholder = x.n; t.autocomplete = 'off'; t.spellcheck = false;
        t.setAttribute('aria-label', SK.t('Nombre de {0}', x.n)); t.setAttribute('data-clave', 'bt-nombre');
        t.addEventListener('input', function () { bt.ed.n = t.value; });
        t.addEventListener('keydown', function (e) { if (e.key === 'Enter') listo(); else if (e.key === 'Escape') { e.stopPropagation(); bt.ed = null; pintar(); } });
      } else {
        t = f.appendChild(SK.el('div'));
        t.appendChild(SK.texto('b', 'recorte', x.n));
        t.appendChild(SK.texto('small', '', estado));
      }
      function listo() { var n = bt.ed.n.trim(); bt.ed = null; pintar(); if (n !== x.propio) cambiarBateria({ id: x.id, nombre: n }); }
      b = boton(f, 'ps-lapiz' + (ed ? ' si' : ''), '', 'bt-lapiz-' + x.id, null, function () {
        if (ed) return listo();
        bt.ed = { id: x.id, n: x.propio || x.n }; pintar();
        t = raiz.querySelector('[data-clave="bt-nombre"]'); if (t) { t.focus(); t.select(); }
      });
      b.innerHTML = SK.icono(ed ? 'tilde' : 'lapiz', 20);
      b.setAttribute('aria-label', ed ? SK.t('Listo') : SK.t('Cambiar el nombre de {0}', x.n)); b.title = b.getAttribute('aria-label');
      b = boton(f, 'interruptor', '', 'bt-si-' + x.id, null, function () { cambiarBateria({ id: x.id, si: !x.si }); });
      b.appendChild(SK.el('i'));
      b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', x.si ? 'true' : 'false'); b.setAttribute('aria-label', SK.t('Mostrar {0}', x.n));
    });
    p.appendChild(SK.texto('p', 'nota ps-bt-nota', bt.l.length ? SK.t('No todos los dispositivos informan su batería.') : SK.t('No encontramos dispositivos que informen su batería.')));
  }
  function tomarBateria(s, d) { if (s === 200 && d && d.l && (d.puesto || d.l.length)) { bt.l = d.l; if (d.puesto) bt.at = Date.now(); } }
  function pedirBateria() {
    if (bt.pide) return;
    bt.pide = true;
    SK.lx('GET', '/api/bateria/dispositivos', null, function (s, d) {
      var antes = JSON.stringify(bt.l);
      bt.pide = false;
      bt.at = Date.now() - 58000;   // si falló, o si el widget todavía se está guardando, en 2 segundos
      tomarBateria(s, d);
      if (!d || !d.puesto) setTimeout(function () { if (raiz.querySelector('.ps-bt-nota')) pintar(); }, 2100);
      if (antes !== JSON.stringify(bt.l)) pintar();
    });
  }
  function cambiarBateria(x) { SK.lx('POST', '/api/bateria/dispositivos', x, function (s, d) { tomarBateria(s, d); if (s !== 200) SK.organizador.avisar(SK.msg(s)); else pintar(); }); }
  // Tres combinaciones, cada tiempo y la pantalla completa.
  function pomodoro(p) {
    var P = I.pomodoro;
    p.appendChild(SK.texto('h3', '', SK.t('Tiempos')));
    chips(p, SK.t('Tiempos'), 'pom', [['25-5', '25 / 5'], ['50-10', '50 / 10'], ['15-3', '15 / 3']], P.foco + '-' + P.corto, function (v) { v = v.split('-'); cambiar({ pomodoro: conPomodoro({ foco: +v[0], corto: +v[1] }) }); });
    [['foco', SK.t('Enfoque'), 5, 90, 5], ['corto', SK.t('Descanso'), 1, 30, 1], ['rondas', SK.t('Rondas'), 1, 8, 1]].forEach(function (x) {
      var n = fila(p, x[1]).appendChild(SK.el('div', 'ps-numero')), v = P[x[0]], dice = x[1] + ', ' + v;
      function paso(signo, texto, hasta) {
        var b = boton(n, '', signo, 'pom-' + x[0] + signo, null, function () {
          var o = {};
          if (hasta === v) return;
          o[x[0]] = hasta;
          cambiar({ pomodoro: conPomodoro(o) });
        });
        b.setAttribute('aria-label', texto);
        b.setAttribute('aria-disabled', hasta === v ? 'true' : 'false');   // sin disabled: conserva el foco
      }
      // El enfoque va de a 5 minutos, en múltiplos de 5.
      paso('−', SK.t('Menos: {0}', dice), Math.max(x[2], Math.ceil(v / x[4]) * x[4] - x[4]));
      n.appendChild(SK.texto('b', '', x[0] === 'rondas' ? v : v + ' min'));
      paso('+', SK.t('Más: {0}', dice), Math.min(x[3], Math.floor(v / x[4]) * x[4] + x[4]));
    });
    estilos(p, 'pomodoro');
  }
  // Hasta 4, en el orden en que se eligen.
  function playlists(p) {
    var g, elegidas = I.playlists;
    p.appendChild(SK.texto('h3', '', 'Playlists'));
    p.appendChild(SK.texto('p', 'nota', SK.t('Hasta 4. Se ven en el tamaño ancho; sin elegir ninguna, aparecen las primeras de tu cuenta.')));
    if (!PL) { p.appendChild(SK.texto('p', 'nota', plNota || SK.t('Cargando…'))); if (!plNota) pedir(); return; }
    // Las que se borraron de la cuenta no ocupan lugar: se van al elegir otra.
    elegidas = elegidas.filter(function (id) { return PL.some(function (x) { return x.id === id; }); });
    g = p.appendChild(SK.el('div', 'chips ps-playlists'));
    g.setAttribute('role', 'group'); g.setAttribute('aria-label', SK.t('Playlists del widget de Spotify'));
    PL.forEach(function (x) {
      var si = elegidas.indexOf(x.id) >= 0;
      boton(g, 'chip', x.name, 'pl-' + x.id, si, function () {
        if (!si && elegidas.length >= 4) return SK.organizador.avisar(SK.t('Ya hay 4 playlists: quitá una primero.'));
        cambiar({ playlists: si ? elegidas.filter(function (id) { return id !== x.id; }) : elegidas.concat([x.id]) });
      });
    });
    if (!PL.length) g.appendChild(SK.texto('p', 'nota', SK.t('No tenés playlists.')));
  }
  function pedir() {
    var l = [];
    if (plPidiendo) return;
    plPidiendo = true;
    function listo() { plPidiendo = false; pintar(); }
    (function pagina(u, n) {
      SK.req('GET', u, null, function (s, d) {
        if (s !== 200) { plNota = s === 401 ? SK.t('Conectá Spotify para elegirlas.') : SK.msg(s); if (s !== 401) setTimeout(function () { plNota = ''; }, 5000); return listo(); }   // después, se vuelve a intentar
        l = l.concat(((d && d.items) || []).filter(function (p) { return p && p.id && p.name; }));
        if (d.next && n < 20) return pagina(d.next.replace(/^https:\/\/api\.spotify\.com\/v1/, ''), n + 1);
        PL = l; listo();
      });
    })('/me/playlists?limit=50', 1);
  }

  // ---------- Aspecto ----------
  function aspecto() {
    var foco = el.aspecto.contains(document.activeElement) && document.activeElement.getAttribute('data-clave'), arriba = el.aspecto.scrollTop, izq, der, g, v;
    el.aspecto.textContent = '';
    izq = el.aspecto.appendChild(SK.el('div')); der = el.aspecto.appendChild(SK.el('div'));

    izq.appendChild(SK.texto('h3', '', SK.t('Tema de color')));
    g = izq.appendChild(SK.el('div', 'temas'));
    g.setAttribute('role', 'group'); g.setAttribute('aria-label', SK.t('Tema de color'));
    // Cada tarjeta lleva data-tema: se ve con sus propios colores.
    TEMAS.forEach(function (t) {
      var si = I.tema === t[0], x = boton(g, 'tema', '', 'tema-' + t[0], si, function () { if (!si) cambiar({ tema: t[0] }); });
      x.innerHTML = '<span class="tema-muestra"><i></i><i></i><i></i></span><span class="tema-pie"></span>';
      x.setAttribute('data-tema', t[0]);
      x.lastChild.appendChild(SK.texto('span', '', t[1]));
      if (si) x.lastChild.appendChild(SK.el('span', '', SK.icono('tilde', 18)));
    });
    chips(fila(izq, SK.t('Letra de las canciones'), SK.t('El tamaño en la pantalla de Letra.')), SK.t('Letra de las canciones'), 'letra', [['normal', 'Normal'], ['grande', SK.t('Grande')]], I.letra, function (x) { cambiar({ letra: x }); });

    der.appendChild(SK.texto('h3', '', SK.t('Suspensión')));
    fila(der, SK.t('Suspender sin uso'), SK.t('También a mano, tocando el reloj o desde el engranaje.'));
    chips(der, SK.t('Suspender sin uso'), 'suspension', [[5, '5 min'], [10, '10 min'], [15, '15 min'], [30, '30 min'], [60, SK.t('1 hora')], [0, SK.t('Nunca')]], I.suspension, function (x) { cambiar({ suspension: x }); });
    el.aspecto.scrollTop = arriba;
    v = foco && el.aspecto.querySelector('[data-clave="' + foco + '"]');
    if (v) v.focus({ preventScroll: true });
  }
})();
