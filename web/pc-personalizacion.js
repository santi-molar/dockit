// Personalización en la página de la PC (/pc): tema de color, estilo del reloj, Docki, tamaño de la letra, widgets de Inicio, tiempos del pomodoro y playlists del widget de Spotify. Es una sola para
// todos los dispositivos (server/config.js, interfaz), que la toman solos (nucleo/preferencias.js).
(function () {
  'use strict';
  var SK = window.SK;
  // Los de styles/temas.css, con sus nombres. Dockit (los verdes del logo) es el de tokens.css.
  var TEMAS = [
    ['dockit', 'Dockit'], ['lavanda', SK.t('Lavanda')], ['cielo', SK.t('Cielo')], ['turquesa', SK.t('Turquesa')], ['menta', SK.t('Menta')],
    ['lima', SK.t('Lima')], ['durazno', SK.t('Durazno')], ['rosa', SK.t('Rosa')], ['grafito', SK.t('Grafito')]
  ];

  var PL = null, plNota = '';   // las playlists de la cuenta: se piden una vez

  // Al conectar o desconectar la cuenta (pc-config.js) se vuelven a pedir.
  SK.olvidarPlaylists = function () { PL = null; plNota = ''; };

  // Dos bloques: a la izquierda, cómo se ve; a la derecha, qué hay en Inicio y los ajustes de sus widgets. opciones(b, clave, lista, elegido, fn): chips de una sola elección.
  SK.personalizacion = function (C, izq, der, opciones, guardar) {
    var g, sus;
    function poner(k, v) { var o = {}; o[k] = v; guardar({ interfaz: o }); }
    // Un título con lo suyo a la derecha.
    function fila(b, titulo) { var f = b.appendChild(SK.el('div', 'cfg-cab')); f.appendChild(SK.texto('h3', '', titulo)); return f; }

    fila(izq, SK.t('Tema de color')).classList.add('alta');
    g = izq.appendChild(SK.el('div', 'temas'));
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', SK.t('Tema de color'));
    // Cada tarjeta lleva data-tema: se ve con sus propios colores.
    TEMAS.forEach(function (t) {
      var x = g.appendChild(SK.el('button', 'tema', '<span class="tema-muestra"><i></i><i></i><i></i></span><span class="tema-pie"></span>')), si = C.interfaz.tema === t[0];
      x.type = 'button';
      x.setAttribute('data-tema', t[0]);
      x.setAttribute('data-clave', 'tema-' + t[0]);
      x.setAttribute('aria-pressed', si ? 'true' : 'false');
      x.lastChild.appendChild(SK.texto('span', '', t[1]));
      if (si) x.lastChild.appendChild(SK.el('span', '', SK.icono('tilde', 18)));
      x.addEventListener('click', function () { if (!si) poner('tema', t[0]); });
    });

    sus = fila(izq, SK.t('Reloj')).appendChild(SK.el('button', 'boton'));
    sus.type = 'button';
    sus.setAttribute('data-clave', 'ver-suspension');
    function rotulo() { sus.textContent = SK.organizador.viendoSuspension() ? SK.t('Volver a Inicio') : SK.t('Ver en suspensión'); }
    rotulo();
    sus.addEventListener('click', function () { SK.organizador.suspension(!SK.organizador.viendoSuspension()); rotulo(); });
    SK.relojPC.tarjetas(izq, C.interfaz.reloj, function (v) { poner('reloj', v); });

    opciones(fila(izq, SK.t('Tamaño de la letra de las canciones')), 'letra', [['normal', 'Normal'], ['grande', SK.t('Grande')]], C.interfaz.letra, function (v) { poner('letra', v); });
    opciones(fila(izq, 'Docki'), 'docki', [['si', SK.t('Mostrar')], ['no', SK.t('Ocultar')]], C.interfaz.docki ? 'si' : 'no', function (v) { poner('docki', v === 'si'); });
    izq.appendChild(SK.texto('p', 'nota', SK.t('La mascota de Dockit: acompaña lo que pasa en la PC, como la música, el Modo juego o el enfoque.')));

    der.appendChild(SK.organizador(C, guardar, der.appendChild(SK.el('div', 'cfg-cab alta'))));
    if ((C.interfaz.lugares && SK.lugares.donde(C.interfaz.lugares, 'pomodoro')) || SK.lugares.pagina(C.interfaz.celular, 'pomodoro') >= 0) pomodoro(der);
    if (C.interfaz.lugares && SK.lugares.donde(C.interfaz.lugares, 'spotify')) playlists(der);

    // Solo con el widget de Spotify puesto en la tablet: hasta 4, en el orden en que se eligen.
    function playlists(b) {
      var caja, elegidas = C.interfaz.playlists;
      b.appendChild(SK.texto('h3', '', SK.t('Playlists del widget de Spotify')));
      b.appendChild(SK.texto('p', 'nota', SK.t('Elegí hasta 4. Se ven con el widget ancho; sin elegir ninguna, aparecen las primeras de tu cuenta.')));
      caja = b.appendChild(SK.el('div', 'chips cfg-playlists'));
      caja.setAttribute('role', 'group');
      caja.setAttribute('aria-label', SK.t('Playlists del widget de Spotify'));
      function pintar(foco) {
        caja.textContent = '';
        if (!PL) return caja.appendChild(SK.texto('p', 'nota', plNota || SK.t('Cargando…')));
        // Las que se borraron de la cuenta no ocupan lugar: se van al elegir otra.
        elegidas = elegidas.filter(function (id) { return PL.some(function (p) { return p.id === id; }); });
        PL.forEach(function (p) {
          var x = caja.appendChild(SK.texto('button', 'chip', p.name)), i = elegidas.indexOf(p.id);
          x.type = 'button';
          x.setAttribute('data-clave', 'pl-' + p.id);
          x.setAttribute('aria-pressed', i >= 0 ? 'true' : 'false');
          x.disabled = i < 0 && elegidas.length >= 4;
          if (foco === p.id) x.focus();
          x.addEventListener('click', function () { elegidas = i >= 0 ? elegidas.filter(function (id) { return id !== p.id; }) : elegidas.concat([p.id]); pintar(p.id); poner('playlists', elegidas); });
        });
        if (!PL.length) caja.appendChild(SK.texto('p', 'nota', SK.t('No tenés playlists.')));
      }
      pintar();
      if (!PL) pedir(function () { if (caja.isConnected) pintar(); });
    }
    function pedir(listo) {
      var l = [];
      (function pagina(u, n) {
        SK.req('GET', u, null, function (s, d) {
          if (s !== 200) { plNota = s === 401 ? SK.t('Conectá Spotify para elegirlas.') : SK.msg(s); return listo(); }
          l = l.concat(((d && d.items) || []).filter(function (p) { return p && p.id && p.name; }));
          if (d.next && n < 20) return pagina(d.next.replace(/^https:\/\/api\.spotify\.com\/v1/, ''), n + 1);
          PL = l; listo();
        });
      })('/me/playlists?limit=50', 1);
    }
    // Solo con el widget puesto. Tres combinaciones y, abajo, cada tiempo a mano.
    function pomodoro(b) {
      var P = C.interfaz.pomodoro, x = P.foco + '-' + P.corto;
      var g;
      opciones(fila(b, 'Pomodoro'), 'pom', [['25-5', '25 / 5'], ['50-10', '50 / 10'], ['15-3', '15 / 3']], x, function (v) { v = v.split('-'); poner('pomodoro', { foco: +v[0], corto: +v[1], rondas: P.rondas }); });
      g = b.appendChild(SK.el('div', 'cfg-numeros'));
      [['foco', SK.t('Enfoque (minutos)'), 5, 90], ['corto', SK.t('Descanso (minutos)'), 1, 30], ['rondas', SK.t('Rondas'), 1, 8]].forEach(function (f) {
        var l = g.appendChild(SK.el('div')), caja, i;
        l.appendChild(SK.texto('span', '', f[1]));
        caja = l.appendChild(SK.el('div', 'numero'));
        paso('−', SK.t('Menos: {0}', f[1]), -1);
        i = caja.appendChild(SK.el('input', 'campo'));
        i.setAttribute('aria-label', f[1]);
        i.type = 'number'; i.min = f[2]; i.max = f[3]; i.value = P[f[0]];
        i.setAttribute('data-clave', 'pom-' + f[0]);
        paso('+', SK.t('Más: {0}', f[1]), 1);
        function paso(signo, texto, cuanto) {
          var x = caja.appendChild(SK.texto('button', '', signo));
          x.type = 'button';
          x.setAttribute('aria-disabled', P[f[0]] === (cuanto < 0 ? f[2] : f[3]) ? 'true' : 'false');   // sin disabled: conserva el foco
          x.setAttribute('aria-label', texto);
          x.setAttribute('data-clave', 'pom-' + f[0] + cuanto);
          // Parte de lo que se ve, aunque todavía no se haya guardado. Con el mouse, el campo no pierde el foco: guardaría dos veces.
          x.addEventListener('mousedown', function (e) { e.preventDefault(); });
          x.addEventListener('click', function () { i.value = (Math.round(+i.value) || P[f[0]]) + cuanto; cambiar(); });
        }
        // Lo que se sale del rango queda en el límite; vacío, como estaba.
        i.addEventListener('change', cambiar);
        function cambiar() {
          var n = { foco: P.foco, corto: P.corto, rondas: P.rondas }, v = Math.round(+i.value);
          if (!i.value || !v) { i.value = P[f[0]]; return; }
          n[f[0]] = SK.limitar(v, f[2], f[3]);
          i.value = n[f[0]];
          if (n[f[0]] !== P[f[0]]) poner('pomodoro', n);
        }
      });
    }
  };
})();
