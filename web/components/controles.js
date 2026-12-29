// Controles de elección (GUIA-ESTILO.md §4): grupo de botones unidos, chips de filtro, interruptor y filas agrupadas.
(function () {
  'use strict';
  var SK = window.SK;

  // Botones con aria-pressed; el elegido lleva una tilde.
  function opciones(clase, claseBtn, lista, elegido, alCambiar, etiqueta) {
    var g = SK.el('div', clase), botones = [];
    g.setAttribute('role', 'group');
    if (etiqueta) g.setAttribute('aria-label', etiqueta);
    lista.forEach(function (op) {
      var b = SK.el('button', 'btn ' + claseBtn);
      b._valor = op.valor;
      b._texto = op.texto;
      b.addEventListener('click', function () {
        var antes = botones.filter(function (x) { return x._valor === elegido; })[0] || null;
        if (b._valor === elegido) return;
        poner(b._valor);
        if (clase === 'segmentado') SK.pildora(g, antes, b);   // la selección se desliza (§7)
        if (alCambiar) alCambiar(b._valor);
      });
      botones.push(b);
      g.appendChild(b);
    });
    function poner(v) {
      elegido = v;
      botones.forEach(function (b) {
        var si = b._valor === v;
        b.setAttribute('aria-pressed', si ? 'true' : 'false');
        b.innerHTML = (si ? SK.icono('tilde', 16) : '') + SK.esc(b._texto);
      });
    }
    poner(elegido);
    return { el: g, poner: poner, valor: function () { return elegido; } };
  }

  // SK.segmentado([{ valor, texto }], elegido, alCambiar, etiqueta) → { el, poner, valor }. Clase extra 'chico' = alto 36.
  SK.segmentado = function (lista, elegido, alCambiar, etiqueta) { return opciones('segmentado', '', lista, elegido, alCambiar, etiqueta); };
  // SK.chips([{ valor, texto }], elegido, alCambiar, etiqueta): filtros de elección única (Todo, Canciones…).
  SK.chips = function (lista, elegido, alCambiar, etiqueta) { return opciones('chips', 'chip', lista, elegido, alCambiar, etiqueta); };

  // SK.interruptor({ etiqueta, activo, alCambiar(bool) }) → { el, poner(bool), valor() }.
  SK.interruptor = function (o) {
    var b = SK.el('button', 'btn interruptor', '<i></i>'), on;
    b.setAttribute('role', 'switch');
    if (o.etiqueta) b.setAttribute('aria-label', o.etiqueta);
    function poner(si) { if (on === !!si) return; on = !!si; b.setAttribute('aria-checked', on ? 'true' : 'false'); }
    b.addEventListener('click', function () { poner(!on); if (o.alCambiar) o.alCambiar(on); });
    poner(o.activo);
    return { el: b, poner: poner, valor: function () { return on; } };
  };

  // SK.fila({ titulo, valor, flecha, control: Element, accion }) → Element. Va dentro de un .grupo.
  // Con accion es un botón (toda la fila se toca); el control (p. ej. un interruptor) va a la derecha.
  SK.fila = function (o) {
    var f = SK.el(o.accion ? 'button' : 'div', o.accion ? 'btn fila' : 'fila'), t = SK.el('div', 'fila-textos');
    t.appendChild(SK.texto('div', 'fila-titulo', o.titulo));
    if (o.valor != null) t.appendChild(SK.texto('div', 'fila-valor', o.valor));
    f.appendChild(t);
    if (o.control) f.appendChild(o.control);
    if (o.flecha) f.appendChild(SK.el('span', 'fila-flecha', SK.icono('derecha', 22)));
    if (o.accion) f.addEventListener('click', o.accion);
    f.valor = function (v) { var e = t.children[1] || t.appendChild(SK.el('div', 'fila-valor')); e.textContent = v; };
    return f;
  };
  // SK.grupo([filas], 'Título de sección') → fragmento con el título y el grupo.
  SK.grupo = function (filas, titulo) {
    var fr = document.createDocumentFragment(), g = SK.el('div', 'grupo');
    if (titulo) fr.appendChild(SK.texto('div', 'seccion', titulo));
    filas.forEach(function (f) { g.appendChild(f); });
    fr.appendChild(g);
    return fr;
  };
})();
