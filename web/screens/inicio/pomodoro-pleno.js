// El pomodoro en pantalla completa: el aro, lo que falta, los controles a pedido y, si está en Inicio, el mate leyendo en la esquina.
// Se prende en la PC (config.interfaz.pomodoro.pleno). Cuándo se abre y se cierra lo decide pomodoro.js; acá está solo lo que se ve.
// Mientras está, E.pleno es 'pomodoro': los widgets de atrás no consultan ni se dibujan (evento 'pleno', al abrir, al cerrar y al pausar).
(function () {
  'use strict';
  var SK = window.SK, E = SK.estado, el = null, VUELTA = 2 * Math.PI * 92, VER = 5000;   // VER: cuánto quedan los controles

  // o: { play, sigue, volver }, lo que hacen los botones; desde: la caja del widget, de la que crece (sin ancho, del medio), o null (de golpe).
  function abrir(o, desde) {
    var c, r = SK.raiz(), n, x, y;
    el = { n: 0, t: 0 };
    c = el.raiz = SK.el('div', 'pleno');
    c.setAttribute('role', 'region');
    c.setAttribute('aria-label', 'Pomodoro');
    c.tabIndex = -1;
    n = c.appendChild(SK.el('div', 'pleno-fondo'));
    el.aro = c.appendChild(SK.el('button', 'btn pleno-aro',
      '<svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="92"/><circle class="pleno-falta" cx="100" cy="100" r="92" stroke-dasharray="' + VUELTA.toFixed(1) + '"/></svg><span class="pleno-num"><b></b><span></span></span>'));
    el.aro.setAttribute('aria-label', SK.t('Mostrar los controles'));
    el.arco = el.aro.querySelector('.pleno-falta');
    el.num = el.aro.querySelector('b');
    el.uni = el.num.nextSibling;
    el.ronda = c.appendChild(SK.el('div', 'pleno-ronda pleno-ctl'));
    x = c.appendChild(SK.el('div', 'pleno-botones pleno-ctl'));
    el.play = boton(x, 'pleno-play', '', '', o.play);
    boton(x, '', SK.icono('siguiente', 26), SK.t('Pasar al descanso'), o.sigue);
    y = boton(c, 'pleno-volver pleno-ctl', SK.icono('volver', 22), '', o.volver);
    y.appendChild(SK.texto('span', '', SK.t('Volver a Inicio')));
    el.mate = c.appendChild(SK.el('div', 'pleno-mate'));
    c.addEventListener('click', tocar);
    if (desde && desde.width) {
      x = desde.width / r.offsetWidth; y = desde.height / r.offsetHeight;
      n.style.setProperty('--sx', x.toFixed(3)); n.style.setProperty('--sy', y.toFixed(3));
      n.style.transformOrigin = Math.round(desde.left / (1 - x)) + 'px ' + Math.round(desde.top / (1 - y)) + 'px';
    }
    E.pleno = 'pomodoro';
    r.classList.add('con-pleno');
    r.appendChild(c);
    ver(false);
    c.focus({ preventScroll: true });
    if (desde) SK.animar(c, 'entra', 320);
    SK.ventana.tapar({ el: c, cerrar: o.volver });
  }
  function boton(caja, clase, icono, texto, fn) {
    var b = caja.appendChild(SK.el('button', 'btn ' + clase, icono));
    if (texto) b.setAttribute('aria-label', texto);
    b.addEventListener('click', function (e) { e.stopPropagation(); if (el) fn(); });
    return b;
  }
  // Un toque muestra los controles un rato; otro los esconde. En pausa quedan fijos (.pausa).
  function ver(si) {
    clearTimeout(el.t);
    el.ver = si;
    el.raiz.classList.toggle('ver', si);
    if (si) el.t = setTimeout(function () { ver(false); }, VER);
  }
  function tocar() { if (el && el.anda) ver(!el.ver); }

  function texto(n, t) { if (n.textContent !== t) n.textContent = t; }
  // e: la cuenta (pomodoro.js); s: los segundos que faltan. El DOM se toca solo si cambió algo.
  function pintar(e, s, rondas) {
    var arco, anda = !!e.hasta;
    if (!el) return;
    arco = String(Math.round(VUELTA * (1 - s / e.total)));
    texto(el.num, String(s > 60 ? Math.ceil(s / 60) : s));
    texto(el.uni, s > 60 ? 'min' : s === 1 ? SK.t('segundo') : SK.t('segundos'));
    texto(el.ronda, anda ? SK.t('Ronda {0} de {1}', e.ronda, rondas) : SK.t('En pausa'));
    if (el.pintado !== arco) { el.pintado = arco; el.arco.setAttribute('stroke-dashoffset', arco); }
    if (el.anda === anda) return;
    el.anda = anda;
    ver(false);
    el.raiz.classList.toggle('pausa', !anda);
    el.play.innerHTML = SK.icono(anda ? 'pausa' : 'reproducir', 30);
    el.play.setAttribute('aria-label', anda ? SK.t('Pausar') : SK.t('Seguir'));
    acompanar();
  }
  function acompanar() { if (el) SK.wgMate.acompanar(E.suspendido ? null : el.mate, el.anda ? 'lee' : 'pausa'); }
  // Devuelve cuántos avisos llegaron mientras tanto.
  function cerrar() {
    var c = el.raiz, n = el.n;
    clearTimeout(el.t);
    el = null;
    SK.wgMate.acompanar(null);
    E.pleno = false;
    guardar(null);
    SK.ventana.tapar(null);
    SK.raiz().classList.remove('con-pleno');
    if (c.contains(document.activeElement)) document.activeElement.blur();
    c.setAttribute('inert', '');
    SK.animar(c, 'sale', SK.MS.rapido, function () { if (c.parentNode) c.parentNode.removeChild(c); });
    return n;
  }
  // Los avisos que llegaron, guardados: es también lo que dice, al recargar, que estaba abierta.
  function guardar(n) { try { if (n === null) localStorage.removeItem('sk.pleno'); else localStorage.setItem('sk.pleno', String(n)); } catch (e) { /* dura hasta recargar */ } }
  function guardada() { var n = null; try { n = localStorage.getItem('sk.pleno'); } catch (e) { /* sin almacenamiento */ } guardar(null); return n; }   // la lee y la olvida

  SK.on('suspension', function (on) { if (!el) return; el.raiz.classList.toggle('oculto', on); ver(false); acompanar(); });
  // Un teclado físico no llega a lo que quedó debajo.
  document.addEventListener('keydown', function (e) { if (el && !E.suspendido && e.key !== 'Escape' && !el.raiz.contains(e.target)) { e.preventDefault(); e.stopPropagation(); el.raiz.focus(); } }, true);

  SK.pleno = { abrir: abrir, cerrar: cerrar, pintar: pintar, guardada: guardada, contar: function (n) { if (el) { el.n += n; guardar(el.n); } } };
})();
