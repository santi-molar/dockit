// Reloj: widget de Inicio (docs/PLAN-0.6.0.md). 1 × 4, 2 × 2, 1 × 2 o, en la tablet, 2 × 1; sin tarjeta; lo dibuja nucleo/reloj.js con
// el estilo elegido en la PC. Cambia una vez por minuto ('minuto', components/barra-lateral.js). Tocarlo suspende y
// mantenerlo presionado abre las apps del dispositivo, si Dockit es su pantalla de inicio.
(function () {
  'use strict';
  var SK = window.SK, el = null, z = '', ancho = 0, hecho = '';

  function pintar() {
    var R = SK.relojes, x, svg;
    if (!el || !z || SK.estado.pleno) return;
    x = R.datos(new Date(), SK.pref.relojClima() ? R.clima() : null);
    svg = (SK.movil ? R.celular : R.widget)(SK.pref.reloj(), z, x, ancho);
    // Las galletas llevan un número distinto en cada dibujo (clip-path): se compara sin él.
    if (hecho === svg.replace(/rg\d+/g, '')) return;
    hecho = svg.replace(/rg\d+/g, '');
    el.innerHTML = svg;
    R.ajustar(el);
    el.setAttribute('aria-label', SK.ayudaReloj(x, x.fecha));
  }
  SK.wgReloj = {
    crear: function (raiz) {
      el = raiz.appendChild(SK.el('button', 'btn rj'));
      SK.toquesReloj(el);
      SK.on('minuto', pintar);
      SK.on('pleno', pintar);
      SK.on('clima', pintar);
      SK.on('preferencias', function (k) { if (k === 'reloj') pintar(); });
      // Oculto o sin la letra no se puede medir lo que entra.
      SK.on('pantalla', function (n) { if (n === 'inicio' && el.firstChild) SK.relojes.ajustar(el); });
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (el.firstChild) SK.relojes.ajustar(el); });
    },
    // c: su caja (nucleo/cuadricula.js). El 1 × 4 y el 1 × 2 se dibujan con 165 de alto (87 en el celular) y el ancho que le toque.
    poner: function (c) { z = c.z; ancho = Math.round((SK.movil ? 87 : 165) * c.w / c.h); pintar(); }
  };
})();
