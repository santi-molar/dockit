// Fotos: widget de Inicio. 2 × 2, 2 × 4 o 3 × 2; en 2 × 2, también con forma de galleta. Se cargan en la PC (/pc, Personalización) y van en
// config.interfaz.fotos: { l: [{ i: imagen, x, y: el punto que se ve, en % }], forma, cada: segundos }. Tocarla la muestra entera, en
// pantalla completa. Cada dispositivo lleva la suya y la recuerda (sk.fotos); sin verse, no cambia ni baja nada. En memoria hay dos:
// la que se ve y la que sigue.
(function () {
  'use strict';
  var SK = window.SK, E = SK.estado, FUNDIDO = 300, UN_DIA = 86400, REINTENTO = 30000, N = 0;
  // S: { i: la imagen, n: su lugar, t: desde cuándo }. P: la pantalla completa, si está abierta. sig: la que se bajó para después, { i, img, p }.
  // turno: uno nuevo por cada cambio, para que uno viejo que termina de bajar no lo pise. fallas: cuántas seguidas no bajaron; se saltean.
  var el = null, z = '', S = leer(), P = null, sig = null, turno = 0, fallas = 0, reloj = 0;

  function leer() { var s = null; try { s = JSON.parse(localStorage.getItem('sk.fotos')); } catch (e) { /* sin almacenamiento */ } return s && s.t > 0 && s.n >= 0 ? s : { i: '', n: 0, t: 0 }; }
  function dejar(l, n) {
    S = { i: l[n].i, n: n, t: Date.now() };
    try { localStorage.setItem('sk.fotos', JSON.stringify(S)); } catch (e) { /* dura hasta recargar */ }
  }
  function datos() { var f = SK.interfaz().fotos; return f && f.l ? f : { l: [], forma: 'cuadro', cada: 300 }; }
  function lugar(l) { var n; for (n = 0; n < l.length; n++) if (l[n].i === S.i) return n; return -1; }
  function vence() {
    var c = datos().cada, d;
    if (c !== UN_DIA) return S.t + c * 1000;
    d = new Date(S.t); d.setHours(24, 0, 0, 0);
    return d.getTime();
  }
  function aLaVista() { return SK.lugares.fijo('fotos') && (P ? !document.hidden && !E.suspendido : SK.widgets.visible() && !el.classList.contains('tapado')); }

  // ---------- Las imágenes ----------
  function crearImg(i) {
    var n = SK.el('img', 'fts-i');
    n.alt = ''; n.draggable = false; n._i = i;
    n.src = '/api/fotos/imagen?h=' + i;
    return n;
  }
  function bajar(i) {
    var g;
    if (sig && sig.i === i) return sig;
    g = sig = { i: i, img: crearImg(i) };
    g.p = g.img.decode();
    g.p.catch(function () { if (sig === g) sig = null; });
    return g;
  }
  function sacar(n) { if (n.parentNode) n.parentNode.removeChild(n); }
  function lista(n) { return n.complete && n.naturalWidth > 0; }
  // No llegó: prueba con otra, o con la misma en un rato.
  function falta(img) {
    if (!img.parentNode) return;
    sacar(img);
    if (!aLaVista()) return;
    if (datos().l.length > 1) pasar(1); else despues();
  }
  function despues() { clearTimeout(reloj); reloj = setTimeout(latir, REINTENTO); }
  // Pone la foto en la caja. img: ya bajada; sin eso, la que estaba se va recién cuando llega.
  function pintar(caja, f, anima, img) {
    var ya = !!img, viejas = [].slice.call(caja.querySelectorAll('.fts-i')), v = viejas[viejas.length - 1];
    if (!v || v._i !== f.i) {
      v = viejas.filter(lista).pop();   // la que se ve: puede haber otra a medio bajar
      viejas.forEach(function (o) { if (o !== v) sacar(o); });
      img = img || crearImg(f.i);
      if (!ya) img.onerror = falta.bind(null, img);
      caja.insertBefore(img, v ? v.nextSibling : caja.firstChild);
      if (v && anima) {
        SK.animar(img, 'entra', FUNDIDO, function () { sacar(v); });
        if (P) SK.animar(v, 'sale', FUNDIDO);   // enteras, una no tapa a la otra
      } else if (v && ya) sacar(v);
      else if (v) img.onload = sacar.bind(null, v);
    } else img = v;
    img.style.objectPosition = f.x + '% ' + f.y + '%';
  }

  // ---------- Pasar ----------
  function pasar(d, anima) {
    var l = datos().l, mio = ++turno, n, g;
    if (l.length < 2) return;
    if (fallas > l.length - 2) fallas = 0;
    n = (Math.max(lugar(l), 0) + d * (1 + fallas) + l.length) % l.length;
    clearTimeout(reloj);
    g = bajar(l[n].i);
    g.p.then(function () {
      if (mio !== turno || !aLaVista()) return;
      sig = null; fallas = 0;
      dejar(l, n);
      mostrar(anima, g.img);
    }, function () {
      if (mio !== turno) return;
      S.t = Date.now(); fallas++;   // queda la que está, hasta el próximo cambio, que prueba con la otra
      if ((P ? P.fotos : el).querySelector('.fts-i')) programar(); else despues();
    });
  }
  function programar() {
    clearTimeout(reloj);
    if (datos().l.length > 1 && !window.MUESTRA) reloj = setTimeout(function () { latir(true); }, Math.max(1000, vence() - Date.now()));
  }
  // La que va, y la que sigue ya lista. En la vista previa de /pc queda fija.
  function mostrar(anima, img) {
    var l = datos().l, n = lugar(l);
    pintar(P ? P.fotos : el, l[n], anima, img);
    el.setAttribute('aria-label', SK.t('Foto {0} de {1}, ver en pantalla completa', n + 1, l.length));
    if (P && el.querySelector('.fts-i') && el.querySelector('.fts-i')._i !== l[n].i) pintar(el, l[n]);   // la de atrás, la misma: no queda otra en memoria
    if (P) P.fotos.setAttribute('aria-label', SK.t('Foto {0} de {1}', n + 1, l.length));
    if (l.length > 1 && !window.MUESTRA) bajar(l[(n + 1) % l.length].i);
    programar();
  }
  // anima: ya se estaba viendo. Al volver a verse pasa una sola, sin fundido.
  function latir(anima) {
    var l = datos().l, hay = !!l.length;
    if (!el) return;
    clearTimeout(reloj);
    turno++;
    if (P && (!hay || !SK.lugares.fijo('fotos'))) return cerrar();
    vestir(hay);
    if (!hay || !aLaVista()) { sig = null; return; }
    if (window.MUESTRA) S.i = window.MUESTRA.foto() || l[0].i;   // la que se está encuadrando en /pc, o la primera
    if (lugar(l) < 0) dejar(l, Math.min(S.n, l.length - 1));
    if (S.t > Date.now()) S.t = Date.now();   // cambiaron la hora del dispositivo
    mostrar();
    if (l.length > 1 && Date.now() >= vence()) pasar(1, anima === true);
  }
  // La forma, y lo que dice sin fotos.
  function vestir(hay) {
    var g = hay && z === 'm' && datos().forma === 'galleta', f = g ? 'g' + el._w + '-' + el._h : hay ? 'c' : '';
    if (el._f === f) return;
    el._f = f;
    el.innerHTML = '';
    el.style.clipPath = '';
    if (hay) { el.setAttribute('role', 'button'); el.tabIndex = 0; }
    else {
      el.removeAttribute('role'); el.removeAttribute('tabindex'); el.setAttribute('aria-label', SK.t('Fotos'));
      el.innerHTML = '<div class="fts-nada">' + SK.icono('imagen', SK.movil ? 30 : 40) + '<span>' + SK.esc(SK.t('Agregá fotos desde la PC')) + '</span></div>';
    }
    if (!g) return;
    N++;
    el.insertAdjacentHTML('beforeend', '<svg class="fts-corte" aria-hidden="true"><clipPath id="fts-g' + N + '"><path d="' + SK.relojes.galleta(el._w / 2, el._h / 2, Math.min(el._w, el._h) / 2) + '"/></clipPath></svg>');
    el.style.clipPath = 'url(#fts-g' + N + ')';
  }

  // ---------- Pantalla completa ----------
  function abrir() {
    var c, r = SK.raiz(), b;
    if (P || !datos().l.length || !aLaVista()) return;
    SK.ventana.cerrarYa();
    c = SK.el('div', 'fts-ple');
    P = { raiz: c, fotos: c.appendChild(SK.el('div', 'fts-caja')) };
    c.setAttribute('role', 'region'); c.setAttribute('aria-label', SK.t('Fotos')); c.tabIndex = -1;
    P.fotos.setAttribute('role', 'img');
    b = c.appendChild(SK.el('button', 'btn fts-x', SK.icono('cerrar', 24)));
    b.setAttribute('aria-label', SK.t('Cerrar'));
    c.addEventListener('click', cerrar);
    deslizar(c);
    E.pleno = 'fotos';
    r.classList.add('con-fotos');
    r.appendChild(c);
    c.focus({ preventScroll: true });
    SK.animar(c, 'entra', SK.MS.normal);
    SK.ventana.tapar({ el: c, cerrar: cerrar });
    SK.emit('pleno');   // de paso, inicio.js llama a latir
  }
  function cerrar() {
    var c = P && P.raiz;
    if (!c) return;
    P = null;
    E.pleno = false;
    SK.ventana.tapar(null);
    SK.raiz().classList.remove('con-fotos');
    if (c.contains(document.activeElement)) document.activeElement.blur();
    c.setAttribute('inert', '');
    SK.animar(c, 'sale', SK.MS.rapido, function () { sacar(c); });
    SK.emit('pleno');
  }
  // De costado pasa a la que sigue o a la anterior.
  function deslizar(n) {
    var x = 0, y = 0, un = false;
    n.addEventListener('touchstart', function (e) { un = e.touches.length === 1; x = e.touches[0].clientX; y = e.touches[0].clientY; }, { passive: true });
    n.addEventListener('touchend', function (e) {
      var p = e.changedTouches[0], dx = p.clientX - x;
      if (!un || Math.abs(dx) < 24 || Math.abs(dx) < Math.abs(p.clientY - y)) return;
      un = false;
      if (e.cancelable) e.preventDefault();   // que no cuente como un toque
      pasar(dx < 0 ? 1 : -1, true);
    });
  }
  // Con teclado: las flechas pasan, y lo que quedó debajo no recibe nada.
  document.addEventListener('keydown', function (e) {
    if (!P || e.key === 'Escape') return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') pasar(e.key === 'ArrowRight' ? 1 : -1, true);
    if (!P.raiz.contains(e.target)) { e.preventDefault(); e.stopPropagation(); P.raiz.focus(); }
  }, true);

  SK.wgFotos = {
    latir: latir, cerrar: cerrar,
    // c: su caja en la cuadrícula, con el tamaño.
    poner: function (c) { z = c.z; el._w = c.w; el._h = c.h; },
    crear: function (raiz) {
      el = raiz;
      el.classList.add('fts', 'tarjeta');
      el.addEventListener('click', abrir);
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(); } });
      if (!SK.movil) deslizar(el);   // en el celular, ese gesto cambia de página
      SK.on('preferencias', function (k) { if (k === 'fotos') latir(true); });
      ['pantalla', 'suspension'].forEach(function (n) { SK.on(n, function () { if (SK.pantallaActual() !== 'inicio') cerrar(); latir(); }); });
      document.addEventListener('visibilitychange', function () { latir(); });
    }
  };
})();
