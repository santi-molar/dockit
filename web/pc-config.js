// Configuración en la página de la PC (/pc): Spotify, Discord, integraciones, idioma, avisos, mezclador, clima, inicio con Windows y actualizaciones. Reemplaza al .env (server/config.js).
// Conexiones: una tarjeta por cuenta, con su estado y lo que lo resuelve; lo que casi no se usa queda en «Opciones».
// Va aparte de pc.js (accesos) y pc-wifi.js (WiFi). Cada cambio se guarda al instante.
(function () {
  'use strict';
  var SK = window.SK, $ = SK.$;
  var C = null, SP = null, cuenta = '', I = null, tAvance = 0, firma = '', tBuscar = 0, busqueda = 0, resultados = null, mirandoLogin = 0, falla = '', descartar = {}, DC = null, mirandoDc = 0, tDiscord = 0, MF = null, mirandoMf = 0, CL = null;
  var M = { favs: null, suenan: [] };   // favoritas del mezclador y apps con audio ahora
  // Las de audio, juntas y primero.
  var INTEGRACIONES = [
    ['medios', SK.t('Controles multimedia'), SK.t('Lo que suene en cualquier app, en la barra de abajo.'), 'DOCKIT_MEDIA', 'corchea'],
    ['mezclador', SK.t('Mezclador de audio'), SK.t('Volumen de cada app y salida de audio.'), 'DOCKIT_MIXER', 'volumen'],
    ['notificaciones', SK.t('Notificaciones'), SK.t('Aparecen como aviso.'), 'DOCKIT_NOTIFICATIONS', 'campana'],
    ['temperaturas', SK.t('Temperaturas'), SK.t('De la CPU y la GPU.'), 'DOCKIT_THERMALS', 'termometro']
  ];
  var abierta = '', guia = '';   // la cuenta con las opciones a la vista y la que muestra los pasos para conectarla

  function boton(clase, texto, fn) { var b = SK.texto('button', clase, texto); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }
  function motivo(s, d, otro) { return d && d.reason ? d.reason : s === 0 ? SK.t('Dockit no responde: fijate que esté abierto en la PC') : otro; }
  function fijo(campo) { return C && C.fijos.indexOf(campo) >= 0; }
  function clave(el, k) { el.setAttribute('data-clave', k); return el; }
  function campo(etiqueta, valor) {
    var i = SK.el('input', 'campo');
    i.placeholder = etiqueta; i.setAttribute('aria-label', etiqueta); i.autocomplete = 'off'; i.spellcheck = false; i.value = valor || '';
    return i;
  }

  // ---------- Datos ----------
  function leer() {
    SK.lx('GET', '/api/config', null, function (s, d) {
      if (s === 200 && d) { var primera = !C; C = d; falla = ''; if (primera) leerMezclador(); } else falla = s === 0 ? '' : motivo(s, d, SK.t('No se pudo leer la configuración'));   // sin servidor avisa pc-nav.js
      pintar();
    });
    // Sin el estado de Spotify igual se pinta el resto: Spotify muestra que no se pudo leer.
    SK.lx('GET', '/api/auth/status', null, function (s, d) { SP = s === 200 && d ? d : { error: motivo(s, d, SK.t('No se pudo leer el estado de Spotify')) }; pintar(); });
    SK.lx('GET', '/api/mfy/estado', null, function (s, d) { if (s === 200 && d) { MF = d; pintar(); } });
    SK.lx('GET', '/api/claude/estado', null, function (s, d) { if (s === 200 && d) { CL = d; pintar(); } });
    SK.lx('GET', '/api/instalacion', null, instalacion);
    leerDiscord();
    leerMezclador();
  }
  // Solo con General a la vista: preguntar qué suena despierta al ayudante de audio.
  function leerMezclador() {
    if (location.hash !== '#general' || !C || !C.mezclador) return;
    SK.lx('GET', '/api/settings', null, function (s, d) { if (s === 200 && d) { M.favs = d.favorites; pintar(); } });
    SK.lx('GET', '/api/mixer', null, function (s, d) { if (s === 200 && d) { M.suenan = (d.sessions || []).map(function (x) { return [x.key, x.name || '']; }); pintar(); } });
  }
  window.addEventListener('hashchange', leerMezclador);
  // Con Discord cerrado el servidor pasa un instante por "connecting" en cada reintento: ahí queda lo que ya se veía.
  function leerDiscord() {
    SK.lx('GET', '/api/discord', null, function (s, d) {
      if (s !== 200 || !d) return;
      clearTimeout(tDiscord);
      if (d.state === 'connecting') tDiscord = setTimeout(leerDiscord, 700);   // dura un instante: se vuelve a mirar enseguida
      if (DC && d.state === 'connecting' && d.configured === DC.configured) return;
      DC = d; pintar();
    });
  }
  // Versión, actualizaciones, inicio con Windows y sensores. Mientras baja una actualización se mira dos veces por segundo.
  function instalacion(s, d) {
    if (s === 200 && d) { I = d; pintar(); avance(); SK.novedades.pendientes(d.version, d.novedades); }
    clearTimeout(tAvance);
    if (I && I.actualizaciones && (I.actualizaciones.fase === 'bajando' || I.actualizaciones.fase === 'instalando')) tAvance = setTimeout(function () { SK.lx('GET', '/api/instalacion', null, instalacion); }, 500);
  }
  // La barra y los números cambian solos, sin repintar: no se pierde un clic ni los repite un lector de pantalla.
  function avance() {
    var e = $('cfg-avance'), a = I && I.actualizaciones, v, mb;
    if (!e || !a) return;
    v = a.fase === 'instalando' ? 100 : a.avance || 0; mb = (a.tam || 0) / 1048576;
    e.firstChild.setAttribute('aria-valuenow', v);
    e.firstChild.firstChild.style.transform = 'translateX(' + (v - 100) + '%)';
    e.lastChild.firstChild.textContent = SK.t('{0} de {1} MB', Math.round(mb * v / 100), Math.round(mb));
    e.lastChild.lastChild.textContent = v + ' %';
  }
  function pedir(ruta, cuerpo, otro) {
    SK.lx('POST', '/api/instalacion/' + ruta, cuerpo, function (s, d) { if (s !== 200) SK.pc.avisar(motivo(s, d, otro)); instalacion(s, d); });
  }
  // listo(): si se guardó y ya se pintó; fin(estado): siempre, antes de pintar.
  function guardar(cambio, listo, fin) {
    SK.lx('POST', '/api/config', cambio, function (s, d) {
      var err = { bad_client_id: SK.t('Ese Client ID no es válido: son 32 caracteres, números y letras de la a a la f'), bad_market: SK.t('El país va con 2 letras, como AR o ES'), bad_location: SK.t('Esa ubicación no es válida'),
        bad_discord_id: SK.t('Ese Client ID de Discord no es válido: son 17 a 20 números'), bad_discord_secret: SK.t('Ese Client Secret de Discord no es válido') };
      if (s === 200 && d) { C = d; if (fin) fin(s); firma = ''; pintar(true); if (listo) listo(); leer(); return; }
      if (fin) fin(s);
      SK.pc.avisar(d && err[d.error] ? err[d.error] : motivo(s, d, SK.t('No se pudo guardar el cambio')));
    });
  }

  // ---------- Pintar ----------
  // Se repinta solo si cambió algo que se ve. El sondeo de fondo no repinta mientras se escribe en un campo de esta
  // tarjeta; lo que hace el usuario (forzar) sí. Al repintar se conservan el foco (si el elemento sigue, ese; si no,
  // el primero de su bloque) y lo escrito en los campos, salvo los que se acaban de guardar (descartar).
  function pintar(forzar) {
    var p = $('config'), f, activo = document.activeElement, foco = null, bloque = -1, valores = {};
    if (falla && !C) { p.textContent = ''; p.appendChild(SK.texto('p', 'nota mal', falla)).setAttribute('data-s', 'personalizacion conexiones general'); firma = ''; return; }
    if (!C || !SP) return;
    f = SP.connected + '|' + SP.user;
    if (f !== cuenta) { cuenta = f; SK.olvidarPlaylists(); }   // otra cuenta, otras playlists
    f = JSON.stringify([C, SP, MF, CL, I, M, resultados, abierta, guia, DC && [DC.state, DC.detail, DC.user]], function (k, v) { return k === 'avance' ? undefined : v; });
    if (f === firma) return;
    if (!forzar && activo && activo.tagName === 'INPUT' && p.contains(activo)) return;
    firma = f;
    SK.personalizacion(C, guardar);
    if (activo && p.contains(activo)) {
      foco = activo.getAttribute('data-clave');
      [].forEach.call(p.children, function (b, n) { if (b.contains(activo)) bloque = n; });
    }
    [].forEach.call(p.querySelectorAll('input[data-clave]'), function (i) { if (!descartar[i.getAttribute('data-clave')]) valores[i.getAttribute('data-clave')] = i.value; });
    descartar = {};
    p.textContent = '';
    cuentas(bloqueDe('conexiones'));
    integraciones(bloqueDe('conexiones'));
    idioma(bloqueDe('general'));
    avisos(bloqueDe('general'));
    pantallas(bloqueDe('general'));
    if (C.mezclador && M.favs) favoritas(bloqueDe('general'));
    clima(bloqueDe('general'));
    if (I && I.inicio !== null) conWindows(bloqueDe('general'));
    acerca(bloqueDe('general'));
    [].forEach.call(p.querySelectorAll('input[data-clave]'), function (i) { var k = i.getAttribute('data-clave'); if (k in valores) i.value = valores[k]; });
    if ($('cfg-ciudad') && $('cfg-ciudad').value.trim().length < 2 && resultados) { resultados = null; verResultados(); }
    if (bloque >= 0) {
      f = (foco && p.querySelector('[data-clave="' + foco + '"]')) || (p.children[bloque] && p.children[bloque].querySelector('button:not(:disabled), input, a'));
      if (f) f.focus();
    }
  }

  // .par: en una ventana ancha va en la columna de la derecha (pc.css).
  function bloqueDe(seccion) {
    var p = $('config'), par = p.querySelectorAll('section[data-s="' + seccion + '"]').length % 2, b = p.appendChild(SK.el('section', par ? 'cfg-bloque par' : 'cfg-bloque'));
    b.setAttribute('data-s', seccion);
    return b;
  }
  function acerca(b) {
    b.appendChild(SK.texto('h3', '', SK.t('Versión')));
    k = b.appendChild(SK.el('div', 'cfg-version'));
    k.appendChild(SK.texto('p', 'cfg-estado', C.version + (SK.beta ? ' · beta' : '')));
    clave(k.appendChild(boton('cfg-nov', SK.t('Novedades'), function () { SK.novedades.abrir(C.version); })), 'novedades');
    var a = I && I.actualizaciones, ocupado = a && /^(buscando|bajando|instalando)$/.test(a.fase), nota, k;
    if (!a) return;
    nota = a.fase === 'buscando' ? SK.t('Buscando actualizaciones…') : a.fase === 'aldia' ? SK.t('Es la última versión.') :
      a.fase === 'hay' && a.manual ? SK.t('Hay una versión nueva: {0}. Se actualiza con el gestor de paquetes de tu sistema.', a.nueva) :
      a.fase === 'hay' ? SK.t('Hay una versión nueva: {0}. Al actualizar, los dispositivos se desconectan unos segundos.', a.nueva) :
      a.fase === 'bajando' ? SK.t('Bajando la versión {0}…', a.nueva) :
      a.fase === 'instalando' ? SK.t('Instalando la versión {0}. Dockit se cierra y vuelve a abrirse solo.', a.nueva) : SK.t('Todavía no se buscó una versión nueva.');
    k = b.appendChild(SK.el('p', 'nota'));
    k.appendChild(SK.texto('span', '', nota)).setAttribute('role', 'status');
    if (a.fase === 'bajando' || a.fase === 'instalando') {
      k = b.appendChild(SK.el('div', 'cfg-descarga')); k.id = 'cfg-avance';
      k = k.appendChild(SK.el('div', 'cfg-pista'));
      k.setAttribute('role', 'progressbar'); k.setAttribute('aria-valuemin', '0'); k.setAttribute('aria-valuemax', '100'); k.setAttribute('aria-label', SK.t('Descarga de la actualización'));
      k.appendChild(SK.el('i'));
      k = k.parentNode.appendChild(SK.el('div', 'cfg-cuanto')); k.appendChild(SK.el('span')); k.appendChild(SK.el('span'));
      avance();
    }
    if (a.error) b.appendChild(SK.texto('p', 'nota mal', a.error));
    k = b.appendChild(SK.el('div', 'acciones'));
    // Un solo botón, con la misma clave y sin deshabilitarlo del todo: así conserva el foco al pasar de un estado a otro.
    k.appendChild(clave(boton(a.nueva && !a.manual ? 'boton principal' : 'boton', a.nueva && !a.manual ? SK.t('Actualizar') : SK.t('Buscar actualizaciones'), ir), 'version'));
    if (ocupado) k.firstChild.setAttribute('aria-disabled', 'true');
    if (a.fase === 'hay' && !a.manual && a.notas && a.notas[SK.idioma].length) clave(k.appendChild(boton('boton', SK.t('Ver qué trae'), function () { SK.novedades.antes(a.nueva, C.version, a.notas[SK.idioma], ir); })), 'que-trae');
    function ir() {
      if (ocupado) return;
      ocupado = true;
      I.actualizaciones.fase = a.nueva && !a.manual ? 'bajando' : 'buscando'; I.actualizaciones.error = ''; pintar(true);
      if (a.nueva && !a.manual) pedir('actualizar', null, SK.t('No se pudo empezar la actualización'));
      else pedir('buscar', null, SK.t('No se pudo buscar actualizaciones'));
    }
    interruptor(b, 'actualizaciones', SK.t('Buscar actualizaciones solo'), C.actualizaciones ? SK.t('Una vez por día. Te avisa y vos elegís cuándo instalar.') : SK.t('En pausa: no busca ni avisa hasta que lo vuelvas a prender.'), C.actualizaciones, fijo('actualizaciones'), function () { guardar({ actualizaciones: !C.actualizaciones }); });
  }
  function conWindows(b) {
    b.appendChild(SK.texto('h3', '', SK.t('Windows')));
    interruptor(b, 'inicio', SK.t('Iniciar con Windows'), SK.t('Dockit arranca en la bandeja al iniciar sesión.'), I.inicio, false, function () { pedir('inicio', { activo: !I.inicio }, SK.t('No se pudo guardar el cambio')); });
  }

  // Un idioma para todo Dockit; al cambiarlo, esta página y los dispositivos se recargan solos (SK.idiomaPC).
  function idioma(b) {
    b.appendChild(SK.texto('h3', '', SK.t('Idioma')));
    b.appendChild(SK.texto('p', 'nota', fijo('idioma') ? SK.t('Lo fija el entorno ({0}).', 'DOCKIT_LANG') : SK.t('El mismo para la PC y todos los dispositivos.')));
    opciones(b, 'idioma', [['auto', SK.t('Automático (Windows)')], ['es', 'Español (Argentina)'], ['en', 'English']], C.idioma, function (v) { guardar({ idioma: v }); }, fijo('idioma'));
  }
  // Chips de una sola elección.
  function opciones(b, k, lista, elegido, fn, bloqueado) {
    var caja = b.appendChild(SK.el('div', 'chips'));
    lista.forEach(function (x) {
      var c = clave(caja.appendChild(boton('chip', x[1], function () { if (x[0] !== elegido) fn(x[0]); })), k + '-' + x[0]);
      c.setAttribute('aria-pressed', x[0] === elegido ? 'true' : 'false');
      c.disabled = !!bloqueado;
    });
  }
  function avisos(b) {
    b.appendChild(SK.texto('h3', '', SK.t('Avisos de la PC')));
    b.appendChild(SK.texto('p', 'nota', C.notificaciones ? SK.t('Cuánto se ve de las notificaciones de Windows en los dispositivos. A los celulares, además, hay que darles permiso en Dispositivos.') : SK.t('Las notificaciones están apagadas en Conexiones.')));
    opciones(b, 'avisos', [['txt', SK.t('Con texto')], ['from', SK.t('Solo remitente')], ['off', SK.t('Apagados')]], C.interfaz.avisos, function (v) { guardar({ interfaz: { avisos: v } }); }, !C.notificaciones);
  }
  function pantallas(b) {
    b.appendChild(SK.texto('h3', '', SK.t('Pantallas')));
    interruptor(b, 'pantallas', SK.t('Apagar y prender las pantallas con la PC'), C.pantallas ? SK.t('Al bloquear, suspender o apagar la PC se apaga la pantalla de los dispositivos conectados por cable, y se prende cuando volvés. La de un celular, solo si está mostrando la app.') : SK.t('Las pantallas siguen prendidas aunque bloquees o suspendas la PC.'), C.pantallas, fijo('pantallas'), function () { guardar({ pantallas: !C.pantallas }); });
  }
  // Favoritas del mezclador: las elegidas y las que suenan ahora.
  function favoritas(b) {
    var l = M.favs.map(function (k) { return [k, '']; }), caja;
    M.suenan.forEach(function (x) { var i = M.favs.indexOf(x[0]); if (i >= 0) l[i] = x; else l.push(x); });
    b.appendChild(SK.texto('h3', '', SK.t('Mezclador')));
    b.appendChild(SK.texto('p', 'nota', l.length ? SK.t('Las apps que marques se ven siempre en el mezclador, aunque no estén sonando.') : SK.t('No hay apps con audio para elegir: abrí una en la PC y aparece acá.')));
    caja = b.appendChild(SK.el('div', 'chips'));
    l.forEach(function (x) {
      var si = M.favs.indexOf(x[0]) >= 0, c = clave(caja.appendChild(boton('chip', SK.nombreApp(x[0], x[1]), function () {
        // Se muestra enseguida: así el próximo clic parte de la lista nueva.
        M.favs = si ? M.favs.filter(function (k) { return k !== x[0]; }) : M.favs.concat([x[0]]);
        SK.lx('POST', '/api/settings', { favorites: M.favs }, function (s, d) {
          if (s === 200) return;
          SK.pc.avisar(motivo(s, d, SK.t('No se pudo guardar el cambio')));
          leerMezclador();
        });
        pintar(true);
      })), 'fav-' + x[0].replace(/"/g, ''));
      c.setAttribute('aria-pressed', si ? 'true' : 'false');
    });
  }
  function clima(b) {
    var i, lista;
    b.appendChild(SK.texto('h3', '', SK.t('Clima')));
    b.appendChild(SK.texto('p', 'cfg-estado', C.clima ? C.clima.ciudad || SK.t('Ubicación elegida') : SK.t('Sin ubicación')));
    if (fijo('clima')) { b.appendChild(SK.texto('p', 'nota', SK.t('La fija el entorno (DOCKIT_WX_LAT y DOCKIT_WX_LON).'))); return; }
    b.appendChild(SK.texto('p', 'nota', C.clima ? SK.t('Para cambiarla, buscá otra ciudad.') : SK.t('Buscá tu ciudad para ver el clima en Inicio y en la suspensión.')));
    i = clave(b.appendChild(campo(SK.t('Buscá tu ciudad'), '')), 'ciudad');
    i.id = 'cfg-ciudad';
    i.addEventListener('input', function () {
      var q = i.value.trim(), n = ++busqueda;
      clearTimeout(tBuscar);
      if (q.length < 2) { resultados = null; verResultados(); return; }
      tBuscar = setTimeout(function () {
        SK.lx('GET', '/api/config/ciudades?q=' + encodeURIComponent(q), null, function (s, d) {
          if (n !== busqueda) return;   // ya se escribió otra cosa
          if (s !== 200 || !d) { SK.pc.avisar(motivo(s, d, SK.t('No se pudo buscar la ciudad'))); return; }
          resultados = d.resultados;
          verResultados();
        });
      }, 350);
    });
    lista = b.appendChild(SK.el('div', 'cfg-resultados'));
    lista.id = 'cfg-lista';
    lista.setAttribute('aria-live', 'polite');   // los resultados y «No encontré…» se anuncian con lector de pantalla
    verResultados();
    if (C.clima) clave(b.appendChild(SK.el('div', 'acciones')).appendChild(boton('boton', SK.t('Quitar la ubicación'), function () { resultados = null; guardar({ clima: null }); })), 'quitar-clima');
  }
  // La lista de ciudades se pinta aparte, para no sacarle el foco al campo mientras se escribe.
  function verResultados() {
    var l = $('cfg-lista');
    if (!l) return;
    l.textContent = '';
    if (!resultados) return;
    if (!resultados.length) { l.appendChild(SK.texto('p', 'nota', SK.t('No encontré esa ciudad. Probá con otro nombre.'))); return; }
    resultados.forEach(function (r) {
      var o = l.appendChild(boton('opcion', r.ciudad, function () {
        resultados = null; descartar.ciudad = true;
        guardar({ clima: { lat: r.lat, lon: r.lon, ciudad: r.ciudad } }, function () { SK.pc.avisar(SK.t('Clima de {0} elegido', r.ciudad)); });
      }));
      if (r.zona) o.appendChild(SK.texto('small', '', r.zona));
    });
  }

  // ---------- Cuentas ----------
  function cuentas(b) {
    b.appendChild(SK.texto('h3', '', SK.t('Cuentas')));
    b.appendChild(SK.texto('p', 'nota', SK.t('Son opcionales: suman controles en tus dispositivos.')));
    spotify(b.appendChild(SK.el('div', 'tarjeta')));
    discord(b.appendChild(SK.el('div', 'tarjeta')));
    if (CL && CL.hay) claude(b.appendChild(SK.el('div', 'tarjeta')));
  }
  function repintar() { firma = ''; pintar(true); }
  // Una fila de una tarjeta: el texto a la izquierda y sus botones a la derecha. tipo: 'bien' u 'ojo', un estado con su punto.
  function fila(t, titulo, desc, tipo) {
    var f = t.appendChild(SK.el('div', 'tj-fila')), x = f.appendChild(SK.el('div', 'tj-texto')), p;
    x.appendChild(SK.texto('b', '', titulo));
    if (desc) {
      p = x.appendChild(SK.texto('p', tipo ? 'tj-estado ' + tipo : '', desc));
      if (tipo) p.insertBefore(SK.el('i'), p.firstChild);
    }
    return f;
  }
  // La primera de cada cuenta: su logo, su nombre y cómo está. mal: algo que no anduvo, debajo.
  function cabeza(t, k, nombre, desc, tipo, mal) {
    var f = fila(t, nombre, desc, tipo), l = f.insertBefore(SK.el('span', 'tj-logo ' + k, SK.iconoApp(k, 28)), f.firstChild);
    l.setAttribute('aria-hidden', 'true');
    f.classList.add('cabeza-tj');
    if (f.querySelector('p')) f.querySelector('p').setAttribute('role', 'status');
    if (mal) f.querySelector('.tj-texto').appendChild(SK.texto('p', 'mal', mal));
    return f;
  }
  function masOpciones(f, k, nombre) {
    var x = clave(f.appendChild(boton('boton', SK.t('Opciones'), function () { abierta = abierta === k ? '' : k; guia = ''; repintar(); })), 'opciones-' + k);
    x.appendChild(SK.el('span', '', SK.icono(abierta === k ? 'arriba' : 'abajo', 16)));
    x.setAttribute('aria-expanded', abierta === k ? 'true' : 'false');
    x.setAttribute('aria-label', SK.t('Opciones de {0}', nombre));
  }
  // Muestra o guarda los pasos para conectarla, en la misma tarjeta.
  function verGuia(k) {
    guia = guia === k ? '' : k;
    if (k === 'spotify') descartar.clientId = true; else descartar['dc-id'] = descartar['dc-clave'] = true;
    repintar();
  }
  function botonGuia(f, k) { clave(f.appendChild(boton(guia === k ? 'boton' : 'boton principal', guia === k ? SK.t('Cerrar') : SK.t('Conectar'), function () { verGuia(k); })), 'conectar-' + k).setAttribute('aria-expanded', guia === k ? 'true' : 'false'); }
  // Los pasos numerados; paso(texto) devuelve dónde sigue cada uno.
  function pasos(t) {
    var g = t.appendChild(SK.el('div', 'tj-fila tj-guia')), l = g.appendChild(SK.el('ol', 'tj-pasos'));
    g.paso = function (texto) { return l.appendChild(SK.el('li')).appendChild(SK.texto('div', '', texto)); };
    return g;
  }
  function direccion(li, k, url) {
    var f = li.appendChild(SK.el('div', 'cfg-copiar')), c = f.appendChild(SK.texto('code', '', url));
    clave(f.appendChild(boton('boton', SK.t('Copiar'), function () {
      copiar(url, function (ok) { SK.pc.avisar(ok ? SK.t('Dirección copiada') : SK.t('No se pudo copiar: seleccionala y copiala a mano')); if (!ok) seleccionar(c); });
    })), k);
  }
  function pieGuia(g, k, nota, texto, cambiando, fn) {
    var f = g.appendChild(SK.el('div', 'tj-pie'));
    f.appendChild(SK.texto('p', 'nota', nota));
    if (cambiando) clave(f.appendChild(boton('boton', SK.t('Cancelar'), function () { verGuia(k); })), 'cancelar-' + k);
    clave(f.appendChild(boton('boton principal', texto, fn)), 'guardar-' + k);
  }
  function enlace(li, texto, url) { var a = li.appendChild(SK.texto('a', '', texto)); a.href = url; a.target = '_blank'; a.rel = 'noopener'; }

  function spotify(t) {
    var f, g, li, id, pais, fijoId = fijo('spotify.clientId');
    if (SP.error) { cabeza(t, 'spotify', 'Spotify', '', '', SP.error); return; }
    if (!SP.configured) {
      f = cabeza(t, 'spotify', 'Spotify', SK.t('Búsqueda, playlists, Me gusta y cola. Pide una cuenta Premium.'));
      if (!fijoId) botonGuia(f, 'spotify');
    } else {
      f = SP.connected && !SP.needs_reauth ? cabeza(t, 'spotify', 'Spotify', SP.user ? SK.t('Conectado como {0}', SP.user) : SK.t('Conectado'), 'bien') :
        SP.connected ? cabeza(t, 'spotify', 'Spotify', SK.t('Necesita permisos nuevos'), 'ojo') : cabeza(t, 'spotify', 'Spotify', SK.t('Falta conectar tu cuenta.'));
      if (!SP.connected || SP.needs_reauth) clave(f.appendChild(boton('boton principal', SP.connected ? SK.t('Volver a conectar') : SK.t('Conectar'), conectar)), 'conectar');
      masOpciones(f, 'spotify', 'Spotify');
    }
    if (guia === 'spotify' && !fijoId) {
      g = pasos(t);
      li = g.paso(SK.t('Entrá a '));
      enlace(li, 'developer.spotify.com/dashboard', 'https://developer.spotify.com/dashboard');
      li.appendChild(document.createTextNode(SK.t(' y creá una app con «Web API».')));
      direccion(g.paso(SK.t('En Redirect URIs agregá esta dirección:')), 'copiar', C.spotify.redirect);
      li = g.paso(SK.t('Copiá el Client ID de la app y pegalo acá:'));
      id = clave(li.appendChild(campo('Client ID', C.spotify.clientId)), 'clientId');
      id.maxLength = 40;
      pieGuia(g, 'spotify', SK.t('Es gratis y se hace una sola vez.'), SK.t('Guardar y conectar'), SP.configured, function () {
        var v = id.value.trim();
        if (!v) return SK.pc.avisar(SK.t('Pegá el Client ID de tu app de Spotify'));
        descartar.clientId = true;
        guardar({ spotify: { clientId: v } }, function () { guia = ''; repintar(); conectar(); });
      });
    }
    if (MF && (SP.connected || MF.conectado || MF.vencida)) mfy(t);
    if (abierta !== 'spotify' || !SP.configured) return;

    // País: opcional, para mostrar solo lo que se puede reproducir ahí.
    if (!fijo('spotify.mercado')) {
      f = fila(t, SK.t('País de la cuenta'), SK.t('Opcional: muestra solo lo que se puede reproducir ahí.'));
      pais = clave(f.appendChild(campo('AR', C.spotify.mercado)), 'pais');
      pais.className = 'campo tj-pais';
      pais.maxLength = 2;
      pais.setAttribute('aria-label', SK.t('País de la cuenta, 2 letras'));
      pais.addEventListener('change', function () { descartar.pais = true; guardar({ spotify: { mercado: pais.value.trim() } }); });
    }
    f = fila(t, SK.t('Tu app de Spotify'), fijoId ? SK.t('El Client ID lo fija el entorno (SPOTIFY_CLIENT_ID).') : SK.t('El Client ID con el que se conecta Dockit.'));
    if (!fijoId) clave(f.appendChild(boton('boton', SK.t('Cambiar'), function () { if (guia !== 'spotify') verGuia('spotify'); })), 'cambiar-id');
    if (SP.connected) clave(fila(t, SK.t('Desconectar la cuenta'), SK.t('Queda lo básico: pausar y pasar lo que suene en la PC.')).appendChild(boton('boton peligro', SK.t('Desconectar'), function () {
      SK.pc.confirmar(SK.t('¿Desconectar Spotify?'), SK.t('Dockit deja de controlar Spotify hasta que vuelvas a conectar la cuenta.') + (MF && MF.conectado ? ' ' + SK.t('También se quita Made For You.') : ''), SK.t('Desconectar'), function () {
        SK.lx('POST', '/api/auth/logout', null, function (s) { if (s === 200) { abierta = ''; SK.pc.avisar(SK.t('Spotify se desconectó')); } leer(); });
      });
    })), 'desconectar');
  }
  // Abre el inicio de sesión de Spotify en otra pestaña y se fija cada 2 s si ya se conectó (hasta 5 minutos).
  function conectar() {
    window.open('/login', '_blank', 'noopener');
    clearInterval(mirandoLogin);
    var n = 0;
    mirandoLogin = setInterval(function () {
      if (++n > 150) return clearInterval(mirandoLogin);
      SK.lx('GET', '/api/auth/status', null, function (s, d) {
        if (s !== 200 || !d) return;
        SP = d; pintar();
        if (d.connected && !d.needs_reauth) { clearInterval(mirandoLogin); SK.pc.avisar(SK.t('Spotify quedó conectado')); }
      });
    }, 2000);
  }

  // Made For You, experimental: otra autorización de Spotify, con el riesgo dicho antes (server/modules/spotify/mfy.js).
  function mfy(t) {
    var hay = MF.conectado || MF.vencida, f = fila(t, 'Made For You', MF.vencida ? SK.t('Hay que volver a conectarlo') : SK.t('Descubrimiento semanal, mixes diarios y lo que Spotify arma para vos.'), MF.vencida ? 'ojo' : '');
    f.querySelector('b').appendChild(SK.texto('span', 'tj-etiqueta', SK.t('Experimental')));
    if (MF.error) f.querySelector('.tj-texto').appendChild(SK.texto('p', 'mal', MF.error));
    if (MF.vencida && SP.connected) clave(f.appendChild(boton('boton principal', SK.t('Volver a conectar'), pedirMfy)), 'mfy-conectar');
    llave(f, 'mfy', 'Made For You', hay, !hay && !SP.connected, function () { if (hay) quitarMfy(); else pedirMfy(); });
  }
  function pedirMfy() {
    SK.pc.confirmar(SK.t('¿Conectar Made For You?'), SK.t('Spotify no ofrece estas playlists a otras apps. Dockit las lee como si fuera la app de escritorio de Spotify: va contra sus condiciones, puede dejar de andar sin aviso y podría traerte problemas con la cuenta. Autorizalo con la misma cuenta que conectaste arriba.'), SK.t('Conectar'), conectarMfy, true);
  }
  function quitarMfy() {
    SK.pc.confirmar(SK.t('¿Quitar Made For You?'), SK.t('Se borran de esta PC la autorización y las playlists guardadas. El permiso se quita del todo en tu cuenta de Spotify, en las aplicaciones conectadas.'), SK.t('Quitar'), function () {
      SK.lx('POST', '/api/mfy/logout', null, function (s) { if (s === 200) SK.pc.avisar(SK.t('Made For You se quitó')); leer(); });
    });
  }
  function conectarMfy() {
    window.open('/api/mfy/login', '_blank', 'noopener');
    clearInterval(mirandoMf);
    var n = 0;
    mirandoMf = setInterval(function () {
      if (++n > 150) return clearInterval(mirandoMf);
      SK.lx('GET', '/api/mfy/estado', null, function (s, d) {
        if (s !== 200 || !d) return;
        MF = d; pintar();
        if (d.conectado) { clearInterval(mirandoMf); SK.pc.avisar(SK.t('Made For You quedó conectado')); }
      });
    }, 2000);
  }

  // Discord, opcional: cada usuario crea su propia app, porque Discord solo le permite esto al dueño.
  var REDIRECT_DC = 'http://127.0.0.1';
  function discord(t) {
    var k = DC && DC.state, listo = k === 'ready', espera = !DC || k === 'connecting' || k === 'not_configured', f, g, li, id, sec;
    if (!C.discord) {
      f = cabeza(t, 'discord', 'Discord', SK.t('Micrófono, sonido, salir del canal y soundboard.'));
      botonGuia(f, 'discord');
    } else {
      f = listo ? cabeza(t, 'discord', 'Discord', DC.user ? SK.t('Conectado como {0}', DC.user) : SK.t('Conectado'), 'bien') :
        espera ? cabeza(t, 'discord', 'Discord', SK.t('Conectando…')) :
        k === 'discord_closed' ? cabeza(t, 'discord', 'Discord', SK.t('Discord está cerrado. Abrilo en la PC y se conecta solo.')) :
        k === 'authorizing' ? cabeza(t, 'discord', 'Discord', SK.t('Aceptá el aviso que aparece en Discord.'), 'ojo') :
        k === 'needs_auth' ? cabeza(t, 'discord', 'Discord', SK.t('Falta autorizarlo en Discord'), 'ojo', DC.detail) : cabeza(t, 'discord', 'Discord', SK.t('No se pudo conectar'), 'ojo', DC.detail);
      if (/^(needs_auth|auth_error|scope_error)$/.test(k)) clave(f.appendChild(boton('boton principal', SK.t('Autorizar'), autorizarDc)), 'autorizar-dc');
      masOpciones(f, 'discord', 'Discord');
    }
    if (guia === 'discord' && !fijo('discord')) {
      g = pasos(t);
      li = g.paso(SK.t('Entrá a '));
      enlace(li, 'discord.com/developers/applications', 'https://discord.com/developers/applications');
      li.appendChild(document.createTextNode(SK.t(' con la misma cuenta que usás en la PC y creá una app («New Application»).')));
      direccion(g.paso(SK.t('En «OAuth2», agregá esta dirección en «Redirects» y guardá los cambios:')), 'copiar-dc', REDIRECT_DC);
      li = g.paso(SK.t('Ahí mismo copiá el Client ID y el Client Secret («Reset Secret» lo muestra) y pegalos acá:')).appendChild(SK.el('div', 'tj-campos'));
      id = clave(li.appendChild(campo('Client ID', C.discord && C.discord.clientId)), 'dc-id');
      id.maxLength = 24;
      sec = clave(li.appendChild(campo('Client Secret', '')), 'dc-clave');
      sec.type = 'password'; sec.autocomplete = 'new-password'; sec.maxLength = 128;
      pieGuia(g, 'discord', SK.t('El Client Secret queda guardado solo en esta PC. No se lo pases a nadie.'), SK.t('Guardar y autorizar'), !!C.discord, function () {
        if (!id.value.trim() || !sec.value.trim()) return SK.pc.avisar(SK.t('Pegá el Client ID y el Client Secret de tu app de Discord'));
        guardar({ discord: { clientId: id.value.trim(), clientSecret: sec.value.trim() } }, function () { DC = null; verGuia('discord'); autorizarDc(); });
      });
    }
    if (abierta !== 'discord' || !C.discord) return;
    fila(t, SK.t('Dónde están los controles'), SK.t('Tocá el acceso de Discord en Inicio, con Discord abierto.'));
    if (fijo('discord')) { fila(t, SK.t('Tu app de Discord'), SK.t('Lo fija el entorno ({0}).', 'DISCORD_CLIENT_ID')); return; }
    clave(fila(t, SK.t('Tu app de Discord'), SK.t('El Client ID y el Client Secret con los que se conecta Dockit.')).appendChild(boton('boton', SK.t('Cambiar'), function () { if (guia !== 'discord') verGuia('discord'); })), 'cambiar-dc');
    clave(fila(t, SK.t('Quitar Discord'), SK.t('Se borran de esta PC los datos de tu app y la autorización.')).appendChild(boton('boton peligro', SK.t('Quitar'), function () {
      SK.pc.confirmar(SK.t('¿Quitar Discord?'), SK.t('Se borran de esta PC los datos de tu app y la autorización. La app sigue en tu cuenta de Discord.'), SK.t('Quitar'), function () {
        guardar({ discord: null }, function () { abierta = guia = ''; repintar(); SK.pc.avisar(SK.t('Discord se quitó')); });
      });
    })), 'quitar-dc');
  }
  // Claude Code (server/modules/claude): lo que se lee y lo que se puede responder desde los dispositivos. Permisos, Avisos y Pedirle que
  // siga agregan a Dockit en su settings.json: se pregunta al prender el primero, y al apagar el último se saca.
  function claude(t) {
    var o = CL.opciones, f = cabeza(t, 'claude', 'Claude Code', CL.chats === 1 ? SK.t('En esta PC · 1 chat abierto') : SK.t('En esta PC · {0} chats abiertos', CL.chats)), g;
    f.querySelector('.tj-logo').innerHTML = '<svg width="32" height="24" viewBox="0 2.5 24 18" shape-rendering="crispEdges"><path fill="#d97757" d="M3 4.5h18v12H3zM0 10.5h3v3H0zM21 10.5h3v3h-3zM4.5 16h1.5v3.5H4.5zM7.5 16H9v3.5H7.5zM15 16h1.5v3.5H15zM18 16h1.5v3.5H18z"/><path fill="#1a1816" d="M6 7.5h1.5v3H6zM16.5 7.5H18v3h-1.5z"/></svg>';
    function opcion(k, nombre, desc, engancha) {
      var x = fila(t, nombre, desc), p = x.querySelector('p');
      p.id = 'cfg-desc-claude-' + k;
      llave(x, 'claude-' + k, nombre, o[k], false, function () {
        var c = {};
        c[k] = !o[k];
        if (engancha && !o[k] && !o.permisos && !o.avisos && !o.seguir) return agregar(function () { cambiarClaude(c); });
        cambiarClaude(c);
      }).setAttribute('aria-describedby', p.id);
      return x;
    }
    fila(t, SK.t('Estado de los chats'), SK.t('Siempre, con el widget puesto. No lee las conversaciones.'));
    opcion('detalle', SK.t('Detalle y uso'), SK.t('Lee en esta PC las conversaciones de Claude Code: tareas, contexto, lo último que dijo y tokens. Solo sale hacia tus dispositivos.'));
    // Se pregunta antes: abre el programa de Claude Code. Va en el widget de Uso, que necesita el detalle.
    f = fila(t, SK.t('Lo que te queda del plan'), SK.t('Muestra en el widget de Uso cuánto queda del ciclo de 5 horas y de la semana. Con los planes Pro, Max y Ultra.') + (o.detalle ? '' : ' ' + SK.t('Necesita «Detalle y uso».')));
    f.querySelector('p').id = 'cfg-desc-claude-plan';
    llave(f, 'claude-plan', SK.t('Lo que te queda del plan'), o.plan && o.detalle, !o.detalle, function () {
      if (o.plan) return cambiarClaude({ plan: false });
      SK.pc.confirmar(SK.t('Mostrar lo que te queda del plan'), SK.t('Dockit se lo va a preguntar a Claude Code en esta PC, cada 5 minutos y solo con el widget de Uso a la vista. No manda mensajes ni gasta tu plan. Guarda nada más que los porcentajes y la hora en que se renuevan.'), SK.t('Mostrar'), function () { cambiarClaude({ plan: true }); }, true);
    }).setAttribute('aria-describedby', 'cfg-desc-claude-plan');
    opcion('permisos', SK.t('Permisos desde el dispositivo'), SK.t('Permitir o rechazar lo que pide Claude. Por WiFi, solo en los dispositivos que elijas en Dispositivos.'), true);
    opcion('avisos', SK.t('Avisos'), SK.t('Cuando pide permiso, termina o falla, en cualquier pantalla.'), true);
    opcion('seguir', SK.t('Pedirle que siga'), SK.t('Al terminar, Claude espera unos segundos por si elegís una de estas instrucciones en el dispositivo: seguí con lo que falta, corré las pruebas o hacé el commit.'), true);
    if (!o.seguir) return;
    g = fila(t, SK.t('Cuánto espera'), SK.t('Solo con el widget a la vista. Mientras tanto, en la PC figura como trabajando.')).appendChild(SK.el('div', 'chips'));
    [15, 30, 60].forEach(function (n) {
      var c = clave(g.appendChild(boton('chip', SK.t('{0} s', n), function () { if (n !== o.espera) cambiarClaude({ espera: n }); })), 'espera-' + n);
      c.setAttribute('aria-pressed', n === o.espera ? 'true' : 'false');
    });
  }
  function agregar(si) {
    var x = SK.el('div', 'tj-cambio');
    ['settings.json', '+ "hooks": {'].concat(CL.eventos.map(function (e, n) { return '+   "' + e + '": [ Dockit ]' + (n < CL.eventos.length - 1 ? ',' : ''); }), '+ }').forEach(function (l, n) { x.appendChild(SK.texto('div', n ? 'mas' : '', l)); });
    SK.pc.confirmar(SK.t('Agregar Dockit a Claude Code'), SK.t('Dockit va a sumar sus avisos a la configuración de Claude Code. Lo que ya tengas ahí queda igual, y al apagar esta opción se sacan.'), SK.t('Agregar'), si, true, null, x);
  }
  function cambiarClaude(c) {
    SK.lx('POST', '/api/claude/opciones', c, function (s, d) {
      if (s === 200 && d) { CL = d; if (C) { C = JSON.parse(JSON.stringify(C)); C.claude = d.opciones; } } else SK.pc.avisar(motivo(s, d, SK.t('No se pudo guardar el cambio')));
      repintar();
    });
  }
  // Discord muestra su aviso en la PC; se mira cada segundo hasta que se resuelva (como mucho, 2 minutos).
  function autorizarDc() {
    SK.lx('POST', '/api/discord/connect', null, function (s, d) {
      if (s !== 202 || !d) return SK.pc.avisar(motivo(s, d, SK.t('No se pudo pedir la autorización')));
      var n = 0;
      clearInterval(mirandoDc);
      mirandoDc = setInterval(function () {
        leerDiscord();
        if (++n > 125 || (n > 2 && DC && !/^(authorizing|connecting|needs_auth)$/.test(DC.state))) clearInterval(mirandoDc);
      }, 1000);
    });
  }
  function copiar(t, cb) {
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(function () { cb(true); }, function () { cb(false); });
    else cb(false);
  }
  function seleccionar(el) { var r = document.createRange(); r.selectNodeContents(el); var s = getSelection(); s.removeAllRanges(); s.addRange(r); }

  function integraciones(b) {
    var t;
    b.appendChild(SK.texto('h3', '', SK.t('Funciones de la PC')));
    b.appendChild(SK.texto('p', 'nota', SK.t('Lo que tus dispositivos pueden ver y manejar de Windows.')));
    t = b.appendChild(SK.el('div', 'tarjeta'));
    INTEGRACIONES.forEach(function (x) {
      var on = C[x[0]], falta = x[0] === 'temperaturas' && on && I && I.sensores, f, p;
      f = fila(t, x[1], fijo(x[0]) ? SK.t('Apagado por el entorno ({0}=off).', x[3]) : falta ? (falta === 'actualizar' ? SK.t('Hay una versión nueva del servicio de sensores.') : SK.t('Falta instalar el servicio de sensores.')) : x[2]);
      f.insertBefore(SK.el('span', 'org-ico', SK.icono(x[4], 20)), f.firstChild);
      p = f.querySelector('p');
      p.id = 'cfg-desc-' + x[0];
      if (x[0] === 'notificaciones' && on) {
        p.appendChild(document.createTextNode(' '));
        clave(p.appendChild(boton('tj-enlace', SK.t('Elegir cuánto se ve'), irAvisos)), 'ir-avisos');
      }
      // El servicio de sensores se instala aparte porque pide administrador.
      if (falta) clave(f.appendChild(boton('boton principal', falta === 'actualizar' ? SK.t('Actualizar') : SK.t('Instalar'), function () {
        SK.pc.confirmar(SK.t('¿Instalar el servicio de temperaturas?'), SK.t('Windows va a pedir permiso de administrador. Se instalan el servicio de sensores de Dockit, que corre como administrador, y PawnIO, el controlador que lee las temperaturas.'), SK.t('Instalar'), function () { pedir('sensores', null, SK.t('No se pudo abrir el instalador')); }, true);
      })), 'sensores');
      llave(f, x[0], x[1], on, fijo(x[0]), function () { var o = {}; o[x[0]] = !on; guardar(o); }).setAttribute('aria-describedby', p.id);
    });
  }
  // Los avisos se eligen en General.
  function irAvisos() {
    location.replace('#general');
    setTimeout(function () { var c = document.querySelector('[data-clave^="avisos-"][aria-pressed="true"]'); if (c) { c.scrollIntoView({ block: 'center' }); c.focus(); } }, 0);
  }
  // El interruptor de la guía (§4, 52 × 32), el mismo que SK.interruptor en la tablet.
  function llave(f, id, nombre, on, bloqueado, alTocar) {
    var k = clave(f.appendChild(boton('interruptor', '', alTocar)), 'int-' + id);
    k.appendChild(SK.el('i'));
    k.setAttribute('role', 'switch');
    k.setAttribute('aria-checked', on ? 'true' : 'false');
    k.setAttribute('aria-label', nombre);
    k.disabled = bloqueado;
    return k;
  }
  // Una fila suelta con su interruptor.
  function interruptor(b, id, nombre, desc, on, bloqueado, alTocar) {
    var r = b.appendChild(SK.el('div', 'cfg-fila')), t = r.appendChild(SK.el('div', 'cfg-nombre')), d;
    t.appendChild(SK.texto('b', '', nombre));
    d = t.appendChild(SK.texto('span', '', desc));
    d.id = 'cfg-desc-' + id;
    llave(r, id, nombre, on, bloqueado, alTocar).setAttribute('aria-describedby', d.id);
    return r;
  }

  leer();
  setInterval(function () { if (!document.hidden) leer(); }, 5000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) leer(); });
})();
