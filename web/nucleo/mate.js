// El mate: qué hace y cómo se dibuja. Lo usan el widget de Inicio (screens/inicio/mate.js) y la página de la PC.
// Arriba, funciones puras, sin DOM, que prueba test/test-mate.js. Un guion es una lista de pasos [pose, tiempo, extra]: el tiempo, en
// pulsos de 80 ms; extra, 'gracias' (el globito), 'p1' o 'p2' (papelitos).
//   e: { modo: 'vida' | 'musica' | 'noche' | con el pomodoro, 'lee' (enfoque), 'pausa' (del enfoque) o 'descanso', nec: 'bien' | 'sed' | 'lav', ult: cuándo tomó el último, tot: cuántos con esta yerba, sat: cuántos
//        seguidos, tibio y ojo: hasta cuándo (ms), que: lo que no se interrumpe ('atiende' o 'mira'), entra: recién cambió de modo,
//        lado: para dónde está el último aviso, 'izq', 'cen' o 'der'; las poses que miran lo llevan al final }
(function () {
  'use strict';
  var PULSO = 80, SED = 3600000, LLENO = 600000, OJO = 6000, TIBIO = 17600, POR_YERBA = 6, SEGUIDOS = 3;
  var PATIOS = ['galeria', 'aljibe', 'fogon'], CUEROS = ['bordo', 'suela', 'negro', 'verde'], FABRICA = { patio: 'galeria', cuero: 'bordo', cumple: null, fechas: true, avisos: true };
  var DORMIDO = ['acostado', 'cabeza', 'globo'], BAILES = [['cabecea', [4, 4, 4, 4]], ['bombilla', [4, 3, 4, 3]]];
  var CHUSMA = [[['per1', 5], ['per2', 16], ['per1', 4], ['chu5', 14]], [['chu1', 10], ['chu5', 7], ['dis1', 4], ['dis2', 8], ['dis1', 4], ['dis2', 8]]];
  var DESCANSO = [['calma', 14], ['biz1', 12], ['biz2', 7], ['biz3', 12], ['humo1', 7], ['humo2', 7], ['humo1', 7], ['humo2', 7], ['calma', 20], ['parpa', 2]];
  // Cuánto baja el gorro en cada pose, en cuadraditos. Las que no están van sin gorro.
  var GORRO = { calma: 0, parpa: 0, izq: 0, der: 0, sed1: 0, sed2: 0, lav1: 0, lav2: 0, cosq1: 0, cosq2: 1, bosteza: 0, biz1: 0, biz2: 0, biz3: 0, humo1: 0, humo2: 0, rico: 0, cabecea1: 0, cabecea2: 1, cabecea3: 0, cabecea4: 1, bombilla1: 0, bombilla2: 0, bombilla3: 0, bombilla4: 0, leeI: 0, leeD: 0, pag: 0, cierra: 0, mira: 0, mirap: 0, av: 0, chu1: 0, chu2: -1, chu3: -1, chu4: 0, chu5: 0, per1: 1, per2: 1, dis1: 0, dis2: 0, mch1: 0, mch2: 1, sopla1: 0, sopla2: 0 };
  // Desde y hasta, en mes × 100 + día. Año Nuevo da la vuelta.
  var FECHAS = [['mayo', 525], ['bandera', 620], ['julio', 709], ['amigo', 720], ['primavera', 921], ['tradicion', 1110], ['mate', 1130], ['navidad', 1208, 1226], ['anio', 1231], ['anio', 101], ['reyes', 105, 106]];

  function repetir(n, l) { var r = [], i; for (i = 0; i < n; i++) r = r.concat(l); return r; }

  // ---------- Qué hace ----------
  function nuevo(g) {
    g = g || {};
    return { modo: 'vida', nec: ['sed', 'lav'].indexOf(g.nec) >= 0 ? g.nec : 'bien', ult: g.ult || 0, tot: g.tot || 0, sat: 0, tibio: 0, ojo: 0, que: '', entra: false, vueltas: 0, baile: 0, mira: 0, pose: 0, lado: 'der' };
  }
  // De noche duerme, salvo que suene música o ande el pomodoro. pom: 'foco', 'pausa' (del enfoque), 'corto' o '' (screens/inicio/pomodoro.js).
  function modoDe(hora, suena, pom) {
    var noche = !suena && (hora >= 22 || hora < 7);
    return pom === 'foco' ? 'lee' : pom === 'pausa' && !noche ? 'pausa' : suena ? 'musica' : pom === 'corto' ? 'descanso' : noche ? 'noche' : 'vida';
  }
  function cambiar(e, modo) { if (e.modo === modo) return false; e.modo = modo; e.que = ''; e.entra = true; return true; }
  // Lo que sigue, cuando terminó lo anterior. azar: de 0 a 1. quieto: sin movimiento (preferencia del dispositivo).
  function sigue(e, ahora, azar, quieto) {
    var r, b, p;
    e.que = '';
    if (e.modo === 'noche') {
      p = DORMIDO[e.pose % 3];
      if (e.ojo > ahora) { e.que = 'mira'; return [[p + 'O' + e.lado, Math.min(32, Math.ceil((e.ojo - ahora) / PULSO))]].concat(quieto ? [] : [[p + '1', 2]]); }
      r = e.entra ? [['bosteza', 9], ['parpa', 6]] : [];
      e.entra = false;
      if (quieto) return r.concat([[p + '1', 600]]);
      e.pose++;
      return r.concat(repetir(4, [[p + '1', 38], [p + '2', 38]]), [['parpa', 5]]);
    }
    e.entra = false;
    if (e.modo === 'musica') {
      b = BAILES[e.baile++ % 2];
      if (quieto) return [[b[0] + '1', 600]];
      return repetir(4, b[1].map(function (t, i) { return [b[0] + (i + 1), t]; })).concat([[b[0] + '1', 100]]);   // descansa 8 s
    }
    // Leyendo se mueve poco: un cambio cada 4 s y la hoja, una vez por minuto. No pide nada: lo guarda para el descanso.
    if (e.modo === 'lee') return quieto ? [['leeI', 600]] : repetir(7, [['leeI', 50], ['leeD', 50]]).concat([['pag', 5]]);
    if (e.modo === 'pausa') return quieto ? [['mira', 600]] : [['mira', 45], ['mirap', 2]];
    if (e.nec === 'bien' && ahora - e.ult > SED) e.nec = 'sed';
    if (e.nec !== 'bien') return [[e.nec + '1', 50]].concat(quieto ? [] : [[e.nec + '2', e.nec === 'sed' ? 6 : 10]]);
    if (quieto) return [['calma', 600]];
    if (e.modo === 'descanso') return DESCANSO.slice();
    r = e.tibio > ahora ? repetir(3, [['humo1', 7], ['humo2', 7]]) : [['calma', 40 + Math.floor(azar * 35)]];
    e.vueltas++;
    if (e.vueltas % 9 === 0) return r.concat(repetir(3, [['pio1', 9], ['pio2', 5]]), [['pio1', 6]]);
    if (e.vueltas % 7 === 0) return r.concat([['biz1', 12], ['biz2', 7], ['biz3', 12]]);
    return r.concat(azar * 97 % 1 < 0.5 ? [['parpa', 2]] : [[azar * 97 % 1 < 0.75 ? 'izq' : 'der', 14]]);
  }
  // Lo tocan: null, si está ocupado con el toque anterior. vela: es el cumpleaños y todavía no la sopló.
  function tocar(e, ahora, vela) {
    var r = [];
    if (e.que === 'atiende') return null;
    if (e.modo === 'noche') { e.ojo = 0; e.pose++; return [['bosteza', 8], ['calma', 14], ['parpa', 6]]; }
    e.que = 'atiende';
    if (vela) return [['parpa', 10], ['sopla1', 5], ['sopla2', 7]].concat(repetir(3, [['cosq1', 5, 'p1'], ['cosq2', 5, 'p2']]));
    if (ahora - e.ult > LLENO) e.sat = 0;
    if (e.nec === 'lav') { r = [['cambia1', 4], ['cambia2', 10], ['vacio', 7]]; e.tot = e.sat = 0; }
    else if (e.nec === 'bien' && e.sat >= SEGUIDOS) return repetir(3, [['cosq1', 5, 'gracias'], ['cosq2', 5, 'gracias']]);
    r = r.concat(repetir(3, [['ceba1', 4], ['ceba2', 4]]), [['rico', 9]]);
    e.sat++; e.tot++; e.ult = ahora; e.tibio = ahora + TIBIO;
    e.nec = e.tot >= POR_YERBA ? 'lav' : 'bien';
    return r;
  }
  // Terminó una fase del pomodoro, 'foco' o 'corto'; ultima: eran todas las rondas. Lo que hace antes de seguir.
  function fase(e, que, ultima, quieto) {
    if (quieto || e.que === 'atiende') return null;
    e.que = 'mira';
    return que === 'foco' ? [['cierra', 6]].concat(repetir(3, [['cosq1', 5], ['cosq2', 5]]), [['bosteza', 9]]) :
      ultima ? repetir(2, [['cosq1', 5], ['cosq2', 5]]) : [['parpa', 6], ['calma', 6], ['mira', 8], ['cierra', 3]];
  }
  // Para dónde queda el medio de la pantalla (medio), donde salen los avisos, desde el del mate (x). A menos de tres cuartos de casillero,
  // derecho para abajo.
  function lado(x, medio, casillero) { return Math.abs(medio - x) < casillero * .75 ? 'cen' : medio > x ? 'der' : 'izq'; }
  // Llegó un aviso: se da vuelta a mirar, o abre un ojo; con el libro, levanta la vista. null: sigue con lo que estaba. Si llegan varios
  // juntos, mira una vez. l: de lado().
  function avisar(e, ahora, quieto, l) {
    e.lado = l || 'der';
    if (e.modo === 'noche') e.ojo = ahora + OJO;
    if (e.que) return null;
    if (e.modo === 'noche') return sigue(e, ahora, 0, quieto);
    if (e.modo === 'lee' || e.modo === 'pausa') { if (quieto) return null; e.que = 'mira'; return [['av' + e.lado, 22], ['cierra', 2]]; }
    e.que = 'mira';
    return (quieto ? [['chu1', 24]] : CHUSMA[e.mira++ % 2]).map(function (p) { return [p[0] === 'chu5' ? p[0] : p[0] + e.lado, p[1]]; });
  }
  // La fecha que se festeja ese día, o ''. c: { cumple: [mes, día] | null, fechas }.
  function fecha(d, c) {
    var m = d.getMonth() + 1, dia = d.getDate(), n = m * 100 + dia, b = c.cumple, r = '';
    if (b && b[0] === m && (b[1] === dia || (m === 2 && b[1] === 29 && dia === 28 && new Date(d.getFullYear(), 1, 29).getMonth() !== 1))) return 'cumple';
    if (c.fechas !== false) FECHAS.forEach(function (x) { if (n >= x[1] && n <= (x[2] || x[1])) r = x[0]; });
    return r;
  }
  // Cómo está el patio: de día, de tarde (las últimas dos horas de luz) o de noche. clima: lo último que se leyó, por las horas de luz.
  function momento(hora, clima) {
    var luz = {}, h = hora;
    ((clima && clima.horas) || []).forEach(function (x) { luz[x.h] = !!x.d; });
    function hay(x) { x %= 24; return x in luz ? luz[x] : x >= 7 && x < 20; }
    return !hay(h) ? 'noche' : h > 12 && (!hay(h + 1) || !hay(h + 2)) ? 'tarde' : 'dia';
  }
  function valido(c) {
    var b = c && c.cumple, LARGO = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return !!c && typeof c === 'object' && PATIOS.indexOf(c.patio) >= 0 && CUEROS.indexOf(c.cuero) >= 0 && typeof c.fechas === 'boolean' && typeof c.avisos === 'boolean' &&
      (b === null || (Array.isArray(b) && b.length === 2 && b[0] % 1 === 0 && b[1] % 1 === 0 && b[0] >= 1 && b[0] <= 12 && b[1] >= 1 && b[1] <= LARGO[b[0] - 1]));
  }

  // ---------- Dibujo ----------
  // Sobre una grilla de colores. D: los dibujos (assets/mate.js).
  function volcar(D, g, texto, dy) {
    var S = D.SIGNOS, p = 0, i, n, k;
    for (i = texto.charAt(0) === '~' ? 1 : 0; i < texto.length; i += 2) {
      k = S.indexOf(texto.charAt(i)); n = S.indexOf(texto.charAt(i + 1)) + 1;
      for (; n > 0; n--, p++) if (k) g[p + (dy || 0) * D.W] = k === 1 ? 0 : k - 1;   // 0: nada; los demás, el lugar en «colores» más uno
    }
  }
  // Los colores de verdad, en el orden de «colores».
  function colores(D, hora, cuero, tema) {
    var de = { tema: tema }, w = D.horas[hora].split(' '), m = D.cueros[cuero].split(' ');
    D.patio.split(' ').forEach(function (k, i) { de[k] = w[i]; });
    D.cuero.split(' ').forEach(function (k, i) { de[k] = m[i]; });
    return D.colores.split(' ').map(function (k) { return parseInt((de[k] || k).slice(1), 16); });
  }
  // Encima, solo lo que tiene color: borrar algo del mate deja ver el patio.
  function poner(g, capa) { capa.forEach(function (k, i) { if (k) g[i] = k; }); }
  // Dónde está lo dibujado en unas grillas: { x, y, w, h }, en cuadraditos.
  function marco(D, l) {
    var a = D.W, b = D.H, c = 0, d = 0;
    l.forEach(function (g) { g.forEach(function (k, i) { var x = i % D.W, y = (i - x) / D.W; if (k) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x + 1); d = Math.max(d, y + 1); } }); });
    return { x: a, y: b, w: c - a, h: d - b };
  }
  // Más oscuros, para la suspensión: a la noche no alumbra.
  function apagados(l) { return l.map(function (c) { return [16, 8, 0].reduce(function (r, n) { return r | Math.round((c >> n & 255) * .78) << n; }, 0); }); }
  function vacia(D) { var g = [], i; for (i = 0; i < D.W * D.H; i++) g.push(0); return g; }
  // La grilla del cuadro. o: { movil, patio, fecha, vela, pose, papel }; patio null, sin fondo.
  function grilla(D, o) {
    var g = vacia(D), k = o.movil ? 'celular' : 'tablet', m, i;
    if (o.patio) volcar(D, g, D.patios[k][o.patio]);
    if (o.fecha) volcar(D, g, D.fechas[k][o.fecha]);
    if (o.vela) volcar(D, g, D.fechas[k].vela);
    if (!o.pose) return g;
    i = D.poses[o.pose];
    m = vacia(D);
    if (i.charAt(0) === '~') volcar(D, m, D.poses.calma);
    volcar(D, m, i);
    if (o.movil && D.celular[o.pose]) volcar(D, m, D.celular[o.pose]);
    poner(g, m);
    i = o.pose.replace(/^(.+)(izq|cen|der)$/, '$1');   // los tres lados bajan lo mismo
    if (o.fecha && D.gorros[o.fecha] && i in GORRO) volcar(D, g, D.gorros[o.fecha], GORRO[i]);
    if (o.papel) volcar(D, g, D.fechas[k][o.papel]);
    return g;
  }
  // Dónde va el dibujo en un casillero de w × h: { x, y, u: píxeles por cuadradito, movil: con qué dibujos }. El mate, centrado; el patio sobra
  // para todos los costados. grande: el de 2 × 2, con el mismo encuadre al doble y siempre con los dibujos de la tablet.
  // En el 1 × 1 del celular el termo no entra arriba del mate: mientras se ceba (pose), la vista sube 6 cuadraditos y va 2,5 a la izquierda.
  function lugar(D, movil, w, h, grande, pose) {
    var chico = movil && !grande, sube = chico && /^ceba/.test(pose), u = chico ? 3 : movil ? 5 : grande ? 8 : 4;
    var y = chico ? -51 + Math.round((h - 87) * .7) + (sube ? 18 : 0) : movil ? -45 + Math.round((h - 181) / 2) : grande ? -64 + Math.round((h - 342) / 2) : -33 + Math.round((h - 167) / 2);
    return { x: Math.round(w / 2 - (sube ? 32 : 34.5) * u), y: Math.min(0, Math.max(h - D.H * u, y)), u: u, movil: chico };
  }
  var M = { PULSO: PULSO, FABRICA: FABRICA, PATIOS: PATIOS, CUEROS: CUEROS, GORRO: GORRO, DORMIDO: DORMIDO, marco: marco, apagados: apagados, nuevo: nuevo, modoDe: modoDe, cambiar: cambiar, sigue: sigue, tocar: tocar, fase: fase, lado: lado, avisar: avisar, fecha: fecha, momento: momento, valido: valido, grilla: grilla, colores: colores, lugar: lugar };
  if (typeof module !== 'undefined' && module.exports) { module.exports = M; return; }
  window.SK.mate = M;

  // En un lienzo de 70 × 56, que el navegador agranda sin suavizar (.mate-lienzo).
  M.pintar = function (lienzo, D, g, c) {
    var x = lienzo.getContext('2d'), im = x.createImageData(D.W, D.H), i, k;
    for (i = 0; i < g.length; i++) if (g[i]) { k = c[g[i] - 1]; im.data[i * 4] = k >> 16; im.data[i * 4 + 1] = k >> 8 & 255; im.data[i * 4 + 2] = k & 255; im.data[i * 4 + 3] = 255; }
    x.putImageData(im, 0, 0);
  };
  M.lienzo = function (D) { var c = window.SK.el('canvas', 'mate-lienzo'); c.width = D.W; c.height = D.H; return c; };
})();
