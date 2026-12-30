// Copias quietas de lo que dibuja la vista previa (pc-muestra.html), para las miniaturas de los diseños, la pieza que se arrastra y lo que
// sigue al mouse. Un marco escondido por dispositivo dibuja lo pedido y acá se copia el resultado, sin código que siga corriendo.
//   foto: { nodo, w, h, clases, tema, hojas }: el #app copiado y el tamaño de su pantalla.
(function () {
  'use strict';
  var SK = window.SK, E = {}, MAX = 40, QUIETO = 50, DEMORA = 600;

  // ---------- Copiar ----------
  // Los estilos del dispositivo hablan de html, body y :root; en la copia son dos cajas (.f-html y .f-body).
  function reglas(l, w) {
    return Array.prototype.map.call(l, function (r) {
      if (r.selectorText) return r.selectorText.replace(/:root|\bhtml\b(?!-)/g, '.f-html').replace(/(^|[\s,>])body\b/g, '$1.f-body') + ' {' + r.style.cssText + '}';
      return r.media && r.cssRules && w.matchMedia(r.media.mediaText).matches ? reglas(r.cssRules, w) : '';
    }).join('\n');
  }
  function hojas(w) {
    var h;
    if (w._hojas) return w._hojas;
    h = new CSSStyleSheet();
    h.replaceSync(Array.prototype.map.call(w.document.styleSheets, function (s) { return reglas(s.cssRules, w); }).join('\n') + '\n* { will-change: auto !important; }');
    return w._hojas = h;
  }
  function copiar(marco) {
    var w = marco.contentWindow, app = w.document.getElementById('app'), raiz = w.document.documentElement, n = document.importNode(app, true), de = app.querySelectorAll('canvas');
    // El dibujo de un lienzo no se copia con él.
    Array.prototype.forEach.call(n.querySelectorAll('canvas'), function (c, i) { if (de[i].width && de[i].height) c.getContext('2d').drawImage(de[i], 0, 0); });
    return { nodo: n, w: app.offsetWidth, h: app.offsetHeight, clases: raiz.className, tema: raiz.getAttribute('data-tema'), hojas: hojas(w) };
  }
  // La foto en una caja de ese ancho. r: { x, y, w, h }, la parte que se ve; sin r, toda.
  function poner(foto, ancho, r) {
    var n = SK.el('span', 'ps-foto'), s = n.attachShadow({ mode: 'open' }), z, html, app = foto.nodo.cloneNode(true), de = foto.nodo.querySelectorAll('canvas');
    r = r || { x: 0, y: 0, w: foto.w, h: foto.h };
    z = ancho / r.w;
    Array.prototype.forEach.call(app.querySelectorAll('canvas'), function (c, i) { if (de[i].width && de[i].height) c.getContext('2d').drawImage(de[i], 0, 0); });
    s.adoptedStyleSheets = [foto.hojas];
    html = s.appendChild(SK.el('div', 'f-html ' + foto.clases));
    if (foto.tema) html.setAttribute('data-tema', foto.tema);
    html.style.cssText = 'position:absolute;left:0;top:0;width:' + foto.w + 'px;height:' + foto.h + 'px;transform-origin:0 0;transform:scale(' + z + ') translate(' + -r.x + 'px,' + -r.y + 'px)';
    html.appendChild(SK.el('div', 'f-body')).appendChild(app);
    n.setAttribute('aria-hidden', 'true');
    n.style.width = ancho + 'px'; n.style.height = r.h * z + 'px';
    return n;
  }

  // ---------- Pedirlas ----------
  function estudio(k) {
    var e = E[k];
    if (e) return e;
    e = E[k] = { cola: [], hechas: {}, orden: [], lista: false, ahora: null };
    e.marco = SK.el('iframe', 'ps-estudio');
    e.marco.setAttribute('tabindex', '-1'); e.marco.setAttribute('aria-hidden', 'true');
    e.marco.style.width = (k === 'tablet' ? 1280 : 800) + 'px'; e.marco.style.height = (k === 'tablet' ? 800 : 360) + 'px';
    e.marco._datos = function () { return e.cola[0].datos; };
    e.marco.src = 'pc-muestra.html?formato=' + k;
    e.marco.addEventListener('load', function () { e.lista = true; seguir(e); });
    document.body.appendChild(e.marco);
    return e;
  }
  function seguir(e) {
    var p = e.cola[0], w = e.marco.contentWindow;
    if (!e.lista || e.ahora || !p) return;
    e.ahora = p;
    w.MUESTRA.poner(JSON.parse(p.clave), function () {
      // Los widgets piden sus ejemplos al aparecer: la foto espera a que deje de cambiar.
      var t, letra = 0, tope = setTimeout(sacar, DEMORA), o = new w.MutationObserver(function () { clearTimeout(t); t = setTimeout(sacar, QUIETO); });
      function sacar() {
        // Sin la letra cargada, saldría con otra, y la foto se vuelve a usar.
        if (w.document.fonts.status === 'loading' && letra++ < 40) { clearTimeout(t); t = setTimeout(sacar, QUIETO); return; }
        o.disconnect(); clearTimeout(t); clearTimeout(tope);
        e.hechas[p.clave] = copiar(e.marco);
        e.orden.push(p.clave);
        if (e.orden.length > MAX) delete e.hechas[e.orden.shift()];
        e.cola.shift(); e.ahora = null;
        p.oyen.forEach(function (fn) { fn(e.hechas[p.clave]); });
        seguir(e);
      }
      o.observe(w.document.getElementById('app'), { subtree: true, childList: true, attributes: true, characterData: true });
      t = setTimeout(sacar, QUIETO);
    });
  }
  // datos: lo que recibe pc-muestra.js. fn(foto): enseguida si ya estaba.
  function pedir(k, datos, fn) {
    var e, clave = JSON.stringify(datos), p;
    if (E[k] && E[k].hechas[clave]) return fn(E[k].hechas[clave]);
    e = estudio(k);
    p = e.cola.filter(function (x) { return x.clave === clave; })[0];
    if (p) p.oyen.push(fn); else e.cola.push({ clave: clave, datos: datos, oyen: [fn] });
    seguir(e);
  }
  SK.fotos = { pedir: pedir, copiar: copiar, poner: poner };
})();
