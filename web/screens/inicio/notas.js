// Notas: widget de Inicio (uno de los de Inicio). Ancho, el tablero con todas, como en la PC; medio (y siempre en el celular), una por vez: la
// punta doblada pasa a la que sigue. Se escriben en la PC (/pc, Notas); acá solo se tildan las tareas.
// No pregunta: cada respuesta de la PC trae la marca de lo que hay (X-Notas, nucleo/api.js) y, si es otra, se piden.
(function () {
  'use strict';
  var SK = window.SK, N = SK.notas, el = {}, D = null, marca = '', pidiendo = 0, reintento = 0, tildes = [], pintado = '', actual = '', vista = '', simple = true, hojas = {}, quietas = {};   // quietas: las tareas recién tildadas acá, que no se corren de lugar: 1, estaba pendiente; 2, hecha.
  // hojas: las del tablero ya dibujadas, { id: { de, h } }. vista: la que se ve en la versión media.
  // simple: al abrir, solo lo que entra; las que se deslizan se arman después, con la letra cargada y el navegador libre.
  var PUNTA = 64, FILA = SK.movil ? 44 : 40;   // versión media: la punta doblada y el alto mínimo de una tarea

  function guardada() { try { var d = JSON.parse(localStorage.getItem('sk.notas')); return d && d.notas ? d : null; } catch (e) { return null; } }
  function activo() { return SK.lugares.fijo('notas') && SK.widgets.visible() && !el.raiz.classList.contains('tapado'); }

  function tomar(d) {
    var antes = D;
    D = d; marca = d.v;
    // Una recién escrita queda a la vista en la versión media.
    if (antes) d.notas.forEach(function (n) { if (!antes.notas.some(function (a) { return a.id === n.id; })) actual = n.id; });
    try { localStorage.setItem('sk.notas', JSON.stringify(d)); } catch (e) { /* dura hasta recargar */ }
    pintar();
  }
  function leer() {
    if (pidiendo || tildes.length || !activo() || Date.now() < reintento || (D && marca === D.v)) return;
    pidiendo = 1;
    SK.lx('GET', '/api/notas', null, function (s, d) { pidiendo = 0; if (s !== 200) reintento = Date.now() + 3000; else if (d && d.notas && !tildes.length) tomar(d); });
  }
  SK.notasPC = function (v) { if (!v || (D && v === D.v)) return; marca = v; if (el.raiz) SK.despues(leer); };   // si leer falla, se repite con la respuesta que sigue

  function conId(l, id) { return l.filter(function (x) { return x.id === id; })[0]; }
  // Se tilda enseguida; si la PC no lo guardó, queda como diga la PC.
  function tildar(nota, tarea) {
    var n = conId(D.notas, nota), m = n && conId(n.items || [], tarea), ok = m && !m.ok;
    if (!m) return;
    if (!quietas[m.id]) quietas[m.id] = ok ? 1 : 2;
    m.ok = ok;
    pintar();
    tildes.push({ nota: n.id, tarea: m.id, ok: ok });
    if (tildes.length === 1) enviar();
  }
  // De a una, para que lleguen en orden.
  function enviar() {
    var t = tildes[0];
    SK.lx('POST', '/api/notas/tilde', t, function (s, d) {
      var n, m;
      tildes.shift();
      if (s !== 200) {
        n = conId(D.notas, t.nota); m = n && conId(n.items || [], t.tarea);
        if (m) { m.ok = !t.ok; pintar(); }
        SK.toast(d && d.reason ? d.reason : s === 0 ? SK.msg(0) : SK.t('No se pudo guardar el cambio'));
      }
      if (tildes.length) enviar(); else if (d && d.notas) tomar(d);
    });
  }

  // ---------- Dibujo: solo si cambió algo ----------
  function pintar() {
    var medio, w, h, l, firma, era, y;
    if (!activo()) return;
    medio = el.raiz.classList.contains('medio'); l = D ? D.notas : [];
    w = el.raiz.offsetWidth; h = el.raiz.offsetHeight;
    firma = JSON.stringify([medio, w, h, l, medio && actual, !D]);
    if (firma === pintado || !w) return;
    pintado = firma;
    if (l.length && !medio && el.raiz.querySelector('.nts-tablero')) return tablero(l, w, h);
    y = N.recorrido(el.raiz); era = vista;
    el.raiz.textContent = '';
    hojas = {}; vista = '';
    el.raiz.classList.toggle('tarjeta', !l.length);
    if (!l.length) el.raiz.appendChild(SK.texto('p', 'nts-nada', D ? SK.t('Las notas que escribas en la PC aparecen acá.') : SK.t('Consultando…')));
    else if (medio) { una(l, w, h); N.recorrer([[el.raiz, actual === era ? y : 0]]); vista = actual; }
    else tablero(l, w, h);
  }
  function caja(n) { var c = N.caja(n); c.quietas = quietas; c.simple = simple; return c; }
  // Solo se vuelve a dibujar la nota que cambió: con el tablero lleno, hacerlas todas se nota al tildar.
  function tablero(l, w, h) {
    var t = el.raiz.querySelector('.nts-tablero') || el.raiz.appendChild(SK.el('div', 'nts-tablero')), antes = hojas, nuevas = [];
    hojas = {};
    l.forEach(function (n) {
      var de = JSON.stringify([n, w, h]), v = antes[n.id], y, x = v && v.de === de ? v : { de: de, h: N.hoja(n, { w: w, h: h }) };
      hojas[n.id] = x;
      if (x === v) return;
      x.h.appendChild(N.cuerpo(n, caja(n), function (m) { tildar(n.id, m.id); }));
      y = v ? N.recorrido(v.h) : 0;
      if (v) t.replaceChild(x.h, v.h); else t.appendChild(x.h);
      nuevas.push([x.h, y]);
    });
    Object.keys(antes).forEach(function (id) { if (!hojas[id]) t.removeChild(antes[id].h); });
    N.recorrer(nuevas);
  }
  function una(l, w, h) {
    var i = 0, k, n, c, sig, chico = el.raiz.classList.contains('chico'), m = chico ? 14 : 22, p = chico ? 48 : PUNTA, r = SK.movil ? 24 : 28, x = w - p, y = h - p, e, b;
    for (k = 0; k < l.length; k++) if (l[k].id === actual) i = k;
    n = l[i]; actual = n.id; c = N.COLORES[n.c];
    sig = l.length > 1 ? l[(i + 1) % l.length] : null;
    e = el.raiz.appendChild(SK.el('div', 'nts-una', '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true">' + (sig ?
      '<path d="M' + (x - 4) + ' ' + (y - 4) + 'H' + w + 'V' + (h - r) + 'a' + r + ' ' + r + ' 0 0 1 -' + r + ' ' + r + 'H' + (x - 4) + 'z" fill="' + N.COLORES[sig.c][0] + '"/>' +
      '<path d="M' + r + ' 0H' + (w - r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + r + 'V' + y + 'L' + x + ' ' + h + 'H' + r + 'a' + r + ' ' + r + ' 0 0 1 -' + r + ' -' + r + 'V' + r + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' -' + r + 'z" fill="' + c[0] + '"/>' +
      '<path d="M' + w + ' ' + y + 'H' + (x + 14) + 'a14 14 0 0 0 -14 14V' + h + 'z" fill="' + c[1] + '"/>' : '<rect width="' + w + '" height="' + h + '" rx="' + r + '" fill="' + c[0] + '"/>') + '</svg>'));
    e.style.color = c[2];
    e.appendChild(N.cuerpo(n, { w: w - 2 * m, h: h - m - (sig ? p + 4 : m), max: chico ? 17 : 28, fila: FILA, libre: sig ? p + 4 : m, quietas: quietas, simple: simple }, function (m) { tildar(n.id, m.id); }));
    if (!sig) return;
    if (n.k !== 'imagen' || !n.t) e.appendChild(SK.texto('div', 'nts-cuenta', i + 1 + ' / ' + l.length));
    b = e.appendChild(SK.el('button', 'btn nts-pasar'));
    b.setAttribute('aria-label', SK.t('Ver la nota que sigue'));
    b.addEventListener('click', function () { actual = sig.id; pintar(); });
  }

  // Lo llama inicio.js al ubicar los widgets.
  function latir() { if (activo()) { pintar(); leer(); } }
  SK.wgNotas = { latir: latir, crear: function (raiz) {
    el.raiz = raiz;
    raiz.setAttribute('role', 'group');
    raiz.setAttribute('aria-label', SK.t('Notas'));
    D = guardada();
    SK.on('pantalla', function () { quietas = {}; });
    ['pantalla', 'suspension', 'formato'].forEach(function (n) { SK.on(n, latir); });
    document.addEventListener('visibilitychange', latir);
    N.conLetra(function () {
      function completar() { simple = false; pintado = ''; hojas = {}; el.raiz.textContent = ''; pintar(); }
      if (window.requestIdleCallback) requestIdleCallback(completar, { timeout: 1500 }); else setTimeout(completar, 300);
    });
  } };
})();
