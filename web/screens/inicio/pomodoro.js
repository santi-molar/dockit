// Pomodoro: widget medio de Inicio (GUIA-ESTILO.md §13, solo en la tablet). Los tiempos se eligen en la PC (/pc,
// Personalización; config.interfaz.pomodoro). La cuenta es de cada dispositivo y se guarda con la hora a la que termina:
// sigue bien al recargar, en otra pantalla o en suspensión.
// La cuenta (arriba) son funciones puras, sin DOM, que prueba test/test-pomodoro.js.
//   e: { fase: 'foco' | 'corto', ronda, total (s), queda (s, en pausa), hasta (ms en que termina; 0, en pausa) }
//   c: { foco (min), corto (min), rondas }
(function () {
  'use strict';
  var FABRICA = { foco: 25, corto: 5, rondas: 4 };
  function nuevo(c, fase, ronda) { return { fase: fase || 'foco', ronda: ronda || 1, total: c[fase || 'foco'] * 60, queda: c[fase || 'foco'] * 60, hasta: 0 }; }
  function falta(e, ahora) { return e.hasta ? Math.min(e.total, Math.max(0, Math.ceil((e.hasta - ahora) / 1000))) : e.queda; }
  function entero(e, ahora) { return falta(e, ahora) === e.total; }
  // Lo que sigue: enfoque, descanso y otra ronda. Después del último descanso vuelve a la primera ronda, en pausa.
  function sigue(e, c, desde) {
    var n = e.fase === 'foco' ? nuevo(c, 'corto', e.ronda) : nuevo(c, 'foco', e.ronda < c.rondas ? e.ronda + 1 : 1);
    if (e.hasta && !(e.fase === 'corto' && n.ronda === 1)) n.hasta = desde + n.total * 1000;
    return n;
  }
  // Pone al día la cuenta: si estuvo mucho sin mirarse (página dormida), pasa todas las fases que hayan terminado.
  // Devuelve { e, fin: cuándo terminó la última, o 0 }.
  function alDia(e, c, ahora) {
    var fin = 0;
    // El reloj del dispositivo se atrasó (hora de la red): no puede faltar más que la fase entera.
    if (e.hasta && e.hasta - ahora > e.total * 1000) { e = copiar(e); e.hasta = ahora + e.total * 1000; }
    while (e.hasta && e.hasta <= ahora) { fin = e.hasta; e = sigue(e, c, fin); }
    return { e: e, fin: fin };
  }
  function copiar(e) { return { fase: e.fase, ronda: e.ronda, total: e.total, queda: e.queda, hasta: e.hasta }; }
  function alternar(e, ahora) {
    var n = copiar(e);
    n.queda = falta(e, ahora);
    n.hasta = e.hasta ? 0 : ahora + n.queda * 1000;
    return n;
  }
  // La fase entera, en pausa. Si ya lo estaba, vuelve a la primera ronda.
  function reiniciar(e, c, ahora) { return !e.hasta && entero(e, ahora) ? nuevo(c) : nuevo(c, e.fase, Math.min(e.ronda, c.rondas)); }
  // Cambiaron los tiempos en la PC: lo que ya empezó termina como estaba.
  function ajustar(e, c, ahora) {
    var n = copiar(e);
    if (!e.hasta && entero(e, ahora)) n = nuevo(c, e.fase, e.ronda);
    n.ronda = Math.min(n.ronda, c.rondas);
    return n;
  }
  function valido(e) {
    return !!e && (e.fase === 'foco' || e.fase === 'corto') && e.ronda >= 1 && e.ronda <= 8 && e.ronda % 1 === 0 && e.total >= 60 && e.total <= 5400 &&
      e.queda >= 0 && e.queda <= e.total && typeof e.hasta === 'number' && e.hasta >= 0;
  }
  var M = { nuevo: nuevo, falta: falta, sigue: sigue, alDia: alDia, alternar: alternar, reiniciar: reiniciar, ajustar: ajustar, valido: valido, FABRICA: FABRICA };
  if (typeof module !== 'undefined' && module.exports) { module.exports = M; return; }

  // ---------- Widget ----------
  var SK = window.SK, E = SK.estado, el = {}, P = null, reloj = 0, enfoque = false;
  var VUELTA = 2 * Math.PI * 66, TARDE = 120000;   // no se avisa de lo que terminó hace más de 2 min (el dispositivo dormía)

  function tiempos() { return SK.interfaz().pomodoro || FABRICA; }
  function minutos(e) { return Math.round(e.total / 60); }
  function poner(e) {
    P = e;
    try { localStorage.setItem('sk.pomodoro', JSON.stringify(e)); } catch (x) { /* dura hasta recargar */ }
  }
  function boton(caja, clase, icono, tam, texto, fn) {
    var b = caja.appendChild(SK.el('button', 'btn ' + clase, SK.icono(icono, tam)));
    b.setAttribute('aria-label', texto);
    b.addEventListener('click', fn);
    return b;
  }

  // Lo llama inicio.js con la caja del widget.
  SK.pomodoro = { latir: latir, crear: function (raiz) {
    var c;
    raiz.classList.add('tarjeta');
    raiz.setAttribute('role', 'group');
    raiz.setAttribute('aria-label', 'Pomodoro');
    el.raiz = raiz;
    el.fase = raiz.appendChild(SK.el('div', 'pom-fase'));
    c = raiz.appendChild(SK.el('div', 'pom-reloj',
      '<svg viewBox="0 0 144 144" aria-hidden="true"><circle class="pom-pista" cx="72" cy="72" r="66"/><circle class="pom-falta" cx="72" cy="72" r="66" stroke-dasharray="' + VUELTA.toFixed(1) + '"/></svg>'));
    el.arco = c.querySelector('.pom-falta');
    el.tiempo = c.appendChild(SK.el('div', 'pom-tiempo'));
    el.ronda = c.appendChild(SK.el('div', 'pom-ronda'));
    c = raiz.appendChild(SK.el('div', 'pom-botones'));
    boton(c, 'btn-icono gris', 'reiniciar', 22, SK.t('Reiniciar'), function () { cambiar(reiniciar(P, tiempos(), Date.now())); });
    el.play = boton(c, 'pom-play', 'reproducir', 26, SK.t('Empezar'), function () { cambiar(alternar(P, Date.now())); });
    boton(c, 'btn-icono gris', 'siguiente', 22, SK.t('Saltar a lo que sigue'), function () { cambiar(sigue(P, tiempos(), Date.now())); });

    try { P = JSON.parse(localStorage.getItem('sk.pomodoro')); } catch (e) { P = null; }
    P = valido(P) ? ajustar(P, tiempos(), Date.now()) : nuevo(tiempos());
    ['pantalla', 'suspension'].forEach(function (n) { SK.on(n, latir); });
    document.addEventListener('visibilitychange', latir);
    SK.on('preferencias', function (k) {
      if (k === 'pomodoro') cambiar(ajustar(P, tiempos(), Date.now()));
    });
    latir();
  } };
  function cambiar(e) { poner(e); latir(); }

  // Una vuelta por segundo solo con el widget a la vista; si no, un único despertador para el final de la fase. Con la
  // página oculta, nada: al volver se pone al día (y ahí avisa, si terminó hace poco).
  function latir() {
    var ahora = Date.now(), r, d, aLaVista;
    clearTimeout(reloj);
    if (document.hidden) return;
    if (!SK.lugares.fijo('pomodoro')) {   // no está en Inicio: si lo sacaron a mitad de camino, empieza de nuevo
      if (P.hasta || P.ronda > 1 || P.fase !== 'foco' || !entero(P, ahora)) poner(nuevo(tiempos()));
      contar();
      return;
    }
    r = alDia(P, tiempos(), ahora);
    if (r.e !== P) poner(r.e);
    contar();
    if (r.fin && ahora - r.fin < TARDE) avisar();
    aLaVista = SK.widgets.visible() && !el.raiz.classList.contains('tapado');
    if (aLaVista) pintar(ahora);
    if (!P.hasta) return;
    d = P.hasta - ahora;
    reloj = setTimeout(latir, aLaVista ? d % 1000 || 1000 : d);
  }
  // Para Docki: si hay un enfoque en marcha.
  function contar() {
    var si = !!P.hasta && P.fase === 'foco';
    if (si !== enfoque) { enfoque = si; SK.emit('enfoque', si); }
  }
  // El DOM se toca solo si cambió algo; el arco, de a un píxel.
  function texto(n, t) { if (n.textContent !== t) n.textContent = t; }
  function pintar(ahora) {
    var s = falta(P, ahora), foco = P.fase === 'foco', arco = String(Math.round(VUELTA * (1 - s / P.total)));
    texto(el.fase, foco ? SK.t('Enfoque') : SK.t('Descanso'));
    texto(el.tiempo, ('0' + Math.floor(s / 60)).slice(-2) + ':' + ('0' + s % 60).slice(-2));
    texto(el.ronda, SK.t('Ronda {0} de {1}', P.ronda, tiempos().rondas));
    el.raiz.classList.toggle('descanso', !foco);
    if (el.pintado !== arco) { el.pintado = arco; el.arco.setAttribute('stroke-dashoffset', arco); }
    if (el.anda !== !!P.hasta) {
      el.anda = !!P.hasta;
      el.play.innerHTML = SK.icono(el.anda ? 'pausa' : 'reproducir', 26);
      el.play.setAttribute('aria-label', el.anda ? SK.t('Pausar') : SK.t('Empezar'));
    }
  }
  // Terminó una fase: se avisa en cualquier pantalla. Si estaba en suspensión, se despierta para que se vea.
  function avisar() {
    if (E.suspendido) SK.suspension.salir();
    SK.aviso({
      app: 'Pomodoro', duracion: 12000, acciones: [{ texto: SK.t('Descartar'), tipo: 'texto' }],
      titulo: P.fase === 'corto' ? SK.t('Terminó el enfoque') : SK.t('Terminó el descanso'),
      texto: !P.hasta ? SK.t('Completaste todas las rondas') : P.fase === 'corto' ? SK.t('Descanso de {0} min', minutos(P)) : SK.t('Enfoque de {0} min', minutos(P))
    });
  }
})();
