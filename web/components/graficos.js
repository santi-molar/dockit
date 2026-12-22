// Anillo (CPU / GPU / RAM) y barra de progreso (Letra), GUIA-ESTILO.md §4: líneas rectas, sin ondulación.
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
  function f2(n) { return n.toFixed(2); }

  // ---------- Anillo: radio 50 en una vista de 128 (116 px en pantalla), trazo 7 ----------
  // La parte usada arranca arriba y gira en sentido horario; la libre deja 16° de hueco a cada lado.
  var C = 64, R = 50, HUECO = 16;

  function punto(grados, r) {
    var a = grados * Math.PI / 180;
    return f2(C + r * Math.sin(a)) + ',' + f2(C - r * Math.cos(a));
  }
  // Revelador (§7, rellenos con solo transform): muestra una porción [inicio, inicio + L] de un dibujo circular fijo
  // con dos mitades recortadas que giran L (hasta 180° cada una). El dibujo es un círculo: girarlo no cambia nada,
  // así que el contenido no necesita contragirar (una capa animada por mitad). El corte deja el final recto: la punta
  // redonda es un punto (SK.anillo) que gira hasta inicio + L con el mismo tiempo que las mitades.
  var LADO = 116, MITAD = 58;
  function caja(clase, padre) { return padre.appendChild(SK.el('div', clase)); }
  function revelador(padre, dibujo, inicio, punta) {
    var w = caja('anr', padre), m = [], k;
    if (inicio) w.style.transform = 'rotate(' + inicio + 'deg)';
    for (k = 0; k < 2; k++) {
      var recorte = caja('anr-recorte anr-' + (k ? 'izq' : 'der'), w), giro = caja('anr-giro', recorte), cont = caja('anr-cont', giro);
      cont.appendChild(dibujo());
      m.push({ giro: giro });
    }
    var antes = 0, hasta = 0;
    // Si el valor cruza 180°, las mitades se encadenan (al crecer, primero la derecha; al achicar, primero la
    // izquierda), cada una con su parte de --motion-normal según el tramo y curva lineal: el arco nunca se parte.
    return function (L, animar) {
      var a = [Math.min(L, 180), Math.max(0, L - 180)], b = [Math.min(antes, 180), Math.max(0, antes - 180)];
      var d = [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])], cruza = d[0] && d[1] && Date.now() >= hasta;   // si interrumpe otro cruce, sin retardo
      var ms = [SK.MS.normal, SK.MS.normal], ret = [0, 0];
      antes = L;
      hasta = d[0] && d[1] ? Date.now() + SK.MS.normal : 0;
      if (cruza) {
        ms[0] = Math.round(SK.MS.normal * d[0] / (d[0] + d[1]));
        ms[1] = SK.MS.normal - ms[0];
        if (L > b[0] + b[1]) ret[1] = ms[0]; else ret[0] = ms[1];
      }
      m.forEach(function (x, n) {
        var t = ' ' + ms[n] + 'ms ' + (cruza ? 'linear ' : '') + ret[n] + 'ms';
        x.giro.style.transition = animar ? 'transform' + (cruza ? t : ' var(--motion-normal) var(--ease-estandar)') : 'none';
        x.giro.style.transform = 'rotate(' + a[n] + 'deg)';
      });
      // Encadenadas y lineales, las mitades avanzan a velocidad pareja: la punta, lineal en todo el tiempo.
      punta.style.transition = animar ? 'transform var(--motion-normal) ' + (cruza ? 'linear' : 'var(--ease-estandar)') : 'none';
      punta.style.transform = 'rotate(' + ((inicio || 0) + L) + 'deg)';
    };
  }
  // Punto redondo del ancho del trazo sobre el anillo, arriba (0°); gira con transform. Es un círculo SVG en la misma
  // vista de 128 que el trazo (no un div): así cae exacto sobre la línea y no se corre medio píxel en la tablet.
  function puntaAnillo(clase, padre, grados) {
    var p = caja('anillo-punta ' + clase, padre), s = svg(LADO, LADO, '0 0 128 128'), c = nodo('circle', '', s);
    c.setAttribute('cx', C); c.setAttribute('cy', C - R); c.setAttribute('r', 3.5);   // trazo 7
    p.appendChild(s);
    if (grados) p.style.transform = 'rotate(' + grados + 'deg)';
    return p;
  }
  function dibujoAnillo(clase, d) {
    return function () { var s = svg(LADO, LADO, '0 0 128 128'); nodo('path', clase, s).setAttribute('d', d); return s; };
  }
  var CIRCULO = 'M' + punto(0, R) + ' A' + R + ' ' + R + ' 0 1 1 ' + punto(180, R) + ' A' + R + ' ' + R + ' 0 1 1 ' + punto(0, R);

  // var a = SK.anillo({ valor: 25 }); a.el al DOM; a.poner(13).
  // Capas: la pista libre completa (fija); una tapa del color de la tarjeta que esconde la pista desde 16° antes del
  // arranque hasta 16° después del final (los huecos); y la parte usada, revelada desde arriba. Llega al valor nuevo en
  // --motion-normal. Las cuatro puntas (las dos de la parte usada y las dos de la pista, junto a los huecos) son
  // puntos redondos: los dos fijos quedan en 0° y 344°; los otros dos giran con el final de cada capa.
  SK.anillo = function (o) {
    o = o || {};
    var el = SK.el('div', 'anillo'), base = svg(LADO, LADO, '0 0 128 128'), num, actual, tapa, usada, pts;   // actual undefined: el primer poner(null) dibuja
    nodo('path', 'libre', base).setAttribute('d', CIRCULO);
    el.appendChild(base);
    pts = {
      pistaIni: puntaAnillo('pista', el, HUECO), pistaFin: puntaAnillo('pista', el, 360 - HUECO),
      usadaIni: puntaAnillo('usada', el, 0), usadaFin: puntaAnillo('usada', el, 0)
    };
    tapa = revelador(el, dibujoAnillo('tapa', CIRCULO), -HUECO, pts.pistaIni);
    usada = revelador(el, dibujoAnillo('usada', CIRCULO), 0, pts.usadaFin);
    // Las puntas van encima de las capas reveladas.
    el.appendChild(pts.pistaIni); el.appendChild(pts.pistaFin); el.appendChild(pts.usadaIni); el.appendChild(pts.usadaFin);
    num = caja('anillo-num', el);
    function poner(v) {
      var g, animar;
      v = v == null || isNaN(v) ? null : Math.round(SK.limitar(+v, 0, 100));
      if (v === actual) return;
      // Cada anillo que se anima son 8 capas por 200 ms. Los cambios chicos (los de casi todas las lecturas) no se llegan
      // a ver moverse: van directo.
      animar = actual !== undefined && Math.abs((v || 0) - (actual || 0)) >= 5;
      actual = v;
      num.innerHTML = v == null ? '–' : v + '<span>%</span>';
      g = (v || 0) * 3.6;
      usada(g >= 0.5 ? g : 0, animar);
      tapa(g >= 0.5 ? Math.min(360, g + 2 * HUECO) : 0, animar);   // 0 %: la pista completa, sin hueco
      // Sin valor, la pista es un círculo cerrado (sin puntas); cerca del 100 % ya no queda pista a la vista.
      el.classList.toggle('sin-uso', g < 0.5);
      el.classList.toggle('sin-pista', g >= 360 - 2 * HUECO);
    }
    poner(o.valor);
    return { el: el, poner: poner };
  };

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
