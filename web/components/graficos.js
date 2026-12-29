// Barra de progreso (Letra), GUIA-ESTILO.md §4: línea recta, sin ondulación.
// El dibujo se arma una vez; al cambiar el valor solo se mueven capas con transform (§7). Nada en bucle.
(function () {
  'use strict';
  var SK = window.SK;
  var NS = 'http://www.w3.org/2000/svg';

  function svg(ancho, alto, vista) {
    var s = document.createElementNS(NS, 'svg');
    s.setAttribute('width', ancho);
    s.setAttribute('height', alto);
    s.setAttribute('viewBox', vista);
    s.setAttribute('aria-hidden', 'true');
    return s;
  }
  function nodo(tag, clase, padre) {
    var n = document.createElementNS(NS, tag);
    if (clase) n.setAttribute('class', clase);
    padre.appendChild(n);
    return n;
  }
  function caja(clase, padre) { return padre.appendChild(SK.el('div', clase)); }

  // ---------- Barra de progreso: línea recta de 5 px, marca de 5 × 20 y pista ----------
  // var b = SK.onda({ ancho: 1040, etiqueta: 'Progreso 1:22 de 4:18' }); b.el al DOM; b.poner(0.32, etiqueta, sinAnimar).
  // La línea se dibuja una vez, entera, y queda quieta. Encima, una tapa del color del fondo (--onda-fondo) se corre con
  // translateX hasta el valor (§7: solo transform). Solo los saltos (adelantar, otra canción) se animan, en --motion-normal:
  // el avance de cada segundo son 1 o 2 px y animarlo serían cuadros de más todo el tiempo que suena. La tapa lleva la punta
  // redonda de lo reproducido (4 px antes de la marca) y la pista que sigue (4 px después, también redonda).
  SK.SALTO = 0.03;   // parte de la barra desde la que un cambio se anima (también el mini reproductor)
  SK.onda = function (o) {
    o = o || {};
    var W = o.ancho || 1040, H = 24, MEDIO = 12;
    var el = SK.el('div', 'onda'), recorte = caja('onda-recorte', el), s = svg(W, H, '0 0 ' + W + ' ' + H);
    var tapa, marca, fin, actual;   // undefined: el primer poner dibuja sin animar
    el.style.width = W + 'px';
    recorte.style.width = (W - 3) + 'px';
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', o.etiqueta || SK.t('Progreso'));
    nodo('path', 'reproducida', s).setAttribute('d', 'M2.5,' + MEDIO + ' L' + (W - 2.5) + ',' + MEDIO);
    recorte.appendChild(s);
    tapa = caja('onda-tapa', recorte);
    tapa.style.width = (W + 24) + 'px';
    caja('onda-punta', tapa);
    marca = caja('onda-marca', el);   // fuera del recorte: al final se ve entera
    caja('onda-resto', tapa).style.width = W + 'px';
    fin = caja('onda-fin', el);   // punta redonda del final de la pista (el recorte deja recto el resto)
    fin.style.left = (W - 5.5) + 'px';
    function poner(f, etiqueta, sinAnimar) {
      var c = Math.round(SK.limitar((+f || 0) * W, 2.5, W - 2.5));
      if (etiqueta) el.setAttribute('aria-label', etiqueta);
      if (c === actual) return;
      tapa.style.transition = actual === undefined || sinAnimar || Math.abs(c - actual) < W * SK.SALTO ? 'none' : 'transform var(--motion-normal) var(--ease-estandar)';
      actual = c;
      marca.style.transition = tapa.style.transition;
      tapa.style.transform = 'translateX(' + (c - 9) + 'px)';
      marca.style.transform = 'translateX(' + (c - 2.5) + 'px)';
      fin.style.display = c + 9 < W - 3 ? '' : 'none';   // la pista empieza en c + 6,5
    }
    poner(o.valor);
    return { el: el, poner: poner };
  };
})();
