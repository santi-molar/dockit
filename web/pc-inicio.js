// Organizar Inicio desde la PC (/pc, Personalización; GUIA-ESTILO.md §13): una vista de la tablet o del celular donde se eligen, mueven,
// cambian de tamaño (con las flechas de los bordes) y quitan los widgets. Cada cambio se guarda al hacerlo y los dispositivos lo toman solos.
// Las cuentas las hace pc-lugares.js; pc-celular.js dibuja la vista del celular y pc-personalizacion.js pone esto en la página.
(function () {
  'use strict';
  var SK = window.SK, $ = SK.$, L = SK.lugares, DESHACER = 20;
  var W = {
    dir1: [SK.t('Accesos directos'), 'directos'], dir2: [SK.t('Accesos directos'), 'directos'], clima: [SK.t('Clima'), 'nube'],
    pc: ['PC', 'salida'], pomodoro: ['Pomodoro', 'temporizador'], spotify: ['Spotify', 'spotify'], claude: ['Claude', 'claude'], notas: [SK.t('Notas'), 'nota'], discord: ['Discord', 'auriculares'], resumen: [SK.t('Clima y PC'), 'salida']
  };
  // vista: la que se organiza. e: la distribución de la tablet en uso; sel: { q, h } (un lugar), { inv: id } (uno que se ve solo al
  // usarlo), { cel: id } (un widget del celular) o null. antes: los pasos para deshacer, los de cada vista por su lado.
  var O = { vista: 'tablet', el: null, e: null, C: null, guardar: null, sel: null, moviendo: false, aviso: '', antes: { tablet: [], celular: [] }, sus: false, enviando: false, apps: null };   // apps: los accesos, para dibujarlos y elegirlos

  // La vista, con lo que hay guardado. Se conserva lo elegido entre un repintado de la página y otro. cab: donde va el selector, con su
  // título. En lugar de Inicio puede mostrar cómo queda el reloj en suspensión (SK.organizador.suspension).
  SK.organizador = function (C, guardar, cab) {
    var tit = cab.appendChild(SK.texto('h3', '', '')), g = cab.appendChild(SK.el('div', 'org-vistas'));
    O.cabecera = function () { tit.textContent = O.sus ? SK.t('Suspensión') : SK.t('Widgets de Inicio'); g.hidden = O.sus; };
    O.cabecera();
    O.C = C; O.guardar = guardar; O.e = C.interfaz.lugares || L.original();
    if (!O.el) {
      O.el = SK.el('div', 'org');
      O.el.setAttribute('role', 'group');
      O.el.setAttribute('aria-label', SK.t('Organizar Inicio'));
      // El pie queda siempre en la página y solo cambia el texto: así lo anuncian los lectores de pantalla.
      O.abajo = O.el.appendChild(SK.el('div', 'org-abajo'));
      O.pie = O.abajo.appendChild(SK.el('div', 'org-pie', '<b></b><span></span>'));
      O.pie.setAttribute('role', 'status');
      if (window.ResizeObserver) new ResizeObserver(entrar).observe(O.el);
    }
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', SK.t('Qué dispositivo se organiza'));
    [['tablet', SK.t('Tablet')], ['celular', SK.t('Celular')]].forEach(function (x) {
      var b = g.appendChild(boton('', x[1], function () {
        if (O.vista === x[0] || O.enviando) return;
        O.vista = x[0]; O.sel = null; O.moviendo = false; O.aviso = '';
        marcar(); dibujar();
      }));
      b._vista = x[0];
      b.setAttribute('data-clave', 'vista-' + x[0]);
    });
    function marcar() { [].forEach.call(g.children, function (b) { b.setAttribute('aria-pressed', b._vista === O.vista ? 'true' : 'false'); }); }
    marcar();
    dibujar();
    leerApps();
    return O.el;
  };
  SK.organizador.viendoSuspension = function () { return O.sus; };
  SK.organizador.suspension = function (si) {
    O.sus = si; O.sel = null; O.moviendo = false; O.aviso = '';
    O.cabecera(); dibujar();
    O.el.querySelector('.org-tablet').scrollIntoView({ block: 'nearest' });   // en una columna queda más abajo
  };
  // Las vistas miden siempre lo mismo (pc.css): en una ventana angosta se achican enteras, pero la letra no baja de 12 px ni las flechas de su tamaño.
  function entrar() {
    var w = O.el.clientWidth;
    if (w) [].forEach.call(O.el.querySelectorAll('.org-tablet'), function (v) {
      var z = Math.min(1, w / (v.classList.contains('org-celular') ? 500 : 720));
      v.style.zoom = z;
      v.style.setProperty('--letra', Math.max(1, .86 / z));
      v.style.setProperty('--flecha', Math.min(1.5, 1 / z));
      v.classList.toggle('chica', z < .8);
    });
  }
  function leerApps() {
    SK.lx('GET', '/api/apps', null, function (s, d) {
      if (s !== 200 || !d || !d.apps || JSON.stringify(d.apps) === JSON.stringify(O.apps)) return;
      O.apps = d.apps;
      dibujar();
    });
  }
  // Pueden haber cambiado en Accesos, que está en esta misma página.
  window.addEventListener('hashchange', function () { if (O.el && location.hash === '#personalizacion') leerApps(); });
  function directos(id) { return L.directos(O.apps || [], O.C.interfaz.directos[id], id); }

  // ---------- Cambios ----------
  function nombre(id) { return W[id][0]; }
  function nombres(l) { return l.length > 1 && nombre(l[0]) !== nombre(l[1]) ? SK.t('{0} y {1}', nombre(l[0]), nombre(l[1])) : nombre(l[0]); }
  // Cada paso guarda la distribución y los accesos elegidos: deshacer vuelve los dos.
  function guardar(x, listo) {
    if (O.enviando) return;
    O.enviando = true;
    if (!x.celular) x = { lugares: JSON.stringify(x.e) === JSON.stringify(L.original()) ? null : x.e, directos: x.dir };
    O.guardar({ interfaz: x }, listo, function () { O.enviando = false; });
  }
  function recordar(antes) { O.antes[O.vista] = O.antes[O.vista].concat([antes]).slice(-DESHACER); }
  // r: lo que devuelve pc-lugares.js. El que choca no cambia nada; el que pierde su lugar se avisa.
  function hacer(r) {
    var antes = { e: O.e, dir: O.C.interfaz.directos };
    if (r.choca) return avisar(SK.t('Ahí ya aparece {0}: elegí otro lugar', nombre(r.choca)));
    guardar({ e: r.e, dir: r.dir || antes.dir }, function () {
      recordar(antes);
      O.sel = r.sel || null; O.moviendo = false;
      avisar(afuera(r.afuera || []));
    });
  }
  // Lo mismo en el celular: r es { c, sel, afuera }.
  function hacerCel(r) {
    var antes = { celular: O.C.interfaz.celular };
    guardar({ celular: r.c }, function () {
      recordar(antes);
      O.sel = r.sel ? { cel: r.sel } : null; O.moviendo = false;
      avisar(afuera(r.afuera));
    });
  }
  function afuera(l) {
    if (!l.length) return '';
    var t = SK.t(l.length > 1 || L.esDirecto(l[0]) ? '{0} quedaron afuera' : '{0} quedó afuera', nombres(l));
    if (l.indexOf('resumen') >= 0) return t + ': ' + SK.t('apagar y Modo juego pasan al engranaje del celular');
    return l.indexOf('pc') >= 0 ? t + ': ' + SK.t('apagar y Modo juego pasan al engranaje de la tablet') : t;
  }
  function avisar(t) { O.aviso = t; dibujar(); }
  function deshacer() {
    var l = O.antes[O.vista];
    guardar(l[l.length - 1], function () { l.pop(); O.sel = null; O.moviendo = false; avisar(''); });
  }
  function tocar(q, h) {
    if (O.moviendo && O.sel.inv) return hacer(L.moverInvitado(O.e, O.sel.inv, q, h));
    if (O.moviendo) {
      if (O.sel.q === q && (O.sel.h === h || O.e.q[q].a)) { O.moviendo = false; return avisar(''); }   // el mismo: queda donde estaba
      return hacer(L.mover(O.e, O.sel, { q: q, h: h }));
    }
    O.sel = { q: q, h: h };
    avisar('');
    if (!O.e.q[q].m[h]) elegir();
  }

  // ---------- Catálogo ----------
  function tam(id) { return L.esDirecto(id) ? SK.t('4 o 6 accesos') : L.puede(id, 'a') ? L.puede(id, 'm') ? SK.t('Medio o ancho') : SK.t('Ancho') : SK.t('Medio'); }
  function elegir() {
    var p = O.sel, l = L.catalogo(O.e, p).filter(function (id) { return id !== 'discord' || O.C.discord; });
    elegirWidget(l, function (id) { return O.e.inv[id] ? tam(id) + ' · ' + SK.t('queda fijo') : tam(id); }, function (id) { hacer(L.poner(O.e, p, id)); });
  }
  // l: los que se pueden poner; detalle(id): lo que va a la derecha.
  function elegirWidget(l, detalle, fn) {
    var d = $('widgets'), f;
    d.textContent = '';
    d.appendChild(SK.texto('h2', '', SK.t('Elegí un widget'))).id = 'wi-titulo';
    l.forEach(function (id) {
      var b = boton('opcion', '', function () { d.close(); fn(id); });
      b.innerHTML = SK.icono(W[id][1], 22);
      b.appendChild(SK.texto('span', '', nombre(id)));
      b.appendChild(SK.texto('small', '', detalle(id)));
      d.appendChild(b);
    });
    if (!l.length) d.appendChild(SK.texto('p', 'nota', SK.t('No hay otro widget que entre acá. Quitá alguno de su lugar para poder elegirlo.')));
    f = d.appendChild(SK.el('div', 'fila'));
    f.appendChild(boton('boton', SK.t('Cancelar'), function () { d.close(); }));
    d.showModal();
  }
  // Los accesos de un widget de accesos directos, en el orden en que se eligen. l: los de ahora (ids); max: cuántos se pueden elegir;
  // base: la nota de abajo.
  function elegirAccesos(l, max, base, fn) {
    var d = $('widgets'), g, nota, f, listo;
    d.textContent = '';
    d.appendChild(SK.texto('h2', '', SK.t('Elegí hasta {0} accesos', max))).id = 'wi-titulo';
    g = d.appendChild(SK.el('div', 'dir-elegir'));
    nota = d.appendChild(SK.texto('p', 'nota', ''));
    nota.setAttribute('role', 'status');
    (O.apps || []).forEach(function (a) {
      var b = g.appendChild(boton('dir-op', '', function () {
        var i = l.indexOf(a.id);
        if (i < 0 && l.length >= max) return pintar(SK.t('Ya hay {0}: sacá uno para cambiarlo', max));
        if (i >= 0) l.splice(i, 1); else l.push(a.id);
        pintar('');
      }));
      b._id = a.id;
      b.title = a.name;
      b.setAttribute('aria-label', a.name);
      celda(b, a);
      b.appendChild(SK.el('b'));
    });
    if (!g.children.length) g.appendChild(SK.texto('p', 'nota', SK.t('Todavía no hay accesos: agregalos en Accesos.')));
    f = d.appendChild(SK.el('div', 'fila'));
    f.appendChild(boton('boton', SK.t('Cancelar'), function () { d.close(); }));
    listo = f.appendChild(boton('boton principal', SK.t('Listo'), function () {
      d.close();
      fn(l);
    }));
    function pintar(aviso) {
      [].forEach.call(g.querySelectorAll('.dir-op'), function (b) {
        var i = l.indexOf(b._id);
        b.setAttribute('aria-pressed', i >= 0 ? 'true' : 'false');
        b.lastChild.textContent = i >= 0 ? i + 1 : '';
      });
      listo.disabled = !l.length;
      nota.textContent = aviso || (l.length ? base : SK.t('Elegí al menos uno'));
      nota.classList.toggle('aviso-t', !!aviso);
    }
    pintar('');
    d.showModal();
  }
  function accesosTablet(id, n) {
    elegirAccesos(ids(directos(id)), 6, n < 6 ? SK.t('Con este tamaño se ven los primeros {0}; al estirarlo, los 6.', n) : SK.t('Se ven en el orden en que los elegís.'), function (l) {
      var x = { dir1: O.C.interfaz.directos.dir1, dir2: O.C.interfaz.directos.dir2 };
      x[id] = l;
      hacer({ e: O.e, sel: O.sel, dir: x });
    });
  }
  function ids(l) { return l.map(function (a) { return a.id; }); }
  // Un acceso como se ve en el dispositivo: el ícono sobre su color.
  function celda(n, a) {
    var i;
    n.style.background = a.propio || !a.color ? '' : a.color;
    if (a.icon) { i = n.appendChild(SK.el('img')); i.alt = ''; i.src = a.icon; i.addEventListener('error', function () { n.replaceChild(SK.texto('i', '', a.name.charAt(0).toUpperCase()), i); }); }
    else if (a.glifo) n.insertAdjacentHTML('beforeend', SK.icono(a.glifo, 24));
    else n.appendChild(SK.texto('i', '', a.name.charAt(0).toUpperCase()));
  }

  // ---------- Dibujo ----------
  function boton(clase, texto, fn) { var b = SK.texto('button', clase, texto); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function clave(b, k) { b.setAttribute('data-clave', 'org-' + k); return b; }
  // Medidas de la pantalla de la tablet (1280 × 800), en porcentaje: la vista se achica con la ventana.
  function ubicar(n, x, y, w, h) { n.style.left = x / 12.8 + '%'; n.style.top = y / 8 + '%'; n.style.width = w / 12.8 + '%'; n.style.height = h / 8 + '%'; }
  function medidas() { return L.opciones(O.C.interfaz); }   // sin reloj o sin las barras, los lugares miden otra cosa
  function enLugar(n, c) { ubicar(n, L.medidas(medidas()).x + c.x, 21 + c.y, c.w, c.h); }
  // c: la caja de lugares.js; franja: abajo va la marca de Discord y los íconos le dejan lugar.
  function tarjetaDirectos(id, c, franja) {
    var b = boton('org-lugar org-dir' + (c.medio ? ' cuatro' : c.fila ? ' en-fila' : '') + (franja ? ' con-franja' : ''), '', null), n = L.cuantos(!c.medio, c.fila), l = directos(id), i, x;
    for (i = 0; i < n; i++) { x = b.appendChild(SK.el('span')); if (l[i]) celda(x, l[i]); }
    b.style.borderRadius = c.p.map(function (p) { return p > 8 ? '18px' : '5px'; }).join(' ');
    b.setAttribute('aria-label', nombre(id) + ', ' + forma(c));
    return b;
  }
  function forma(c) { return c.medio ? SK.t('4 accesos, 2 × 2') : c.fila ? (O.C.interfaz.reloj === 'ninguno' ? SK.t('3 en fila') : SK.t('3 en fila, con el reloj abajo')) : SK.t('6 accesos, 3 × 2'); }
  function tarjeta(id, medio) {
    var b = boton('org-lugar', '', null);
    b.innerHTML = '<span class="org-cab"><span class="org-ico">' + SK.icono(W[id][1], 18) + '</span><span class="org-n"></span></span>';
    b.querySelector('.org-n').textContent = nombre(id);
    if (L.W[id].uso) b.appendChild(SK.texto('span', 'org-sub', SK.t('Siempre a la vista')));
    b.setAttribute('aria-label', medio ? SK.t('{0}, medio', nombre(id)) : SK.t('{0}, ancho', nombre(id)));
    return b;
  }
  function dibujar() {
    var foco = O.el.contains(document.activeElement) && document.activeElement.getAttribute('data-clave'), f;
    [].slice.call(O.el.children).forEach(function (n) { if (n !== O.abajo) O.el.removeChild(n); });
    if (O.abajo.lastChild !== O.pie) O.abajo.removeChild(O.abajo.lastChild);
    if (O.sus) dibujarSuspension();
    else if (O.vista === 'celular') SK.organizarCelular(O, { boton: boton, clave: clave, nombre: nombre, icono: function (id) { return W[id][1]; }, celda: celda, ids: ids, hacer: hacerCel, deshacer: deshacer, avisar: avisar, acciones: pie, elegirWidget: elegirWidget, elegirAccesos: elegirAccesos });
    else dibujarTablet();
    entrar();
    f = foco && (O.el.querySelector('[data-clave="' + foco + '"]') || O.el.querySelector('.acciones button'));
    if (f) f.focus();
  }
  function tablet() {
    var v = O.el.insertBefore(SK.el('div', 'org-tablet'), O.abajo);
    if (O.C.interfaz.tema !== 'dockit') v.setAttribute('data-tema', O.C.interfaz.tema);
    return v;
  }
  function dibujarSuspension() {
    var v = tablet();
    v.classList.add('en-suspension');
    v.innerHTML = SK.relojPC.suspension(O.C.interfaz.relojSus, !!O.C.clima);
    SK.relojes.ajustar(v);
    pie(SK.t('Así queda en suspensión'), (O.C.interfaz.suspension ? SK.t('Entra sola a los {0} minutos sin uso.', O.C.interfaz.suspension) : SK.t('No entra sola.')) + ' ' + SK.suspenderAMano(O.C), []);
  }
  function dibujarTablet() {
    var e = O.e, o = medidas(), s, v, V, invitado, id;
    // Lo elegido puede haber cambiado de tamaño o desaparecido (otra ventana, deshacer).
    if (O.sel && O.sel.inv && !e.inv[O.sel.inv]) O.sel = null;
    if (O.sel && !O.sel.inv && e.q[O.sel.q].a) O.sel = { q: O.sel.q, h: 0 };
    if (!O.sel) O.moviendo = false;
    s = O.sel; invitado = O.moviendo && s.inv;
    v = tablet();
    if (!o.lateral) [0, 1, 2].forEach(function (i) { ubicar(v.appendChild(SK.el('i', 'org-boton')), 28, 28 + i * 64, 56, 56); });
    if (!o.musica) ubicar(v.appendChild(SK.el('i', 'org-barra')), 22, 695, 1236, 84);
    if (o.musica) ubicar(v.appendChild(SK.el('i', 'org-rayita')), 604, 787, 72, 5);
    else if (o.lateral) ubicar(v.appendChild(SK.el('i', 'org-rayita')), 8, 316, 5, 72);
    // Con la marca de Discord ampliada, lo que tapa no cuenta para la unión de los accesos directos.
    V = L.vista(e, s && s.inv && !O.moviendo ? [s.inv] : [], o);
    reloj(v, !!e.q[1].t && !(s && s.inv && !O.moviendo && e.inv[s.inv][0] === 1));
    e.q.forEach(function (c, q) {
      (c.a ? [0] : [0, 1]).forEach(function (h) {
        var id = c.m[h], b;
        var caja = V[id] || L.caja(q, c.a ? null : h, o);
        if (id && L.esDirecto(id) && V[id]) b = tarjetaDirectos(id, caja, !O.moviendo && O.C.discord && Object.keys(e.inv).some(function (k) { return e.inv[k][0] === q && !(s && s.inv === k); }));
        else if (id) b = tarjeta(id, !c.a);
        else {
          b = boton('org-lugar vacio', '', null);
          b.innerHTML = SK.icono('agregar', 24);
          b.setAttribute('aria-label', SK.t('Lugar vacío: agregar widget'));
        }
        b.setAttribute('aria-pressed', s && s.q === q && s.h === h ? 'true' : 'false');
        if (O.moviendo && !invitado && !(s.q === q && s.h === h)) b.classList.add('destino');
        if (invitado) b.setAttribute('tabindex', '-1');
        b.addEventListener('click', function () { tocar(q, h); });
        enLugar(v.appendChild(clave(b, 'l' + q + h)), id && L.esDirecto(id) ? caja : L.caja(q, c.a ? null : h, o));
      });
    });
    // Al mover uno que se ve solo al usarlo se elige sobre los lugares: enteros o en mitades.
    if (invitado) [0, 1, 2, 3].forEach(function (q) {
      (L.puede(invitado, 'm') ? [0, 1] : [null]).forEach(function (h) {
        var b = boton('org-destino', SK.t('Abrir acá'), function () { tocar(q, h); });
        b.setAttribute('aria-label', [SK.t('Que aparezca arriba a la izquierda'), SK.t('Que aparezca abajo a la izquierda'), SK.t('Que aparezca arriba a la derecha'), SK.t('Que aparezca abajo a la derecha')][q] + (h == null ? '' : ', ' + (h ? SK.t('segunda mitad') : SK.t('primera mitad'))));
        enLugar(v.appendChild(clave(b, 'd' + q + h)), L.caja(q, h, o));
      });
    });
    else if (!O.moviendo && O.C.discord) for (id in e.inv) etiqueta(v, e, id, s && s.inv === id, V);
    if (s && !s.inv && !O.moviendo && e.q[s.q].m[s.h]) flechas(v, e, s, V[e.q[s.q].m[s.h]]);
    acciones(e, s);
  }
  function reloj(v, grande) {
    var o = medidas(), d = L.medidas(o), r;
    if (o.sinReloj || (o.lateral && !grande)) return;   // sin la barra lateral, solo está el grande
    r = v.appendChild(SK.el('div', 'org-reloj', SK.relojPC.inicio(O.C.interfaz.reloj, grande, !!O.C.clima)));
    if (grande) ubicar(r, 22, 21 + d.h - L.RELOJ, o.lateral ? d.izq : 618, L.RELOJ); else ubicar(r, 16, 540, 80, 130);
    SK.relojes.ajustar(r);
  }
  // Cambian el tamaño: la del costado, entre medio y ancho; la de arriba, entre 6 accesos directos y 3 en fila.
  function flechas(v, e, s, c) {
    var ancho = !!e.q[s.q].a, id = e.q[s.q].m[s.h], izq = !ancho && s.h === 1, b;
    function flecha(dir, texto, k, x, y, fn) {
      b = clave(boton('org-flecha' + (k === 'arriba' ? ' arriba' : ''), '', function () { hacer(fn(O.e, s)); }), 'f' + k);
      b.innerHTML = SK.icono('flecha-' + dir, 18);
      b.title = texto;
      b.setAttribute('aria-label', texto);
      b.style.left = (L.medidas(medidas()).x + x) / 12.8 + '%'; b.style.top = (21 + y) / 8 + '%';
      v.appendChild(b);
    }
    if (L.puede(id, ancho ? 'm' : 'a')) flecha(ancho || izq ? 'izquierda' : 'derecha', ancho ? SK.t('Achicar de los costados') : SK.t('Estirar a los costados'), 'costado',
      izq ? c.x + 8 : c.x + c.w - 8, c.y + c.h / 2, ancho ? L.achicar : L.agrandar);
    if (L.puedeFila(e, s)) flecha(c.fila ? 'arriba' : 'abajo', c.fila ? SK.t('Estirar a 6 accesos') : SK.t('Achicar a 3 en fila'), 'arriba', c.x + c.w / 2, c.y + 10, L.fila);
  }
  // Discord se abre desde su acceso: tiene que estar a la vista en algún widget.
  function faltaAcceso(e) {
    return !!O.apps && !e.q.some(function (c, q) {
      return c.m.some(function (id) {
        return L.esDirecto(id) && directos(id).slice(0, L.cuantos(c.a, c.t)).some(L.esDiscord);
      });
    });
  }
  // Dónde se abre uno que se ve solo al usarlo: una franja al pie del lugar y, elegida, el lugar entero con lo que tapa.
  function etiqueta(v, e, id, elegido, V) {
    var p = e.inv[id], c = L.caja(p[0], p[1], medidas()), fila = V[e.q[p[0]].m[0]], falta = faltaAcceso(e), l = e.q[p[0]].m.filter(Boolean), cuando = falta ? SK.t('Falta su acceso en Inicio') : SK.t('Al tocar su acceso'), t;
    var b = clave(boton('org-abre' + (elegido ? ' entera' : ''), '', function () { O.sel = elegido ? null : { inv: id }; O.moviendo = false; avisar(''); }), 'e' + id);
    b.innerHTML = '<span class="org-abre-ico">' + SK.icono(W[id][1], elegido ? 26 : 18) + '</span>';
    t = b.appendChild(SK.el('span', 'org-abre-tx'));
    t.appendChild(SK.texto('b', '', SK.t('{0} se abre acá', nombre(id))));
    t.appendChild(SK.texto('span', falta ? 'aviso-t' : '', cuando));
    if (elegido) t.appendChild(SK.texto('small', '', l.length ? SK.t('Tapa {0}. Vuelve al cerrarlo.', nombres(l)) : SK.t('No tapa nada')));
    b.setAttribute('aria-pressed', elegido ? 'true' : 'false');
    enLugar(v.appendChild(b), elegido ? c : { x: c.x + 10, y: (fila && fila.fila ? fila.y + fila.h : c.y + c.h) - 94, w: c.w - 20, h: 84 });
  }
  function acciones(e, s) {
    var c = s && !s.inv ? e.q[s.q] : null, id = s ? s.inv || c.m[s.h] : null, tit = SK.t('Organizar Inicio'), sub = SK.t('Elegí un widget o un lugar vacío de la tablet.'), l = [];
    function accion(texto, fn, tipo) { l.push([texto, fn, tipo]); }
    function con(f, x) { return function () { hacer(f(O.e, x)); }; }
    function mover() { O.moviendo = true; avisar(''); }
    if (id) tit = nombre(id);
    if (O.moviendo) {
      sub = s.inv ? SK.t('Elegí dónde querés que se abra.') : SK.t('Elegí el lugar nuevo: se intercambian.');
      accion(SK.t('Cancelar'), function () { O.moviendo = false; avisar(''); });
    } else if (s && s.inv) {
      sub = SK.t('Se abre al tocar su acceso.');
      accion(SK.t('Mover'), mover);
      accion(SK.t('Dejar fijo'), con(L.fijar, id));
      accion(SK.t('No mostrar'), con(L.sacarInvitado, id), 'peligro');
    } else if (id) {
      sub = L.esDirecto(id) ? forma({ medio: !c.a, fila: c.t }) : c.a ? SK.t('Ancho: ocupa el lugar entero.') : SK.t('Medio: ocupa la mitad.');
      if (L.esDirecto(id) && O.apps) accion(SK.t('Elegir accesos'), function () { accesosTablet(id, L.cuantos(c.a, c.t)); });
      accion(SK.t('Mover'), mover);
      if (L.W[id].uso) accion(SK.t('Solo al usarlo'), con(L.soloAlUsar, s));
      accion(SK.t('Cambiar'), elegir);
      accion(SK.t('Quitar'), function () { var r = L.quitar(O.e, s); if (id === 'pc') r.afuera = ['pc']; hacer(r); }, 'peligro');
    } else if (s) { sub = SK.t('Lugar vacío.'); accion(SK.t('Agregar'), elegir, 'principal'); }
    if (!O.moviendo) {
      if (O.antes.tablet.length) accion(SK.t('Deshacer'), deshacer);
      if (!s && (O.C.interfaz.lugares || O.C.interfaz.directos.dir1.length || O.C.interfaz.directos.dir2.length)) accion(SK.t('Volver al original'), function () { hacer({ e: L.original(), dir: { dir1: [], dir2: [] } }); });
      // Discord sacado del todo: se puede volver a mostrar sin buscarle un lugar.
      if (!s && O.C.discord && !e.inv.discord && !L.donde(e, 'discord')) accion(SK.t('Mostrar Discord al usarlo'), function () { hacer({ e: L.invitar(O.e, 'discord'), sel: { inv: 'discord' } }); });
    }
    pie(tit, sub, l);
  }
  // Lo elegido y sus botones, debajo de la vista. l: [texto, función, clase].
  function pie(tit, sub, l) {
    var caja;
    O.pie.firstChild.textContent = tit;
    O.pie.lastChild.textContent = O.aviso || sub;
    O.pie.lastChild.className = O.aviso ? 'aviso-t' : '';
    if (!l.length) return;
    caja = O.abajo.appendChild(SK.el('div', 'acciones'));
    l.forEach(function (x, n) { clave(caja.appendChild(boton('boton' + (x[2] ? ' ' + x[2] : ''), x[0], x[1])), 'b' + n); });
  }
})();
