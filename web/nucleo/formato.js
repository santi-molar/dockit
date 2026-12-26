// Formato de pantalla. Tablet: lienzo fijo de 1280 × 800. Celular (lado corto de menos de 600 px): SK.movil, la clase
// "movil" en <html> y un lienzo de 360 px de alto y ancho flexible (640 en 16:9, 800 en 20:9) que el viewport escala a
// la pantalla real. Las medidas del celular están en styles/celular.css (boceto: docs/bocetos/celular.html).
// Va en el <head>, antes de dibujar. ?formato=celular | tablet lo fuerza, para probar en la PC.
//
// Notch: la página ocupa toda la pantalla (viewport-fit=cover) y #app se corre solo del lado de la cámara (--izq y
// --der en celular.css; en la APK los informa DockitAndroid.margenes()).
// Tamaño: las barras de Android que aparecen un momento achican la ventana. Agrandar se aplica enseguida; achicar,
// solo si a los 4 s sigue más chica. Mientras tanto el lienzo queda como estaba, con las barras encima.
(function () {
  'use strict';
  var SK = window.SK = window.SK || {}, q = /[?&]formato=(celular|tablet)(&|$)/.exec(location.search);
  var ALTO = 360, ANCHO = 640, ESPERA = 4000, raiz = document.documentElement, meta = document.querySelector('meta[name="viewport"]');
  var F = null, puesto = '', libre = 0, achicar = 0, otra = [];   // F: tamaño aplicado { w, h } en px del dispositivo
  SK.movil = q ? q[1] === 'celular' : Math.min(screen.width, screen.height) < 600;
  SK.equipo = SK.movil ? SK.t('el celular') : SK.t('la tablet');
  if (!SK.movil) return;
  raiz.classList.add('movil');

  // w × h: tamaño visible en px del dispositivo (sin la escala). Si la pantalla es muy cuadrada manda el ancho mínimo.
  // Al terminar avisa con el evento 'formato': el notch puede cambiar sin que haya un resize.
  function ajustar(w, h) {
    aplicar(w, h);
    if (SK.emit) SK.emit('formato');
  }
  function aplicar(w, h) {
    var app = document.getElementById('app'), st = raiz.style, p = window.DockitAndroid, s, c, m;
    var notch = app && F && app.offsetWidth ? Math.max(0, parseFloat(st.getPropertyValue('--ancho')) - app.offsetWidth) * F.s : 0;
    s = (w < h ? w / ALTO : Math.min(h / ALTO, (w - notch) / ANCHO)).toFixed(3);
    if (!(+s > 0)) return;
    F = { w: w, h: h, s: +s };
    raiz.classList.toggle('vertical', w < h);   // solo el control remoto (screens/control)
    st.setProperty('--ancho', Math.floor(w / s) + 'px');
    st.setProperty('--alto', Math.floor(h / s) + 'px');
    st.setProperty('--escala', String(Math.min(1, s)));
    if (p && p.margenes) {
      try { m = String(p.margenes()).split(','); } catch (e) { m = []; }
      st.setProperty('--izq', (+m[0] || 0) / s + 'px');
      st.setProperty('--der', (+m[1] || 0) / s + 'px');
      st.setProperty('--arr', (+m[2] || 0) / s + 'px');
    }
    c = 'width=' + Math.round(w / s) + ', initial-scale=' + s + ', minimum-scale=' + s + ', maximum-scale=' + s + ', user-scalable=no, viewport-fit=cover';
    if (c === puesto) return;
    puesto = c;
    meta.setAttribute('content', c);
  }
  function medir() {
    var v = window.visualViewport, a = document.activeElement, w, h;
    if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return;   // con el teclado abierto la ventana se achica: no se cambia la escala
    if (document.hidden || !v || !v.width || !v.height) return;
    w = v.width * v.scale; h = v.height * v.scale;
    if (F && (w < h) !== (F.w < F.h)) { F = null; libre = Date.now() + 1500; }   // giró: las primeras medidas valen todas
    if (!F || Date.now() < libre || (w >= F.w - 1 && h >= F.h - 1)) { clearTimeout(achicar); achicar = 0; ajustar(w, h); return; }
    if (!achicar) achicar = setTimeout(function () { achicar = 0; libre = Date.now() + 100; medir(); }, ESPERA);
  }
  // Chrome a veces avisa antes de tener la medida final: se repite un poco después.
  function revisar() {
    otra.forEach(clearTimeout);
    medir();
    otra = [300, 1000].map(function (ms) { return setTimeout(medir, ms); });
  }
  SK.formato = revisar;   // la APK avisa por acá cuando cambia el lado del notch

  ajustar(Math.max(screen.width, screen.height), Math.min(screen.width, screen.height));
  libre = Date.now() + 3000;
  window.addEventListener('resize', revisar);
  window.addEventListener('load', revisar);
  window.addEventListener('orientationchange', revisar);
  document.addEventListener('fullscreenchange', revisar);
  document.addEventListener('visibilitychange', revisar);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', revisar);
  // Al cerrar el teclado: Chrome pudo haber corrido la página para mostrar el campo.
  document.addEventListener('focusout', function () { window.scrollTo(0, 0); revisar(); });
})();
