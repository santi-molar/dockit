// Pomodoro: widget medio de Inicio (GUIA-ESTILO.md §13). Los tiempos se eligen en la PC (/pc,
// Personalización; config.interfaz.pomodoro). La cuenta es de cada dispositivo y se guarda con la hora a la que termina:
// sigue bien al recargar, en otra pantalla o en suspensión.
// En pantalla completa (pomodoro-pleno.js), si se prendió en la PC: tapa Inicio durante el enfoque y no deja pasar ningún aviso. Se abre al empezar o
// seguir un enfoque, al tocar el anillo y sola cuando termina un descanso; se cierra siempre a Inicio.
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
  var SK = window.SK, E = SK.estado, el = {}, P = null, reloj = 0;
  var VUELTA = 2 * Math.PI * 66, TARDE = 120000;   // no se avisa de lo que terminó hace más de 2 min (el dispositivo dormía)
  var CALMA = 10000, toque = 0, espera = 0, tEspera = 0, listo = false;   // espera: desde cuándo la pantalla completa espera a que dejen de tocar; listo: ya se puede abrir ('sola', quedó pendiente)

  function tiempos() { return SK.interfaz().pomodoro || FABRICA; }
  function minutos(e) { return Math.round(e.total / 60); }
  function poner(e) {
    P = e;
    try { localStorage.setItem('sk.pomodoro', JSON.stringify(e)); } catch (x) { /* dura hasta recargar */ }
  }
  // Para el mate: 'foco' o 'corto', andando; 'pausa', un enfoque empezado; '', lo demás.
  function estado() { return !P || !SK.lugares.fijo('pomodoro') ? '' : P.hasta ? P.fase : P.fase === 'foco' && !entero(P, 0) ? 'pausa' : ''; }
  function empezado() { return P.fase === 'foco' && (!!P.hasta || !entero(P, 0)); }
  function boton(caja, clase, icono, tam, texto, fn) {
    var b = caja.appendChild(SK.el('button', 'btn ' + clase, SK.icono(icono, tam)));
    b.setAttribute('aria-label', texto);
    b.addEventListener('click', fn);
    return b;
  }

  // Lo llama inicio.js con la caja del widget.
  SK.pomodoro = { latir: latir, estado: estado, retomar: retomar, crear: function (raiz) {
    var c;
    raiz.classList.add('tarjeta');
    raiz.setAttribute('role', 'group');
    raiz.setAttribute('aria-label', 'Pomodoro');
    el.raiz = raiz;
    el.fase = raiz.appendChild(SK.el('div', 'pom-fase'));
    c = raiz.appendChild(SK.el('div', 'pom-reloj',
      '<svg viewBox="0 0 144 144" aria-hidden="true"><circle class="pom-pista" cx="72" cy="72" r="66"/><circle class="pom-falta" cx="72" cy="72" r="66" stroke-dasharray="' + VUELTA.toFixed(1) + '"/></svg>'));
    el.reloj = c;
    c.addEventListener('click', reabrir);
    c.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); reabrir(); } });
    el.arco = c.querySelector('.pom-falta');
    el.tiempo = c.appendChild(SK.el('div', 'pom-tiempo'));
    el.ronda = c.appendChild(SK.el('div', 'pom-ronda'));
    c = raiz.appendChild(SK.el('div', 'pom-botones'));
    boton(c, 'btn-icono gris', 'reiniciar', 22, SK.t('Reiniciar'), function () { cambiar(reiniciar(P, tiempos(), Date.now())); });
    el.play = boton(c, 'pom-play', 'reproducir', 26, SK.t('Empezar'), function () { cambiar(alternar(P, Date.now()), true); });
    boton(c, 'btn-icono gris', 'siguiente', 22, SK.t('Saltar a lo que sigue'), function () { cambiar(sigue(P, tiempos(), Date.now()), true); });

    try { P = JSON.parse(localStorage.getItem('sk.pomodoro')); } catch (e) { P = null; }
    P = valido(P) ? ajustar(P, tiempos(), Date.now()) : nuevo(tiempos());
    ['pantalla', 'suspension'].forEach(function (n) { SK.on(n, latir); });
    document.addEventListener('visibilitychange', latir);
    SK.on('preferencias', function (k) {
      if (k === 'pomodoro') cambiar(ajustar(P, tiempos(), Date.now()));
    });
    latir();
  } };
  // abre: lo tocó la persona en el widget; si quedó andando un enfoque, crece hasta tapar todo.
  function cambiar(e, abre) {
    poner(e);
    if (!P.hasta || P.fase !== 'foco') espera = 0;
    latir();
    if (abre && P.hasta && P.fase === 'foco') abrir(true);
    SK.emit('pomodoro');
  }

  // ---------- En pantalla completa ----------
  function abierta() { return E.pleno === 'pomodoro'; }   // también puede estar una foto (fotos.js)
  function opcion() { return !!SK.pleno && tiempos().pleno === true && SK.lugares.fijo('pomodoro'); }
  // Con un enfoque empezado, el anillo la vuelve a abrir: recién ahí es un botón.
  function reabrir() { if (empezado()) abrir(true); }
  function anillo() {
    var si = opcion() && empezado(), r = el.reloj;
    if (el.abre === si) return;
    el.abre = si;
    if (!si) return ['role', 'tabindex', 'aria-label'].forEach(function (k) { r.removeAttribute(k); });
    r.setAttribute('role', 'button'); r.setAttribute('tabindex', '0'); r.setAttribute('aria-label', SK.t('Ver en pantalla completa'));
  }
  // De dónde crece: del widget, o del medio si no se lo ve.
  function anclar() { return el.raiz.classList.contains('tapado') ? { width: 0 } : SK.rectEnApp(el.raiz); }
  function abrir(anima) {
    if (!opcion() || abierta()) return;
    espera = 0;
    SK.wgFotos.cerrar();
    SK.ventana.cerrarYa();
    if (SK.pantallaActual() !== 'inicio') SK.ir('inicio');
    if (P.hasta) SK.aviso.cerrar();
    SK.pleno.abrir({
      play: function () { cambiar(alternar(P, Date.now())); if (P.hasta) SK.aviso.cerrar(); SK.emit('pleno'); },
      sigue: function () { P = sigue(P, tiempos(), Date.now()); salir(); cambiar(P); },
      volver: function () { salir(); }
    }, anima ? anclar() : null);
    SK.pleno.contar(0);
    SK.emit('pleno');
    latir();
  }
  function llegaron(n) { return !n ? '' : n === 1 ? SK.t('Llegó 1 aviso') : SK.t('Llegaron {0} avisos', n); }
  // Vuelve a Inicio, sin cortar la cuenta. avisa: lo que se dice, con los avisos que llegaron; sin eso, solo cuántos, si hubo.
  function salir(avisa) {
    var n;
    if (!abierta()) return;
    n = SK.pleno.cerrar();
    if (avisa) avisa(n);
    else if (n) SK.aviso({ app: 'Pomodoro', icono: 'temporizador', nombre: llegaron(n), texto: SK.t('Mientras te enfocabas') });
    SK.emit('pleno');   // después del aviso: lo que quedó esperando no lo pisa
    latir();
  }
  // Terminó un descanso y arrancó otro enfoque: se abre sola, sin aviso. En Control remoto no; si están tocando o hay una ventana
  // abierta, se avisa y se abre a los 10 s sin toques. Devuelve si hay que avisar.
  function abrirSola() {
    if (E.suspendido) SK.suspension.salir();
    if (SK.pantallaActual() === 'control') return true;
    if (Date.now() - toque < CALMA || SK.ventana.hay()) { espera = Date.now(); esperar(); return true; }
    abrir(true);
    return false;
  }
  function esperar() {
    var d;
    clearTimeout(tEspera);
    if (!espera || document.hidden) return;   // al volver a verse, latir la retoma
    if (!P.hasta || P.fase !== 'foco' || !opcion() || abierta() || E.suspendido || SK.pantallaActual() === 'control') { espera = 0; return; }
    d = Math.max(toque, espera) + CALMA - Date.now();
    if (d > 0) tEspera = setTimeout(esperar, d); else abrir(true);
  }
  // Al cargar la página (arranque.js): si se recargó en pleno enfoque, sigue ahí, salvo que la persona haya salido.
  function retomar() {
    var n = SK.pleno.guardada(), sola = listo === 'sola';
    listo = true;
    if (!opcion() || !(sola || (n !== null && empezado()))) return;
    abrir(false);
    SK.pleno.contar(+n || 0);
  }
  // En el enfoque a pantalla completa no se muestra ningún aviso: lo miran todos los que avisan.
  SK.avisosQuietos = function () { return abierta() && !!P.hasta; };
  ['touchstart', 'touchend', 'mousedown', 'keydown'].forEach(function (n) { document.addEventListener(n, function () { toque = Date.now(); }, { passive: true, capture: true }); });

  // Una vuelta por segundo solo con el widget a la vista; si no, un único despertador para el final de la fase. Con la
  // página oculta, nada: al volver se pone al día (y ahí avisa, si terminó hace poco).
  function latir() {
    var ahora = Date.now(), r, d, aLaVista, tarde, avisa;
    clearTimeout(reloj);
    if (document.hidden) return;
    if (abierta() && !opcion()) return salir();   // se apagó la opción, o se sacó el widget
    if (!SK.lugares.fijo('pomodoro')) {   // no está en Inicio: si lo sacaron a mitad de camino, empieza de nuevo
      if (P.hasta || P.ronda > 1 || P.fase !== 'foco' || !entero(P, ahora)) { poner(nuevo(tiempos())); SK.emit('pomodoro'); }
      return;
    }
    r = alDia(P, tiempos(), ahora);
    if (r.e !== P) poner(r.e);
    if (r.fin) {
      tarde = ahora - r.fin >= TARDE;
      avisa = !abierta();
      if (P.fase === 'foco' && P.hasta) {
        if (avisa && opcion()) { if (listo) avisa = abrirSola(); else { avisa = false; listo = 'sola'; } }
      } else if (abierta()) salir(tarde ? null : avisar);
      if (avisa && !tarde) avisar();
      SK.emit('pomodoro', tarde ? '' : P.fase === 'corto' ? 'foco' : 'corto');
      return latir();
    }
    if (espera) esperar();
    if (abierta()) SK.pleno.pintar(P, falta(P, ahora), tiempos().rondas);
    aLaVista = SK.widgets.visible() && !el.raiz.classList.contains('tapado');
    if (aLaVista) pintar(ahora);
    if (!P.hasta) return;
    d = P.hasta - ahora;
    reloj = setTimeout(latir, aLaVista || abierta() ? d % 1000 || 1000 : d);
  }
  // El DOM se toca solo si cambió algo; el arco, de a un píxel.
  function texto(n, t) { if (n.textContent !== t) n.textContent = t; }
  function pintar(ahora) {
    var s = falta(P, ahora), foco = P.fase === 'foco', arco = String(Math.round(VUELTA * (1 - s / P.total)));
    texto(el.fase, foco ? SK.t('Enfoque') : SK.t('Descanso'));
    texto(el.tiempo, ('0' + Math.floor(s / 60)).slice(-2) + ':' + ('0' + s % 60).slice(-2));
    anillo();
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
  // n: los avisos que llegaron en la pantalla completa.
  function avisar(n) {
    if (E.suspendido) SK.suspension.salir();
    SK.aviso({
      app: 'Pomodoro', icono: 'temporizador', duracion: 12000,
      nombre: P.fase === 'corto' ? SK.t('Terminó el enfoque') : SK.t('Terminó el descanso'),
      texto: !P.hasta ? SK.t('Completaste todas las rondas') : P.fase === 'corto' ? SK.t('Descanso de {0} min', minutos(P)) + (n ? ' · ' + llegaron(n) : '') : SK.t('Enfoque de {0} min', minutos(P))
    });
  }
})();
