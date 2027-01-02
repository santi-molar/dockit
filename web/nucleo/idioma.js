// Idioma de la interfaz. Los textos se escriben en español en el código y pasan por SK.t; las traducciones están en
// web/idiomas/ (en.js; las de la página de la PC, en pc-en.js). Lo que no tiene traducción se ve en español.
// SK.t('Abriendo {0} en la PC', nombre): {0}, {1}… se reemplazan por los demás argumentos.
//
// El idioma es uno solo para todo Dockit y lo guarda la PC (server/idioma.js). Acá se recuerda el último, para dibujar
// bien desde el primer cuadro; si la PC dice otro (SK.idiomaPC), se guarda y se recarga la página.
// Va en el <head>, antes que todo lo demás.
(function () {
  'use strict';
  var SK = window.SK = window.SK || {}, CLAVE = 'sk.idioma', d;
  function leer() { try { return localStorage.getItem(CLAVE); } catch (e) { return null; } }
  function valido(v) { return v === 'es' || v === 'en'; }

  SK.IDIOMAS = { en: {} };   // los completa web/idiomas/*.js
  d = leer();
  SK.idioma = valido(d) ? d : /^es\b/i.test(navigator.language || 'es') ? 'es' : 'en';
  document.documentElement.lang = SK.idioma === 'es' ? 'es-AR' : 'en';

  // SK.enLinux: los textos de /pc que en Linux son otros (idiomas/pc-linux.js).
  SK.t = function (s) {
    var a = arguments, m = SK.IDIOMAS[SK.idioma], x = SK.enLinux && SK.enLinux[SK.idioma], r = x && Object.prototype.hasOwnProperty.call(x, s) ? x[s] : m && Object.prototype.hasOwnProperty.call(m, s) ? m[s] : s;
    return a.length < 2 ? r : r.replace(/\{(\d)\}/g, function (x, n) { var v = a[+n + 1]; return v == null ? '' : String(v); });
  };
  // Separador de miles: 1.234 o 1,234.
  SK.miles = function (n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, SK.idioma === 'es' ? '.' : ','); };

  // Textos fijos del HTML: data-t traduce el texto y data-t-label, el aria-label.
  SK.traducirPagina = function () {
    var l = document.querySelectorAll('[data-t], [data-t-label]'), i;
    for (i = 0; i < l.length; i++) {
      if (l[i].hasAttribute('data-t')) l[i].textContent = SK.t(l[i].textContent);
      if (l[i].hasAttribute('data-t-label')) l[i].setAttribute('aria-label', SK.t(l[i].getAttribute('aria-label')));
    }
  };

  // El idioma que dice la PC en cada respuesta (nucleo/api.js). Si es otro, recarga; con un diálogo abierto, en Letra o
  // con algo a medio escribir, espera a una respuesta posterior. Si no se pudo guardar (sin almacenamiento), no recarga:
  // volvería a pasar lo mismo sin fin.
  function ocupada() {
    var a = document.activeElement;
    return !!((SK.ventana && SK.ventana.abierta()) || (SK.pantallaActual && SK.pantallaActual() === 'letra') ||
      document.querySelector('dialog[open]') || (a && a.tagName === 'INPUT' && a.value));
  }
  SK.idiomaPC = function (v) {
    if (!valido(v) || (v === SK.idioma && leer() === v) || ocupada()) return;
    if (leer() !== v) {
      try { localStorage.setItem(CLAVE, v); if (v !== SK.idioma) localStorage.removeItem('sk.clima'); } catch (e) { return; }   // el clima guardado trae textos
    }
    if (v !== SK.idioma && leer() === v) location.reload();
  };
})();
