// El widget de fotos en /pc › Personalización › Inicio: cargarlas, ordenarlas, qué parte se ve de cada una, la forma y cada cuánto cambian.
// Es una sola lista para todos los dispositivos (config.interfaz.fotos, ver server/config.js). Lo dibuja dentro del panel de pc-organizar.js.
(function () {
  'use strict';
  var SK = window.SK, MAX = 20 /* también en «{0} de 20» */, LADO = 1280, COLS = 4;
  // F: lo guardado, como llegó en el último dibujo. ed: la foto con el encuadre abierto. sube: { n, de }, mientras se agregan. solto: se
  // acaba de soltar una arrastrada, y el clic que llega no cuenta.
  var F = null, ed = null, sube = null, solto = false, panel = null;

  function con(x) { var n = { l: F.l, forma: F.forma, cada: F.cada }; Object.keys(x).forEach(function (k) { n[k] = x[k]; }); return { fotos: n }; }
  function hacer(x, b, t) { SK.organizador.hacer(con(x), b, t); }
  function url(i) { return '/api/fotos/imagen?h=' + i; }
  function alDia() { F = SK.organizador.fotos(); }   // antes de cambiar la lista: pudo cambiar sin que el panel se redibuje
  function lugar(i) { var n; for (n = 0; n < F.l.length; n++) if (F.l[n].i === i) return n; return -1; }
  function imagen(f) { var m = SK.el('img'); m.alt = ''; m.draggable = false; m.src = url(f.i); m.style.objectPosition = f.x + '% ' + f.y + '%'; return m; }
  function boton(p, clase, k, fn) { var b = p.appendChild(SK.el('button', clase)); b.type = 'button'; b.setAttribute('data-clave', k); b.addEventListener('click', fn); return b; }

  // ---------- Agregar ----------
  // De a una y en orden; al final van todas juntas, para que «Deshacer» saque lo que se sumó de una vez.
  function agregar(archivos) {
    var l = [].slice.call(archivos), nuevas = [], n = 0, llena = false;
    if (sube || !l.length) return;
    function esta(i) { return lugar(i) >= 0 || nuevas.some(function (f) { return f.i === i; }); }
    (function otra() {
      var f = l[n++];
      alDia();
      if (f && F.l.length + nuevas.length < MAX) {
        sube = { n: n, de: l.length };
        SK.organizador.pintar();
        return SK.pc.subirImagen(f, LADO, '/api/fotos/imagen', function (i) { if (i && !esta(i)) nuevas.push({ i: i, x: 50, y: 50 }); otra(); });
      }
      llena = !!f; sube = null;
      if (llena) SK.pc.avisar(SK.t('Entran hasta {0} fotos', MAX));
      if (!nuevas.length) return SK.organizador.pintar();
      hacer({ l: F.l.concat(nuevas) }, SK.t('Listo.'), nuevas.length > 1 ? SK.t('Se agregaron {0} fotos.', nuevas.length) : SK.t('Se agregó la foto.'));
    })();
  }
  function elegir() {
    var i = SK.el('input');
    i.type = 'file'; i.accept = 'image/*'; i.multiple = true;
    i.addEventListener('change', function () { agregar(i.files); });
    i.click();
  }
  // Los archivos que se sueltan en el panel. En toda la sección: afuera, el navegador abriría el archivo en lugar de la página.
  function conArchivos(e) { return !!e.dataTransfer && [].indexOf.call(e.dataTransfer.types, 'Files') >= 0 && !!document.querySelector('#personalizacion .ps-solapas').clientWidth; }
  function enPanel(e) { return !!panel && !!panel.querySelector('.ab-fotos') && panel.parentNode.contains(e.target); }
  function marcar(si) { if (panel) panel.classList.toggle('ab-suelta', si); }
  window.addEventListener('dragover', function (e) { if (!conArchivos(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = enPanel(e) ? 'copy' : 'none'; marcar(enPanel(e)); });
  window.addEventListener('dragleave', function (e) { if (!e.relatedTarget) marcar(false); });
  window.addEventListener('drop', function (e) { if (!conArchivos(e)) return; e.preventDefault(); marcar(false); if (enPanel(e)) agregar(e.dataTransfer.files); });

  function borrar(i) {
    var n, g;
    alDia(); n = lugar(i); ed = null;
    hacer({ l: F.l.filter(function (f) { return f.i !== i; }) }, SK.t('Se borró la foto.'), '');
    g = panel.querySelectorAll('.ab-foto');
    g = g[Math.min(n, g.length - 1)] || panel.querySelector('[data-clave="foto-mas"]');   // para seguir con el teclado
    if (g) g.focus({ preventScroll: true });
  }
  function mover(i, a) {
    var l, de;
    alDia(); l = F.l.slice(); de = lugar(i);
    if (de < 0) return false;
    a = SK.limitar(a, 0, l.length - 1);
    if (a === de) return false;
    l.splice(a, 0, l.splice(de, 1)[0]);
    hacer({ l: l });
    return true;
  }

  // ---------- La grilla ----------
  // Arrastrar una la cambia de lugar; las demás le hacen lugar mientras tanto.
  function ordenar(e, b, g, n) {
    var a = n, c = null;
    if (e.button) return;
    SK.organizador.seguir(e, function () {
      c = g.getBoundingClientRect();
      b.classList.add('ab-va');
    }, function (ev) {
      var w = c.width / COLS, x = SK.limitar(Math.floor((ev.clientX - c.left) / w), 0, COLS - 1), y = Math.max(0, Math.floor((ev.clientY - c.top) / 84)), k = SK.limitar(y * COLS + x, 0, F.l.length - 1), otras;
      if (k === a) return;
      a = k;
      otras = [].filter.call(g.querySelectorAll('.ab-foto'), function (o) { return o !== b; });
      g.insertBefore(b, otras[k] || g.querySelector('.ab-mas'));
    }, function (guardar) {
      solto = true; setTimeout(function () { solto = false; }, 0);
      if (!guardar || !mover(F.l[n].i, a)) SK.organizador.pintar();
    });
  }
  function grilla(p) {
    var g = p.appendChild(SK.el('div', 'ab-fotos')), mas;
    g.setAttribute('role', 'group'); g.setAttribute('aria-label', SK.t('Fotos'));
    F.l.forEach(function (f, n) {
      var b = boton(g, 'ab-foto', 'foto-' + f.i, function () { if (solto) return; ed = f.i; SK.organizador.pintar(); });
      b.setAttribute('aria-label', SK.t('Foto {0} de {1}', n + 1, F.l.length));
      b.title = SK.t('Tocá para elegir qué parte se ve, o arrastrá para ordenar');
      b.appendChild(imagen(f));
      b.addEventListener('pointerdown', function (e) { ordenar(e, b, g, n); });
      b.addEventListener('keydown', function (e) {
        var d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLS, ArrowDown: COLS }[e.key];
        if (e.key === 'Delete') borrar(f.i); else if (d) mover(f.i, n + d); else return;
        e.preventDefault(); e.stopPropagation();
      });
    });
    if (F.l.length >= MAX) return;
    mas = boton(g, 'ab-mas', 'foto-mas', elegir);
    mas.innerHTML = SK.icono('agregar', 24);
    mas.setAttribute('aria-label', SK.t('Agregar fotos')); mas.title = SK.t('Agregar fotos');
  }

  // o: { f: config.interfaz.fotos, z: el tamaño elegido, chips }, de pc-personalizacion.js.
  function dibujar(p, o) {
    var h, z, b;
    F = o.f; panel = p;
    if (F.l.length) {
      p.appendChild(SK.texto('h3', '', SK.t('Forma')));
      h = o.chips(p, SK.t('Forma'), 'forma', [['cuadro', SK.t('Cuadro')], ['galleta', SK.t('Galleta')]], o.z === 'm' ? F.forma : 'cuadro', function (v) { if (o.z === 'm') hacer({ forma: v }); });
      if (o.z !== 'm') { h.lastChild.disabled = true; h.lastChild.title = SK.t('Solo en 2 × 2'); }
    }
    h = p.appendChild(SK.texto('h3', 'ab-tit', SK.t('Fotos')));
    if (sube || F.l.length) h.appendChild(SK.texto('small', '', sube ? SK.t('Agregando {0} de {1}…', sube.n, sube.de) : SK.t('{0} de 20', F.l.length)));
    if (F.l.length) grilla(p);
    else {
      z = p.appendChild(SK.el('div', 'ab-fotos ab-zona', SK.icono('imagen', 40)));
      z.appendChild(SK.texto('span', '', SK.t('Arrastrá fotos acá')));
      b = boton(z, 'boton', 'foto-mas', elegir);
      b.textContent = SK.t('Elegir fotos');
      p.appendChild(SK.texto('p', 'nota ab-nota', SK.t('{0} guarda una copia más liviana. Tus originales no se tocan.', 'Dockit')));
    }
    if (F.l.length < 2) return;
    p.appendChild(SK.texto('h3', '', SK.t('Cambia cada')));
    o.chips(p, SK.t('Cambia cada'), 'cada', [[30, '30 s'], [300, '5 min'], [3600, SK.t('1 hora')], [86400, SK.t('1 día')]], F.cada, function (v) { hacer({ cada: v }); });
  }

  // ---------- Qué parte se ve ----------
  // m: { w, h, z }, el widget en el dispositivo que se está organizando. El punto vale para todos los tamaños.
  function encuadre(p, f, m) {
    var z = Math.min(Math.min(330, p.clientWidth - 64) / m.w, 336 / m.h), w = Math.round(m.w * z), h = Math.round(m.h * z), n, foto, c, x, y, img, nota, sobraX = 0, sobraY = 0;
    F = f; foto = F.l[lugar(ed)]; panel = p; x = foto.x; y = foto.y;
    function volver() { ed = null; SK.organizador.pintar(); }
    n = boton(p, 'ps-volver', 'album', volver);
    n.innerHTML = SK.icono('flecha-izquierda', 18); n.appendChild(SK.texto('span', '', SK.t('Fotos')));
    p.appendChild(SK.texto('h2', '', SK.t('Qué parte se ve')));
    p.appendChild(SK.texto('p', 'nota', SK.t('Arrastrá la foto dentro del cuadro.')));
    c = p.appendChild(SK.el('div', 'ab-cuadro')).appendChild(SK.el('div', 'ab-muestra'));
    c.style.width = w + 'px'; c.style.height = h + 'px';
    if (m.z === 'm' && F.forma === 'galleta') c.style.clipPath = "path('" + SK.relojes.galleta(w / 2, h / 2, Math.min(w, h) / 2) + "')"; else c.style.borderRadius = Math.round(28 * z) + 'px';
    c.tabIndex = 0; c.setAttribute('data-clave', 'encuadre'); c.setAttribute('role', 'group'); c.setAttribute('aria-label', SK.t('Foto {0} de {1}. Las flechas la mueven', lugar(ed) + 1, F.l.length));
    img = c.appendChild(imagen(foto));
    nota = p.appendChild(SK.texto('p', 'nota ab-nota', SK.t('Vale para todos los tamaños.')));
    img.addEventListener('load', function () {
      var e = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      sobraX = img.naturalWidth * e - w; sobraY = img.naturalHeight * e - h;
      if (sobraX < 1) sobraX = 0;
      if (sobraY < 1) sobraY = 0;
      if (!sobraX && !sobraY) { nota.textContent = SK.t('Esta foto entra entera.'); c.classList.add('ab-fija'); }
    });
    // Corre la foto dx, dy píxeles desde x0, y0.
    function correr(x0, y0, dx, dy) {
      if (sobraX) x = SK.limitar(Math.round(x0 - dx / sobraX * 100), 0, 100);
      if (sobraY) y = SK.limitar(Math.round(y0 - dy / sobraY * 100), 0, 100);
      img.style.objectPosition = x + '% ' + y + '%';
    }
    function guardar() {
      if (x === foto.x && y === foto.y) return;
      alDia();
      hacer({ l: F.l.map(function (o) { return o.i === foto.i ? { i: o.i, x: x, y: y } : o; }) });
    }
    c.addEventListener('pointerdown', function (e) {
      if (e.button || (!sobraX && !sobraY)) return;
      SK.organizador.seguir(e, function () {}, function (ev) { correr(foto.x, foto.y, ev.clientX - e.clientX, ev.clientY - e.clientY); }, function (si) { if (si) guardar(); else SK.organizador.pintar(); });
    });
    c.addEventListener('keydown', function (e) {
      var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (e.key === 'Delete') borrar(foto.i); else if (d) { correr(x, y, d[0] * sobraX / 20, d[1] * sobraY / 20); guardar(); } else return;
      e.preventDefault(); e.stopPropagation();
    });
    n = p.appendChild(SK.el('div', 'ps-dos ab-botones'));
    boton(n, 'boton peligro', 'foto-borrar', function () { borrar(foto.i); }).textContent = SK.t('Borrar foto');
    boton(n, 'boton ab-listo', 'foto-listo', volver).textContent = SK.t('Listo');
  }

  // abierto: la foto con el encuadre abierto, si hay.
  SK.album = { dibujar: dibujar, encuadre: encuadre, abierto: function (f) { if (ed && !f.l.some(function (x) { return x.i === ed; })) ed = null; return ed; }, cerrar: function () { ed = null; } };
})();
