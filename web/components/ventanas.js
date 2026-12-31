// Ventanas emergentes (GUIA-ESTILO.md §4 y §6): una por vez; al abrir otra se cierra la anterior.
// El diálogo oscurece la pantalla hasta y = 700 (nunca la barra inferior) y se cierra tocando el oscurecido.
// La pestaña de volumen no oscurece: cuelga del botón que la abrió y se cierra tocando cualquier otro lugar.
(function () {
  'use strict';
  var SK = window.SK;
  var ACTUAL = null;   // { el, oscurecido, alCerrar, ancla }
  var OSC_SALE = null; // oscurecido que se está yendo: si se abre otro diálogo enseguida, se reusa

  function quitarNodo(n) { if (n.parentNode) n.parentNode.removeChild(n); }
  // Los diálogos y su oscurecido salen animados (§7); el estado se libera enseguida, así se puede abrir otra ventana
  // mientras la anterior termina de irse. Las ventanas colgadas (pestaña de volumen) se van de golpe.
  function salir(n, fin) {
    var t = n.querySelector && n.querySelector('#dialogo-titulo');
    if (t) t.removeAttribute('id');   // que el título de la que entra sea el único con ese id
    if (n.contains(document.activeElement)) document.activeElement.blur();
    n.setAttribute('inert', '');
    SK.animar(n, 'sale', SK.MS.rapido, function () { quitarNodo(n); if (fin) fin(); });
  }
  // sinAnimar: al cambiar de pantalla se va de golpe (no se superpone con la entrada de la pantalla nueva).
  // sigue: es para abrir otra, así que todavía no se avisa que cambió ('ventana').
  function cerrar(sinAnimar, sigue) {
    var v = ACTUAL, o;
    if (!v) return;
    ACTUAL = null;
    o = v.oscurecido;
    if (!o || sinAnimar === true) { quitarNodo(v.el); if (o) quitarNodo(o); }
    else {
      salir(v.el);
      OSC_SALE = o;
      salir(o, function () { if (OSC_SALE === o) OSC_SALE = null; });
    }
    if (v.ancla) v.ancla.setAttribute('aria-expanded', 'false');
    if (v.alCerrar) v.alCerrar();
    if (!sigue) SK.emit('ventana');
  }

  // abrir(el, { oscurecer, ancla, alCerrar }): pone el en #app y cierra la ventana anterior.
  function abrir(el, o) {
    var v, raiz = SK.raiz();
    o = o || {};
    cerrar(false, true);
    v = { el: el, alCerrar: o.alCerrar, ancla: o.ancla || null, oscurecido: null };
    if (o.oscurecer && OSC_SALE && OSC_SALE.parentNode) {
      // De un diálogo a otro: el oscurecido que se iba se queda (no hay dos superpuestos ni parpadeo).
      v.oscurecido = OSC_SALE;
      OSC_SALE = null;
      SK.animar.parar(v.oscurecido, 'sale');
      v.oscurecido.removeAttribute('inert');
      v.oscurecido.style.opacity = '';
      v.oscurecido.style.transform = '';
    } else if (o.oscurecer) {
      v.oscurecido = SK.el('div', 'oscurecido');
      v.oscurecido.setAttribute('aria-hidden', 'true');
      v.oscurecido.addEventListener('click', function () { cerrar(); });
      raiz.appendChild(v.oscurecido);
      SK.animar(v.oscurecido, 'entra', SK.MS.normal);
    }
    raiz.appendChild(el);
    if (v.ancla) v.ancla.setAttribute('aria-expanded', 'true');
    ACTUAL = v;
    SK.emit('ventana');
    return v;
  }

  // Ventanas sin oscurecido: un toque fuera de la ventana (y fuera de su botón) la cierra.
  function fuera(e) {
    var v = ACTUAL, t = e.target;
    if (!v || v.oscurecido) return;
    if (v.el.contains(t) || (v.ancla && v.ancla.contains(t))) return;
    cerrar();
  }
  document.addEventListener('touchstart', fuera, { passive: true, capture: true });
  document.addEventListener('mousedown', fuera, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') SK.ventana.cerrar(); });

  // Cierra la ventana solo si sigue siendo la abierta (no una que se abrió después).
  function cerrarSi(el) { if (ACTUAL && ACTUAL.el === el) cerrar(); }
  // Lo que tapa todo sin ser una ventana (el pomodoro en pantalla completa): { el, cerrar }. Cuenta como abierta para Escape y el botón
  // Atrás de Android, que llama a abierta y a cerrar. En suspensión no cuenta, porque no se
  // la ve: Atrás despierta y sigue ahí. hay: si hay una ventana de verdad.
  var TAPA = null;
  function tapa() { return SK.estado.suspendido ? null : TAPA; }
  SK.ventana = {
    abrir: abrir, cerrar: function () { if (!ACTUAL && tapa()) TAPA.cerrar(); else cerrar(); }, cerrarYa: function () { cerrar(true); }, cerrarSi: cerrarSi,
    abierta: function () { return ACTUAL ? ACTUAL.el : tapa() ? TAPA.el : null; }, hay: function () { return !!ACTUAL; }, tapar: function (o) { TAPA = o; }
  };

  // ---------- Diálogo ----------
  // SK.dialogo({ titulo, cuerpo: Element | texto, ancho, acciones: [{ texto, tipo: 'tonal'|'contorno'|'peligro'|'texto', accion }],
  //              cab: Element extra junto al título, clase: clases extra (antes de centrar), alCerrar,
  //              subtitulo: línea bajo el título, arriba: y fija en px (si no, centrado) }) → { el, cerrar }.
  // Queda centrado sobre el área de contenido (72–1272 × 8–700).
  SK.dialogo = function (o) {
    var el = SK.el('div', 'dialogo' + (o && o.clase ? ' ' + o.clase : '')), cab = SK.el('div', 'dialogo-cab'), x, cuerpo, acc;
    o = o || {};
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('tabindex', '-1');
    el.setAttribute('aria-labelledby', 'dialogo-titulo');
    if (o.ancho) el.style.width = o.ancho + 'px';
    if (o.subtitulo) {   // título con subtítulo debajo (frame 17)
      x = cab.appendChild(SK.el('div', 'dialogo-titulos'));
      x.appendChild(SK.texto('div', 'dialogo-titulo', o.titulo || '')).id = 'dialogo-titulo';
      x.appendChild(SK.texto('div', 'dialogo-subtitulo', o.subtitulo));
    } else cab.appendChild(SK.texto('div', 'dialogo-titulo', o.titulo || '')).id = 'dialogo-titulo';
    if (o.cab) cab.appendChild(o.cab);
    x = SK.el('button', 'btn btn-icono', SK.icono('cerrar', 22));
    x.setAttribute('aria-label', SK.t('Cerrar'));
    x.addEventListener('click', function () { cerrarSi(el); });
    cab.appendChild(x);
    el.appendChild(cab);
    if (o.cuerpo != null) {
      cuerpo = typeof o.cuerpo === 'string' ? SK.texto('div', 'dialogo-cuerpo dialogo-texto', o.cuerpo) : o.cuerpo;
      if (typeof o.cuerpo !== 'string') cuerpo.classList.add('dialogo-cuerpo');
      el.appendChild(cuerpo);
    }
    if (o.acciones && o.acciones.length) {
      acc = SK.el('div', 'dialogo-acciones');
      o.acciones.forEach(function (a) { acc.appendChild(SK.boton(a)); });
      el.appendChild(acc);
    }
    abrir(el, { oscurecer: true, alCerrar: o.alCerrar });
    el._arriba = o.arriba;
    centrar(el);
    SK.animar(el, 'entra', SK.MS.normal);
    el.focus();
    return { el: el, cerrar: function () { cerrarSi(el); }, centrar: function () { centrar(el); } };
  };
  function centrar(el) {
    var r = SK.raiz(), x = r.classList.contains('sin-barras');
    var sinLado = x || r.classList.contains('oculta-lateral'), sinAbajo = x || r.classList.contains('oculta-musica');
    if (SK.movil) {   // contenido desde x = 72; la barra inferior se puede tapar si el diálogo es alto
      el.style.left = Math.round((sinLado ? r.offsetWidth : r.offsetWidth + 64) / 2 - el.offsetWidth / 2) + 'px';
      el.style.top = el._arriba != null ? '8px' : Math.max(8, Math.round((r.offsetHeight - (sinAbajo ? 0 : 68)) / 2 - el.offsetHeight / 2)) + 'px';
      return;
    }
    // Centro del área de contenido (sin las barras que se ven); en pantalla completa, de la pantalla.
    el.style.left = Math.round((sinLado ? 640 : 672) - el.offsetWidth / 2) + 'px';
    el.style.top = (el._arriba != null ? el._arriba : Math.max(8, Math.round((sinAbajo ? 400 : 354) - el.offsetHeight / 2))) + 'px';
  }

  SK.on('formato', function () { if (ACTUAL && ACTUAL.oscurecido && ACTUAL.el.classList.contains('dialogo')) centrar(ACTUAL.el); });

  // Botón de texto de los diálogos y avisos: { texto, tipo, chico, accion, cierra }.
  // Si está dentro de la ventana abierta, la cierra ANTES de la acción (así la acción puede abrir otra ventana).
  SK.boton = function (a) {
    var b = SK.texto('button', 'btn btn-' + (a.tipo || 'tonal') + (a.chico ? ' btn-chico' : '') + (a.clase ? ' ' + a.clase : ''), a.texto);
    b.addEventListener('click', function () {
      if (a.cierra !== false && ACTUAL && ACTUAL.el.contains(b)) cerrar();
      if (a.accion) a.accion();
    });
    return b;
  };

  // ---------- Pestaña de volumen ----------
  // SK.pestanaVolumen({ ancla: botón, valor, silenciado, alCambiar(v, final), alSilenciar(), alCerrar }) → { el, deslizador, silenciar(bool) }.
  // Tarjeta de 92 px centrada bajo el botón, 12 px más abajo; deslizador + silenciar, sin porcentaje.
  SK.pestanaVolumen = function (o) {
    var el = SK.el('div', 'pestana'), r, d, mute, silenciado = !!o.silenciado;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', SK.t('Volumen'));
    d = SK.deslizador({ vertical: true, valor: o.valor, etiqueta: SK.t('Volumen'), icono: SK.icono('volumen', 24), alCambiar: o.alCambiar });
    mute = SK.el('button', 'btn btn-icono');
    mute.addEventListener('click', function () { if (o.alSilenciar) o.alSilenciar(); });
    el.appendChild(d.el);
    el.appendChild(mute);
    function silenciar(si) {
      silenciado = !!si;
      d.silenciar(silenciado);
      // Frame 12: el ícono muestra la acción. Silenciado: rojo, como el botón del mezclador (frame 07).
      mute.innerHTML = SK.icono(silenciado ? 'volumen' : 'silenciado', 22);
      mute.setAttribute('aria-label', silenciado ? SK.t('Activar sonido') : SK.t('Silenciar'));
      mute.classList.toggle('peligro', silenciado);
    }
    silenciar(silenciado);
    abrir(el, { ancla: o.ancla, alCerrar: o.alCerrar });
    r = SK.rectEnApp(o.ancla);
    el.style.left = Math.round(r.left + r.width / 2 - 46) + 'px';
    el.style.top = Math.round(r.bottom + 12) + 'px';
    return { el: el, deslizador: d, silenciar: silenciar, cerrar: function () { cerrarSi(el); } };
  };
})();
