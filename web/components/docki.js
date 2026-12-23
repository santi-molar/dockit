// Docki en el dispositivo: en la tablet, entre los botones de la barra lateral y el reloj; en el celular, abajo a la izquierda, al lado
// de la barra de música. Se prende y se apaga en la PC (Personalización). No consulta nada: mira lo que Dockit ya sabe, y solo se
// vuelve a dibujar cuando cambia de estado. Al cambiar hace un gesto corto con la cabeza, una sola vez, y queda quieto.
(function () {
  'use strict';
  var SK = window.SK, D = SK.dibujoDocki;
  var CORTE = 6000, CALMA = 2500;   // sin respuesta de la PC antes de darse por perdido; espera al volver a la calma (p. ej. entre dos canciones)
  var NOMBRES = { aviso: SK.t('llegó un aviso'), normal: SK.t('todo en orden'), musica: SK.t('escuchando música'), exigido: SK.t('la PC está exigida'), jugando: SK.t('Modo juego activado'), enfocado: SK.t('en enfoque'), perdido: SK.t('sin conexión con la PC') };

  // Cuánto dura el gesto de cada estado, en ms (sus movimientos, en estructura.css); vuelve: cuando se va un aviso.
  var GESTOS = { normal: 450, musica: 1600, exigido: 700, jugando: 500, enfocado: 500, perdido: 550, aviso: 500, vuelve: 250 };
  var donde = '', llego = 0, dedos = 0;
  function soltar(e) {
    dedos = e.touches.length;
    ['touchend', 'touchcancel'].forEach(function (n) { e.currentTarget.removeEventListener(n, soltar); });
  }
  // Sin gesto si no se ve, si hace menos de ms que cambió la pantalla (o arrancó) o si hay un dedo apoyado (puede estar moviendo un deslizador).
  function puede(ms) {
    var p = SK.pantallaActual();
    if (p !== donde) { donde = p; llego = Date.now(); }
    return p !== 'letra' && p !== 'suspension' && Date.now() - llego > ms && !dedos && !document.hidden && SK.pref.docki() && !SK.raiz().classList.contains('docki-en-capsula');
  }

  SK.docki = function (raiz) {
    var el = SK.el('div', 'docki'), color = '', s = { aviso: false, sinPc: false, juego: false, exigida: false, enfoque: false, suena: false };
    var c = { n: 0, si: false }, visto = null, corte = 0, espera = 0, sigue = null;   // sigue: el que está esperando
    el.setAttribute('role', 'img');

    function mirar() {
      var k = D.elegir(s);
      if (espera && k === sigue) return;
      clearTimeout(espera); espera = 0; sigue = k;
      if (k === visto) return;
      if (visto && visto !== 'aviso' && k === 'normal') espera = setTimeout(function () { dibujar(k); }, CALMA); else dibujar(k);
    }
    function parar() { SK.animar.parar(el.lastChild, 'entra'); }
    // Los primeros 4 s en una pantalla llegan sus datos (música, PC, Modo juego): eso no es una novedad. Un aviso sí.
    function dibujar(k) {
      var antes = visto, g = antes === 'aviso' && k !== 'aviso' ? 'vuelve' : k, si = puede(k === 'aviso' || g === 'vuelve' ? 400 : 4000);
      espera = 0; visto = k;
      el.innerHTML = D.dibujo(k, k === 'aviso' && color);
      el.setAttribute('aria-label', 'Docki: ' + NOMBRES[k]);
      if (!si || !antes || antes === k) return;   // ni al arrancar ni con un aviso atrás de otro
      el.setAttribute('data-gesto', g);
      SK.animar(el.lastChild, 'entra', GESTOS[g]);
    }
    function poner(k, v) { if (s[k] === v) return; s[k] = v; mirar(); }
    function mostrar() { raiz.classList.toggle('con-docki', SK.pref.docki()); }

    // Un aviso en Inicio (avisos.js): levanta la cabeza y toma el color de la app, de una. null: se fue.
    SK.on('docki-aviso', function (o) {
      if (o) color = D.distinto(o.color, getComputedStyle(raiz).getPropertyValue('--primary'));
      if (o && s.aviso) return dibujar('aviso');
      poner('aviso', !!o);
    });
    SK.on('red', function (si) {
      if (si) { clearTimeout(corte); corte = 0; poner('sinPc', false); }
      else if (!corte && !s.sinPc) corte = setTimeout(function () { corte = 0; poner('sinPc', true); }, CORTE);
    });
    SK.on('pc', function (d) {
      c = d ? D.carga(c, d.cpu && d.cpu.load, d.gpu && d.gpu.load) : { n: 0, si: false };
      s.juego = !!(d && d.power && d.power.on); s.exigida = c.si;
      mirar();
    });
    SK.on('juego', function (si) { poner('juego', si); });
    // Fuera de Inicio no se mide la PC: lo último que se supo ya no vale.
    SK.on('pantalla', function (n) { puede(0); parar(); if (n !== 'inicio') { c = { n: 0, si: false }; s.juego = s.exigida = false; mirar(); } });
    SK.on('reproductor', function (d) { poner('suena', !!(d && d.is_playing)); });
    SK.on('enfoque', function (si) { poner('enfoque', si); });
    SK.on('preferencias', function (k) { if (k === 'docki') mostrar(); });
    // Con un dedo apoyado se queda quieto. Se escucha en lo tocado: si sale de la página, su touchend no llega al documento.
    document.addEventListener('touchstart', function (e) {
      dedos = e.touches.length; parar();
      ['touchend', 'touchcancel'].forEach(function (n) { e.target.addEventListener(n, soltar, { passive: true }); });
    }, { passive: true, capture: true });
    mirar(); mostrar();
    raiz.appendChild(el);
  };

  // El aviso, con Docki: un globito al lado de él en Inicio y una cápsula con su cabeza en lo demás. Es el mismo elemento con otra
  // clase, así no se pierde al cambiar de pantalla. Cuándo aparece y cuándo se va lo maneja avisos.js.
  SK.docki.aviso = function (o, cerrar) {
    var el = SK.el('div', 'aviso con-docki-aviso', D.cabeza()), logo, cuerpo, meta, titulo, texto, cuenta, x;
    if (o.logo) {
      logo = el.appendChild(SK.el('img', 'aviso-logo'));
      logo.alt = '';
      logo.addEventListener('error', function () { if (logo.parentNode) logo.parentNode.removeChild(logo); });   // app sin ícono
      logo.src = o.logo;
    }
    cuerpo = el.appendChild(SK.el('div', 'aviso-cuerpo'));
    meta = cuerpo.appendChild(SK.el('div', 'aviso-meta recorte'));
    titulo = cuerpo.appendChild(SK.el('b', 'aviso-titulo'));
    texto = cuerpo.appendChild(SK.el('span', 'aviso-texto'));
    cuenta = el.appendChild(SK.el('span', 'aviso-cuenta'));
    x = el.appendChild(SK.el('button', 'btn aviso-x', SK.icono('cerrar', 20)));
    x.setAttribute('aria-label', SK.t('Descartar'));
    x.addEventListener('click', cerrar);
    return { el: el, pintar: function (p) {
      meta.innerHTML = SK.esc(p.app || '') + ' · ' + SK.esc(p.cuando || SK.t('ahora')) + (p.extra ? '<b>' + SK.esc(p.extra) + '</b>' : '');
      titulo.textContent = p.titulo || '';
      texto.textContent = (p.remitente ? p.remitente + ': ' : '') + (p.texto || '');
      cuenta.textContent = p.extra ? (SK.movil ? p.cuantos : p.extra) : '';
      if (p.extra) cuenta.setAttribute('aria-label', p.extra);
      cuenta.classList.toggle('oculto', !p.extra);
    } };
  };
})();
