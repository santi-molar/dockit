// Personalización en la página de la PC (/pc): tema de color, tamaño de la letra, widgets de Inicio, tiempos del pomodoro y playlists del widget de Spotify. Es una sola para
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

  // bloque(): una sección nueva de la página. opciones(b, clave, lista, elegido, fn): chips de una sola elección.
  SK.personalizacion = function (C, bloque, opciones, guardar) {
    var b = bloque(), g;
    function poner(k, v) { var o = {}; o[k] = v; guardar({ interfaz: o }); }
    b.appendChild(SK.texto('p', 'nota', SK.t('Es la misma para todos los dispositivos y cambia al instante.')));

    b.appendChild(SK.texto('h3', '', SK.t('Tema de color')));
    g = b.appendChild(SK.el('div', 'temas'));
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

    b = bloque();
    g = b.appendChild(SK.el('div', 'org-titulo'));
    g.appendChild(SK.texto('h3', '', SK.t('Widgets de Inicio')));
    b.appendChild(SK.organizador(C, guardar, g));

    if ((C.interfaz.lugares && SK.lugares.donde(C.interfaz.lugares, 'pomodoro')) || SK.lugares.pagina(C.interfaz.celular, 'pomodoro') >= 0) pomodoro(bloque());
    if (C.interfaz.lugares && SK.lugares.donde(C.interfaz.lugares, 'spotify')) playlists(bloque());

    b = bloque();
    b.appendChild(SK.texto('h3', '', SK.t('Tamaño de la letra de las canciones')));
    opciones(b, 'letra', [['normal', 'Normal'], ['grande', SK.t('Grande')]], C.interfaz.letra, function (v) { poner('letra', v); });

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
      b.appendChild(SK.texto('h3', '', 'Pomodoro'));
      b.appendChild(SK.texto('p', 'nota', SK.t('Minutos de enfoque y de descanso. Si está en marcha, cambian en la etapa siguiente.')));
      opciones(b, 'pom', [['25-5', '25 / 5'], ['50-10', '50 / 10'], ['15-3', '15 / 3']], x, function (v) { v = v.split('-'); poner('pomodoro', { foco: +v[0], corto: +v[1], rondas: P.rondas }); });
      [['foco', SK.t('Enfoque (minutos)'), 5, 90], ['corto', SK.t('Descanso (minutos)'), 1, 30], ['rondas', SK.t('Rondas'), 1, 8]].forEach(function (f) {
        var l = b.appendChild(SK.el('div', 'cfg-pais')), caja, i;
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
