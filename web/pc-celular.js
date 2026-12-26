// La vista del celular al organizar Inicio (/pc, Personalización; GUIA-ESTILO.md §13): sus dos páginas, cada una con hasta 3 widgets
// en el orden en que se ven. pc-inicio.js la dibuja cuando se elige "Celular"; las cuentas están en pc-lugares.js.
(function () {
  'use strict';
  var SK = window.SK, L = SK.lugares;
  // O: el estado de pc-inicio.js (sel: { cel: id } o null). H: lo que comparte (botones, celdas, diálogos, guardar).
  SK.organizarCelular = function (O, H) {
    var c = O.C.interfaz.celular, s, cat = L.celCatalogo(c), B = L.opciones(O.C.interfaz), x0 = B.lateral ? 14 : 72, ancho = 792 - x0, alto = B.musica ? 338 : 276;   // como en celular.css
    if (O.sel && L.pagina(c, O.sel.cel) < 0) O.sel = null;
    if (!O.sel) O.moviendo = false;
    s = O.sel && O.sel.cel;
    [0, 1].forEach(function (q) { O.el.insertBefore(pagina(q), O.abajo); });
    acciones();

    function pagina(q) {
      var p = c.p[q], n = SK.el('div', 'org-pagina'), cab = n.appendChild(SK.el('div', 'org-pagina-cab')), v = n.appendChild(SK.el('div', 'org-tablet org-celular')), g, entra;
      cab.appendChild(SK.texto('b', '', SK.t('Página {0}', q + 1)));
      entra = p.length < L.POR_PAGINA || (O.moviendo && L.pagina(c, s) === q);
      // Mover al final de una página: si ya está último, no hay nada que hacer.
      if (O.moviendo && entra && p[p.length - 1] !== s) cab.appendChild(H.clave(H.boton('chip', p.length ? SK.t('Mover al final') : SK.t('Mover acá'), function () { H.hacer(L.celMover(c, s, q)); }), 'cm' + q));
      else if (!O.moviendo && p.length && entra && cat.length) cab.appendChild(H.clave(H.boton('chip', SK.t('Agregar widget'), function () { agregar(q); }), 'ca' + q));
      if (O.C.interfaz.tema !== 'dockit') v.setAttribute('data-tema', O.C.interfaz.tema);
      if (!B.lateral) [0, 1, 2, 3].forEach(function (i) { ubicar(v.appendChild(SK.el('i', 'org-boton')), 8, 8 + i * 50, 48, 48); });
      if (!B.musica) ubicar(v.appendChild(SK.el('i', 'org-barra')), 8, 292, 784, 60);
      if (B.musica) ubicar(v.appendChild(SK.el('i', 'org-rayita')), 376, 351, 48, 4);
      else if (B.lateral) ubicar(v.appendChild(SK.el('i', 'org-rayita')), 5, 122, 4, 48);
      g = v.appendChild(SK.el('div', 'org-fila'));
      ubicar(g, x0, 8, ancho, alto);
      p.forEach(function (id, i) { g.appendChild(tarjeta(p, id, i)); });
      if (!p.length) g.appendChild(vacia(q));
      return n;
    }
    function ubicar(n, x, y, w, h) { n.style.left = x / 8 + '%'; n.style.top = y / 3.6 + '%'; n.style.width = w / 8 + '%'; n.style.height = h / 3.6 + '%'; }
    function vacia(q) {
      var b = H.clave(H.boton('org-lugar vacio', '', function () { if (O.moviendo) H.hacer(L.celMover(c, s, q)); else if (cat.length) agregar(q); else H.avisar(SK.t('No queda ningún widget para agregar')); }), 'cv' + q);
      b.innerHTML = SK.icono('agregar', 24);
      b.setAttribute('aria-label', O.moviendo ? SK.t('Mover acá') : SK.t('Página vacía: agregar widget'));
      if (O.moviendo) b.classList.add('destino');
      return b;
    }
    function tarjeta(p, id, i) {
      var b = H.clave(H.boton('org-lugar', '', function () { tocar(id); }), 'c' + id), n, k, l, x, izq, der;
      if (L.esDirecto(id)) {
        b.classList.add('org-dir');
        n = L.columnas(p); l = accesos(id);
        b.style.gridTemplateColumns = 'repeat(' + n + ', minmax(0, 1fr))';
        for (k = 0; k < n * L.FILAS; k++) { x = b.appendChild(SK.el('span')); if (l[k]) H.celda(x, l[k]); }
        izq = i > 0 && L.esDirecto(p[i - 1]); der = i < p.length - 1 && L.esDirecto(p[i + 1]);
        b.style.borderRadius = [izq, der, der, izq].map(function (j) { return j ? '5px' : '18px'; }).join(' ');
        if (izq) b.classList.add('pegado');
        b.setAttribute('aria-label', H.nombre(id) + ', ' + cuantos(id));
      } else {
        b.innerHTML = '<span class="org-cab"><span class="org-ico">' + SK.icono(H.icono(id), 18) + '</span><span class="org-n"></span></span>';
        b.querySelector('.org-n').textContent = H.nombre(id);
      }
      b.style.flex = L.peso(p, id) ? L.peso(p, id) + ' 1 0px' : '0 0 ' + 27500 / ancho + '%';   // 280 px, con la separación
      b.setAttribute('aria-pressed', id === s ? 'true' : 'false');
      if (O.moviendo && id !== s) b.classList.add('destino');
      return b;
    }
    function accesos(id) { return L.directosCelular(O.apps || [], c, id); }
    function cuantos(id) { var n = L.columnas(c.p[L.pagina(c, id)]); return SK.t('{0} accesos, {1} × {2}', n * L.FILAS, n, L.FILAS); }
    function tocar(id) {
      if (O.moviendo && id !== s) return H.hacer(L.celMover(c, s, id));
      O.moviendo = false;
      O.sel = { cel: id };
      H.avisar('');
    }
    function detalle(id) { return L.esDirecto(id) ? SK.t('De 6 a 15 accesos') : ''; }
    function agregar(q) { H.elegirWidget(cat, detalle, function (id) { H.hacer(L.celPoner(c, q, id)); }); }
    function elegir() {
      var n = L.FILAS * L.columnas(c.p[L.pagina(c, s)]), id = s;
      // Los elegidos, también los que ahora no entran; sin elegir, los que se ven.
      var l0 = c[id].filter(function (k) { return O.apps.some(function (a) { return a.id === k; }); });
      H.elegirAccesos(l0.length ? l0 : H.ids(accesos(id)), 15, n < 15 ? SK.t('Con lo que hay en esta página se ven los primeros {0}; solo, los 15.', n) : SK.t('Se ven en el orden en que los elegís.'), function (l) {
        var x = { p: c.p, dir1: c.dir1, dir2: c.dir2 };
        x[id] = l;
        H.hacer({ c: x, sel: id, afuera: [] });
      });
    }
    function acciones() {
      var l = [], tit = SK.t('Organizar Inicio'), sub = SK.t('Elegí un widget del celular. A la segunda página se pasa deslizando o tocando de nuevo Inicio.');
      if (s) tit = H.nombre(s);
      if (O.moviendo) {
        sub = SK.t('Elegí con cuál se intercambia, o a qué página va.');
        l.push([SK.t('Cancelar'), function () { O.moviendo = false; H.avisar(''); }]);
      } else if (s) {
        sub = L.esDirecto(s) ? cuantos(s) : s === 'resumen' ? SK.t('Clima, CPU, GPU y RAM, Modo juego y apagar.') : SK.t('Se reparte el ancho con lo que haya en la página.');
        if (L.esDirecto(s) && O.apps) l.push([SK.t('Elegir accesos'), elegir]);
        l.push([SK.t('Mover'), function () { O.moviendo = true; H.avisar(''); }]);
        if (cat.length) l.push([SK.t('Cambiar'), function () { H.elegirWidget(cat, detalle, function (id) { H.hacer(L.celPoner(c, s, id)); }); }]);
        l.push([SK.t('Quitar'), function () { H.hacer(L.celQuitar(c, s)); }, 'peligro']);
      }
      if (!O.moviendo) {
        if (O.antes.celular.length) l.push([SK.t('Deshacer'), H.deshacer]);
        if (!s && JSON.stringify(c) !== JSON.stringify(L.celularOriginal())) l.push([SK.t('Volver al original'), function () { H.hacer({ c: L.celularOriginal(), sel: null, afuera: [] }); }]);
      }
      H.acciones(tit, sub, l);
    }
  };
})();
