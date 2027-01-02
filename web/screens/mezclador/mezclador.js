// Mezclador (frames 07 y 08): diálogo con Master y una barra por app con audio, silenciar y salida de audio.
// Sondeo cada 2 s que se frena con el dedo sobre una barra,
// envío del volumen con un solo pedido en vuelo y como mucho uno cada 100 ms (el final sale enseguida), y 1,5 s
// sin pisar con datos del sondeo una barra recién movida. Las favoritas (se eligen en la PC) se muestran siempre.
// El ancho depende de la cantidad de canales: 140 px por canal; con más de 7, la fila se desplaza de costado.
(function () {
  'use strict';
  var SK = window.SK, E = SK.estado;
  var CANAL = 140, PAD = 72, MIN = 562, MAX_CANALES = 7;
  if (SK.movil) { CANAL = 92; PAD = 32; MIN = 480; }   // el máximo es el ancho libre de la pantalla
  var FIJAS = ['spotify', 'discord', 'steam', 'valorant'];   // van primero si están sonando
  var MONITOR = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>';
  var FLECHA = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

  var M = null;   // estado mientras el diálogo está abierto

  function grupoDe(k) {
    var i;
    k = String(k || '').toLowerCase();
    for (i = 0; i < FIJAS.length; i++) if (k === FIJAS[i] || k.indexOf(FIJAS[i]) >= 0) return i;
    return -1;
  }
  function porNombre(a, b) { var x = a.nombre.toLowerCase(), y = b.nombre.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; }

  // Canales: Master, Spotify/Discord/Steam/Valorant si suenan (una sesión por app, la de más
  // volumen), las favoritas (siempre; las que no suenan al final) y el resto que suena, por nombre.
  function canales(d) {
    var ses = d.sessions || [], por = {}, usadas = {}, fijas = [], otras = [], favs = [], mudas = [], mejor = {}, i, x, c, g;
    for (i = 0; i < ses.length; i++) por[ses[i].key] = ses[i];
    function canal(x, clave) {
      return { clave: clave, nombre: SK.nombreApp(clave, x && x.name), volumen: x ? x.volume : 0, mudo: !!(x && x.muted), falta: !x };
    }
    for (i = 0; i < ses.length; i++) {
      x = ses[i];
      g = grupoDe(x.key);
      if (!x.active || g < 0) continue;
      if (!mejor[g] || x.volume > mejor[g].volume) mejor[g] = x;
    }
    for (g = 0; g < FIJAS.length; g++) if (mejor[g]) { fijas.push(canal(mejor[g], mejor[g].key)); usadas[mejor[g].key] = 1; }
    for (i = 0; i < ses.length; i++) if (grupoDe(ses[i].key) >= 0) usadas[ses[i].key] = usadas[ses[i].key] || 2;   // las demás sesiones de esas apps no van aparte
    for (i = 0; i < M.favs.length; i++) {
      if (usadas[M.favs[i]] === 1) continue;
      c = canal(por[M.favs[i]], M.favs[i]);   // presente aunque no suene: se puede ajustar
      (c.falta ? mudas : favs).push(c);
      usadas[M.favs[i]] = 1;
    }
    for (i = 0; i < ses.length; i++) {
      x = ses[i];
      if (usadas[x.key] || !x.active) continue;
      usadas[x.key] = 1;
      otras.push(canal(x, x.key));
    }
    otras.sort(porNombre);
    c = { clave: '\u0000master', master: true, nombre: 'Master', falta: !d.master, volumen: d.master ? d.master.volume : 0, mudo: !!(d.master && d.master.muted) };
    return [c].concat(fijas, favs, mudas, otras);
  }

  SK.mezclador = { abrir: abrir };

  function abrir(alCerrar) {
    var cab = SK.el('div', 'mx-cab'), cuerpo = SK.el('div', 'mx-cuerpo');
    M = { favs: [], firma: null, filas: {}, t: 0, dedo: 0, movida: {}, env: {}, salidas: null, menu: null, gen: 0 };
    M.salida = cab.appendChild(SK.el('button', 'btn mx-salida', MONITOR + '<span>' + SK.t('Salida de audio') + '</span>' + FLECHA));
    M.salidaTx = M.salida.children[1];
    M.salida.setAttribute('aria-label', SK.t('Cambiar salida de audio'));
    M.salida.setAttribute('aria-haspopup', 'listbox');
    M.salida.setAttribute('aria-expanded', 'false');
    M.salida.addEventListener('click', alternarMenu);
    M.fila = cuerpo.appendChild(SK.el('div', 'mx-canales'));
    M.aviso = cuerpo.appendChild(SK.el('div', 'mx-aviso oculto'));
    M.nota = cuerpo.appendChild(SK.el('div', 'mx-nota'));
    M.d = SK.dialogo({ titulo: SK.t('Mezclador'), ancho: MIN, clase: 'mezclador', cab: cab, cuerpo: cuerpo, alCerrar: function () { cerrar(); if (alCerrar) alCerrar(); } });
    M.d.el.querySelector('.dialogo-cab > .btn-icono').setAttribute('aria-label', SK.t('Cerrar mezclador'));
    // El menú se cierra al apoyar el dedo fuera de él (antes de que una barra se quede con el toque) y con Escape.
    function fuera(e) { if (M && M.menu && !M.menu.contains(e.target) && !M.salida.contains(e.target)) cerrarMenu(); }
    M.d.el.addEventListener('touchstart', fuera, { capture: true, passive: true });
    M.d.el.addEventListener('mousedown', fuera, true);
    M.d.el.addEventListener('keydown', function (e) { if (e.key === 'Escape' && M && M.menu) { e.stopPropagation(); cerrarMenu(); M.salida.focus(); } });
    // Mientras el dedo está sobre una barra no se consulta ni se redibuja nada.
    M.fila.addEventListener('touchstart', function (e) { if (enBarra(e.target)) M.dedo = 1; }, { passive: true });
    M.fila.addEventListener('mousedown', function (e) { if (enBarra(e.target)) M.dedo = 1; });
    var este = M;
    SK.despues(function () {
      if (M !== este) return;   // se cerró enseguida
      M.espera = setTimeout(function () { if (M === este) aviso(SK.t('Cargando…')); }, 300);   // si hacía rato que no se usaba, la PC lo abre recién ahora
      sondear();
      SK.lx('GET', '/api/settings', null, function (s, d) {
        if (!M || s !== 200 || !d || !d.favorites) return;
        M.favs = d.favorites;
        if (M.ultimo) pintar(200, M.ultimo);
      });
      salidas();
    });
  }
  function cerrar() { if (!M) return; clearTimeout(M.t); clearTimeout(M.espera); M = null; }
  function enBarra(t) { while (t && t !== document) { if (t.classList && t.classList.contains('desl')) return true; t = t.parentNode; } return false; }
  function soltar(e) { if (M && !(e.touches && e.touches.length)) M.dedo = 0; }
  document.addEventListener('touchend', soltar, true);
  document.addEventListener('touchcancel', soltar, true);
  document.addEventListener('mouseup', soltar, true);

  function sondear() {
    if (!M) return;
    clearTimeout(M.t);
    if (M.dedo) { M.t = setTimeout(sondear, 500); return; }
    if (document.hidden) { M.t = setTimeout(sondear, 2000); return; }
    var gen = M.gen;
    SK.lx('GET', '/api/mixer', null, function (s, d) {
      if (!M) return;
      if (gen !== M.gen) { clearTimeout(M.t); M.t = setTimeout(sondear, 300); return; }   // salió antes de un cambio: trae lo viejo
      M.ultimo = s === 200 ? d : null;
      pintar(s, d);
      clearTimeout(M.t);
      M.t = setTimeout(sondear, 2000);
    });
  }

  function nota(txt) { if (M.nota.textContent !== txt) M.nota.textContent = txt; }
  function aviso(txt) {
    nota('');
    M.aviso.textContent = txt;
    M.aviso.classList.remove('oculto');
    M.fila.classList.add('oculto');
    M.firma = null;
    medir(0);
  }
  SK.on('formato', function () { if (M && M.n != null) medir(M.n); });
  function medir(n) {
    M.n = n;
    var max = SK.movil ? SK.raiz().offsetWidth - 80 : PAD + CANAL * MAX_CANALES, ancho = SK.limitar(PAD + CANAL * n, MIN, max), libre = max - PAD;
    // Celular: si no entran todos, el último queda por la mitad (se ve que hay más al costado).
    if (SK.movil) M.fila.style.setProperty('--canal', (PAD + CANAL * n > max ? libre / (Math.floor(libre / CANAL - 0.5) + 0.5) : CANAL) + 'px');
    M.fila.classList.toggle('desplaza', PAD + CANAL * n > max);
    if (M.d.el.style.width !== ancho + 'px') { M.d.el.style.width = ancho + 'px'; M.d.centrar(); }
  }

  function pintar(s, d) {
    var l, firma, i;
    if (M.dedo) return;
    clearTimeout(M.espera);
    if (s !== 200 || !d) return aviso(s === 0 ? SK.msg(0) : SK.t('No se pudo leer el mezclador de Windows') + (d && d.detail ? ': ' + d.detail : ''));
    // Apagado en la PC: tampoco hay salidas para elegir. Al volver a prenderlo, se piden de nuevo.
    if (d.supported === false && !M.apagado) { M.apagado = true; cerrarMenu(); M.salida.classList.add('oculto'); }
    else if (d.supported !== false && M.apagado) { M.apagado = false; M.salida.classList.remove('oculto'); salidas(); }
    if (d.supported === false) return aviso(d.reason || SK.t('El mezclador solo funciona en Windows.'));
    M.aviso.classList.add('oculto');
    M.fila.classList.remove('oculto');
    l = canales(d);
    nota((d.warnings || []).concat(l.some(function (c) { return !c.master && !c.falta; }) ? [] : [SK.t('No hay aplicaciones reproduciendo audio')]).join(' · '));
    firma = l.map(function (c) { return c.clave + (c.falta ? '?' : ''); }).join('|');
    if (firma !== M.firma) {
      M.firma = firma;
      M.fila.textContent = '';
      M.filas = {};
      l.forEach(function (c) { M.filas[c.clave] = crearCanal(c); M.fila.appendChild(M.filas[c.clave].el); });
      medir(l.length);
    }
    for (i = 0; i < l.length; i++) actualizar(M.filas[l[i].clave], l[i]);
  }

  function crearCanal(c) {
    var f = { el: SK.el('div', 'mx-canal'), c: c }, ico;
    f.valor = f.el.appendChild(SK.el('div', 'mx-valor'));
    if (c.master) ico = SK.icono('volumen', 28);
    else ico = SK.iconoApp(c.clave, 28) || '<span class="mx-inicial">' + SK.esc(c.nombre.charAt(0).toUpperCase()) + '</span>';
    f.desl = SK.deslizador({ vertical: true, icono: ico, diferir: true, valor: valorDe(c),
      etiqueta: c.master ? SK.t('Volumen general de Windows') : SK.t('Volumen de {0}', c.nombre),
      alCambiar: function (v, final) { mover(f, v, final); } });
    f.el.appendChild(f.desl.el);
    f.el.appendChild(SK.texto('div', 'mx-nombre', c.nombre)).title = c.nombre;
    f.mudo = f.el.appendChild(SK.el('button', 'btn mx-mudo'));
    f.mudo.addEventListener('click', function () { silenciar(f); });
    return f;
  }
  function actualizar(f, c) {
    var txt, lb;
    f.c = c;
    f.desl.poner(valorDe(c));
    f.desl.activar(!c.falta);
    f.desl.silenciar(c.mudo);
    txt = c.falta ? SK.t('Sin audio') : c.mudo ? SK.t('Silenciado') : f.desl.valor() + '%';
    if (f.valor.textContent !== txt) f.valor.textContent = txt;
    f.valor.className = 'mx-valor' + (c.falta ? ' apagado' : c.mudo ? ' mudo' : '');
    lb = SK.t(c.mudo ? 'Activar sonido de {0}' : 'Silenciar {0}', c.master ? 'Master' : c.nombre);
    if (f.mudo.getAttribute('aria-label') !== lb) {
      f.mudo.setAttribute('aria-label', lb);
      f.mudo.innerHTML = SK.icono(c.mudo ? 'silenciado' : 'volumen', 22);
    }
    f.mudo.classList.toggle('activo', c.mudo);
    f.mudo.disabled = !!c.falta;
  }

  // Valor a mostrar: el que mandó el dedo durante 1,5 s después de moverla (el sondeo puede traer el anterior).
  function valorDe(c) {
    var m = M.movida[c.clave];
    if (c.falta) return 0;
    return m && Date.now() - m.t < 1500 ? m.v : c.volumen;
  }

  // ---------- Cambios ----------
  function claveServidor(c) { return c.master ? 'master' : c.clave; }
  function error(s, d) { return s === 404 ? SK.t('La aplicación ya no está reproduciendo audio') : s === 0 ? SK.msg(0) : SK.t('No se pudo cambiar el volumen') + (d && d.detail ? ': ' + d.detail : ''); }
  function mover(f, v, final) {
    var c = f.c, o;
    if (!M || c.falta) return;
    M.movida[c.clave] = { t: Date.now(), v: v };
    M.gen++;
    if (!c.mudo) f.valor.textContent = v + '%';
    o = M.env[c.clave] || (M.env[c.clave] = { vuelo: 0, hay: 0, v: 0, t: 0, w: 0, avisado: 0 });
    o.v = v; o.hay = 1;
    if (final) { o.t = 0; clearTimeout(o.w); o.w = 0; o.fin = 1; }
    if (!o.vuelo && !o.w) enviar(o, claveServidor(c));
    if (final) { clearTimeout(M.t); M.t = setTimeout(sondear, 300); }
  }
  // Último valor gana; un pedido en vuelo por canal y uno cada 100 ms como mucho.
  function enviar(o, clave) {
    var espera = o.t + 100 - Date.now();
    if (espera > 0) { o.w = setTimeout(function () { o.w = 0; enviar(o, clave); }, espera); return; }
    if (!o.hay) return;
    var fin = o.fin;
    o.hay = 0; o.fin = 0; o.vuelo = 1; o.t = Date.now();
    SK.lx('POST', '/api/mixer/volume', { key: clave, volume: o.v }, function (s, d) {
      o.vuelo = 0;
      if (M) M.gen++;
      if (s !== 200 && !o.avisado) { o.avisado = 1; SK.toast(error(s, d)); }   // un aviso por gesto
      if (fin) o.avisado = 0;
      if (o.hay) enviar(o, clave);
    });
  }
  function silenciar(f) {
    var c = f.c;
    if (c.falta) return;
    c.mudo = !c.mudo;
    M.gen++;
    actualizar(f, c);
    SK.lx('POST', '/api/mixer/mute', { key: claveServidor(c), mute: c.mudo }, function (s, d) {
      if (s !== 200) SK.toast(error(s, d));
      if (M) { M.gen++; clearTimeout(M.t); M.t = setTimeout(sondear, 300); }
    });
  }

  // ---------- Salida de audio ----------
  function salidas() {
    SK.lx('GET', '/api/mixer/devices', null, function (s, d) {
      var i, n = '';
      if (!M) return;
      M.salidas = s === 200 && d && d.devices ? d.devices : [];
      for (i = 0; i < M.salidas.length; i++) if (M.salidas[i].default) n = M.salidas[i].name;
      M.salidaTx.textContent = n || SK.t('Salida de audio');
      M.salida.title = n || (s === 200 ? '' : SK.t('No se pudieron leer las salidas de audio'));
      M.salida.disabled = M.salidas.length < 2;
    });
  }
  function cerrarMenu() {
    if (!M || !M.menu) return;
    M.menu.parentNode.removeChild(M.menu);
    M.menu = null;
    M.salida.setAttribute('aria-expanded', 'false');
  }
  // Lista dentro del mismo diálogo (nunca dos ventanas a la vez), colgando del botón.
  function alternarMenu() {
    var l, r, b;
    if (M.menu) return cerrarMenu();
    if (!M.salidas || !M.salidas.length) return;
    l = SK.el('div', 'mx-menu');
    l.setAttribute('role', 'listbox');
    l.setAttribute('aria-label', SK.t('Salida de audio'));
    M.salidas.forEach(function (x) {
      var o = SK.el('button', 'btn mx-opcion' + (x.default ? ' elegida' : ''), (x.default ? SK.icono('tilde', 20) : '<i></i>') + '<span>' + SK.esc(x.name) + '</span>');
      o.setAttribute('role', 'option');
      o.setAttribute('aria-selected', x.default ? 'true' : 'false');
      o.addEventListener('click', function () { elegirSalida(x); });
      l.appendChild(o);
    });
    r = SK.rectEnApp(M.salida);
    b = SK.rectEnApp(M.d.el);
    l.style.left = (r.left - b.left) + 'px';
    l.style.maxWidth = (b.width - (r.left - b.left) - 24) + 'px';
    l.style.top = (r.top - b.top + r.height + 6) + 'px';
    M.d.el.appendChild(l);
    M.menu = l;
    M.salida.setAttribute('aria-expanded', 'true');
  }
  function elegirSalida(x) {
    cerrarMenu();
    if (x.default) return;
    SK.lx('POST', '/api/mixer/default', { id: x.id }, function (s, d) {
      if (s === 200) SK.toast(SK.t('Salida: {0}', x.name));
      else SK.toast(s === 0 ? SK.msg(0) : SK.t('No se pudo cambiar la salida') + (d && d.detail ? ': ' + d.detail : ''));
      if (M) { salidas(); clearTimeout(M.t); M.t = setTimeout(sondear, 300); }
    });
  }
})();
