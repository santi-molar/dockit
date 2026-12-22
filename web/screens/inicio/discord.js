// Widget de Discord en Inicio (frame 02): canal, micrófono, ensordecer, salir del canal y soundboard.
// El estado SIEMPRE viene del servidor (Discord RPC), sin cambios optimistas; una sola consulta a la vez; los sonidos se piden una vez por canal; un sonido que Discord descarta se
// quita sin avisar; activar el micrófono con el sonido apagado también lo restablece (como en Discord).
// Es opcional: se configura en /pc. Se abre al tocar el acceso de Discord con Discord abierto (si no se
// sacó de Inicio) y se cierra con su ✕ o al cerrar Discord.
// En la tablet puede estar fijo (GUIA-ESTILO.md §13): se ve siempre, y con Discord cerrado ofrece abrirlo.
// Solo se consulta con Inicio a la vista: cada 1,2 s con el widget, cada 8 s sin él y cada minuto si no está configurado.
(function () {
  'use strict';
  var SK = window.SK;
  var D = { t: 0, cb: null, st: null, fallos: 0, ocupado: 0, sonando: 0, con: 0, hay: 0, sk: null, skErr: 0, el: null, pedido: 0, pedidoT: 0 };   // pedido: se tocó el acceso de Discord con Discord abierto
  var RAPIDA = 1200, LENTA = 8000, SIN_USO = 60000;
  var COLORES = ['azul', 'rosa', 'verde', 'amarillo', 'lavanda'];
  var COLGAR = '<svg width="30" height="20" viewBox="2 7 20 10" aria-hidden="true"><path d="M3.2 14.6c-.5-.5-.6-1.3-.1-1.9C5.6 10 8.7 8.6 12 8.6s6.4 1.4 8.9 4.1c.5.6.4 1.4-.1 1.9l-1.6 1.5c-.5.5-1.3.5-1.8.1l-1.7-1.3c-.4-.3-.6-.8-.5-1.3l.3-1.6c-2.3-.8-4.7-.8-7 0l.3 1.6c.1.5-.1 1-.5 1.3l-1.7 1.3c-.5.4-1.3.4-1.8-.1z" fill="currentColor"/></svg>';
  var MSG = {
    connecting: SK.t('Conectando con Discord…'),
    needs_auth: SK.t('Falta autorizar a Dockit en Discord.'),
    authorizing: SK.t('Aceptá el aviso de autorización en Discord (en la PC).'),
    scope_error: SK.t('Discord no concedió los permisos de voz que hacen falta.'),
    auth_error: SK.t('Discord rechazó la autorización.'),
    error: SK.t('No se pudo comunicar con Discord.'),
    sin_pc: SK.t('Sin conexión con la PC'),
    discord_closed: SK.t('Cerrado en la PC'),
    not_configured: SK.t('Falta configurar Discord en la PC.')
  };

  function boton(clase, etiqueta, fn) {
    var b = SK.el('button', 'btn dc-btn ' + clase);
    b.setAttribute('aria-label', etiqueta);
    b.addEventListener('click', fn);
    return b;
  }
  function crear() {
    var w = SK.el('div', 'tarjeta dc'), cab, tx;
    w.setAttribute('role', 'group');
    w.setAttribute('aria-label', 'Discord');
    cab = w.appendChild(SK.el('div', 'dc-cab'));
    cab.appendChild(SK.el('span', 'dc-logo', '<img src="assets/logos/discord.svg" alt="">'));
    tx = cab.appendChild(SK.el('div', 'dc-textos'));
    tx.appendChild(SK.texto('div', 'dc-titulo', 'Discord'));
    D.sub = tx.appendChild(SK.el('div', 'dc-sub recorte'));
    D.mic = cab.appendChild(boton('', SK.t('Silenciar micrófono'), function () { var s = D.st; if (s) enviar(s.deaf ? { mute: false, deaf: false } : { mute: !s.mute }); }));
    D.sordo = cab.appendChild(boton('', SK.t('Ensordecer'), function () { var s = D.st; if (s) enviar({ deaf: !s.deaf }); }));
    D.salir = cab.appendChild(boton('dc-salir', SK.t('Desconectarse del canal de voz'), salir));
    D.salir.innerHTML = COLGAR;
    D.accion = cab.appendChild(SK.boton({ texto: SK.t('Autorizar'), tipo: 'tonal', chico: true, cierra: false, accion: function () { if (D.hay) autorizar(); else SK.accesoDiscord(true); } }));
    D.cerrar = cab.appendChild(boton('dc-cerrar', SK.t('Cerrar el widget de Discord'), function () { D.pedido = 0; mostrar(); }));
    D.cerrar.innerHTML = SK.icono('cerrar', 20);
    D.grilla = w.appendChild(SK.el('div', 'dc-sonidos'));
    D.grilla.setAttribute('role', 'list');
    D.grilla.setAttribute('aria-label', 'Soundboard');
    D.nota = w.appendChild(SK.el('p', 'dc-nota'));
    D.el = w;
  }

  // ---------- estado ----------
  function pintar() {
    var d = D.hay ? D.st : D.fallos > 1 ? { state: 'sin_pc' } : !D.st ? { state: 'connecting' } : D.st.state === 'not_configured' ? D.st : { state: 'discord_closed' };   // fijo, con Discord cerrado
    var listo = d && d.state === 'ready', ocupado, txt;
    if (!D.el) crear();
    ocupado = !!(D.ocupado || (d && d.busy));
    if (listo) {
      D.sub.innerHTML = d.channel ? '<i class="dc-punto"></i>' + '<span class="recorte">' + SK.esc(SK.t('En llamada · {0}', d.channel.name)) + '</span>' : SK.esc(SK.t('Sin canal de voz'));
      icono(D.mic, d.mute ? 'microfono-no' : 'microfono', d.mute, d.mute ? SK.t('Activar micrófono') : SK.t('Silenciar micrófono'), ocupado);
      icono(D.sordo, d.deaf ? 'auriculares-no' : 'auriculares', d.deaf, d.deaf ? SK.t('Activar el sonido') : SK.t('Ensordecer'), ocupado);
      D.salir.classList.toggle('oculto', !d.channel);
      D.salir.disabled = ocupado;
    } else {
      txt = d ? MSG[d.state] || d.state : '';
      if (d && d.state === 'scope_error' && d.missing_scopes && d.missing_scopes.length) txt += ' ' + SK.t('Faltan: {0}.', d.missing_scopes.join(', '));
      else if (d && (d.state === 'auth_error' || d.state === 'error') && d.detail) txt += ' ' + d.detail;
      else if (d && d.state === 'authorizing' && d.detail) txt = d.detail;
      D.sub.textContent = txt;
    }
    D.mic.classList.toggle('oculto', !listo);
    D.sordo.classList.toggle('oculto', !listo);
    if (!listo) D.salir.classList.add('oculto');
    D.accion.classList.toggle('oculto', !d || (d.state === 'discord_closed' ? !SK.accesoDiscord() : SK.wifi || ['needs_auth', 'auth_error', 'scope_error'].indexOf(d.state) < 0));
    D.accion.textContent = d && d.state === 'needs_auth' ? SK.t('Autorizar') : d && d.state === 'discord_closed' ? SK.t('Abrir') : SK.t('Reintentar');
    D.el.classList.toggle('dc-espera', !listo);
  }
  function icono(b, ico, apagado, etiqueta, ocupado) {
    var h = SK.icono(ico, 24);
    if (b._h !== h) { b._h = h; b.innerHTML = h; }
    b.classList.toggle('apagado', !!apagado);
    b.setAttribute('aria-pressed', apagado ? 'true' : 'false');
    b.setAttribute('aria-label', etiqueta);
    b.disabled = ocupado;
  }
  // El widget no aparece solo: se abre al tocar el acceso de Discord con Discord abierto (SK.discord.abrir) y se
  // cierra con su ✕ o al cerrarse Discord. Con Discord cerrado o sin configurar, no hay widget. Con Discord cerrado
  // el servidor pasa un instante por "connecting" en cada reintento: recién cuenta la segunda vez seguida.
  // seguir(d) recibe un estado nuevo del servidor (solo desde consultar); mostrar() decide si se ve el widget.
  // El pedido se olvida cuando Discord pasa de abierto a cerrado, o si a los 15 s de tocar el acceso no apareció.
  function seguir(d) {
    var fuera = d.state === 'discord_closed' || d.state === 'not_configured', habia = D.hay;
    D.con = d.state === 'connecting' ? D.con + 1 : 0;
    if (!D.hay && D.con === 1) fuera = true;
    D.hay = fuera ? 0 : 1;
    if (habia && !D.hay) D.pedido = 0;
    if (!D.hay && D.pedido && Date.now() - D.pedidoT > 15000) D.pedido = 0;
    mostrar();
  }
  function quiere() { return SK.pref.widget('discord') && (D.pedido || SK.lugares.fijo('discord')); }
  function mostrar() {
    if (SK.lugares.fijo('discord') || (D.hay && quiere())) {
      pintar();
      if (!D.hay) { D.sk = null; sinSonidos(''); }
      SK.widgets.poner('discord', D.el, 'columna');
      if (D.hay) sonidos();   // sin esperar la próxima respuesta, que puede tardar 12 s
    }
    else { SK.widgets.quitar('discord'); D.sk = null; }
  }

  // ---------- soundboard ----------
  function visible() { return !!D.el && D.hay && quiere() && !!D.el.parentNode; }
  function nota(txt) { D.nota.textContent = txt; D.nota.classList.toggle('oculto', !txt); }
  function sinSonidos(txt) { D.grilla.textContent = ''; nota(txt); }
  function dibujarSonidos(l) {
    D.grilla.textContent = '';
    if (!l || !l.length) return nota(SK.t('Sin sonidos en este canal.'));
    nota('');
    l.forEach(function (s, i) {
      var n = String(s.name || SK.t('Sonido')), c = COLORES[i % COLORES.length], b;
      b = SK.el('button', 'btn dc-sonido');
      b.setAttribute('role', 'listitem');
      b.setAttribute('aria-label', SK.t('Reproducir el sonido {0}', n));
      b.innerHTML = '<span class="dc-sonido-ico" style="background:var(--' + c + ');color:var(--on-' + c + ')">' + SK.icono('volumen', 24) + '</span><span class="dc-sonido-nombre">' + SK.esc(n) + '</span>';
      b.addEventListener('click', function () { tocar(b, String(s.id)); });
      D.grilla.appendChild(b);
    });
  }
  function sonidos() {
    var d = D.st, k;
    if (!d || d.state !== 'ready') { D.sk = null; return sinSonidos(''); }
    if (!d.channel) { D.sk = null; return sinSonidos(d.channel_ready ? SK.t('Entrá a un canal de voz para ver los sonidos.') : ''); }
    k = d.channel.id || d.channel.guild + '|' + d.channel.name;
    if (D.sk === k && !(D.skErr && Date.now() - D.skErr > 15000)) return;   // con error, reintenta cada 15 s
    D.sk = k; D.skErr = 0;
    sinSonidos(SK.t('Cargando sonidos…'));
    SK.lx('GET', '/api/discord/soundboard', null, function (s, r) {
      if (D.sk !== k) return;   // cambió de canal mientras tanto
      if (s === 200 && r && r.sounds) return dibujarSonidos(r.sounds);
      if (s === 409 && r && r.error === 'no_channel') { D.skErr = 0; return sinSonidos(SK.t('Esta llamada no tiene soundboard.')); }
      D.skErr = Date.now();
      sinSonidos(SK.t('No se pudieron cargar los sonidos.'));
    });
  }
  function tocar(b, id) {
    if (D.sonando) return;
    D.sonando = 1;
    b.classList.add('sonando');
    SK.lx('POST', '/api/discord/soundboard', { id: id }, function (s, d) {
      D.sonando = 0;
      b.classList.remove('sonando');
      if (s === 200) return;
      // Discord no deja usar ese sonido en este canal: se quita sin avisar.
      if (s === 409 && d && d.error === 'sound_unusable') {
        if (b.parentNode) b.parentNode.removeChild(b);
        if (!D.grilla.children.length) nota(SK.t('Sin sonidos en este canal.'));
        return;
      }
      SK.toast(d && d.detail ? 'Discord: ' + d.detail : SK.msg(s));
    });
  }

  // ---------- acciones ----------
  function enviar(cuerpo) {
    if (D.ocupado || !D.st || D.st.state !== 'ready') return;
    D.ocupado = 1; pintar();
    SK.lx('POST', '/api/discord/voice', cuerpo, function (s, d) {
      D.ocupado = 0;
      if (s === 200 && d) { D.st = d; pintar(); }
      else { pintar(); SK.toast(d && d.detail ? 'Discord: ' + d.detail : SK.msg(s)); consultar(); }
    });
  }
  function salir() {
    if (D.ocupado || !D.st || !D.st.channel) return;
    D.ocupado = 1; pintar();
    SK.lx('POST', '/api/discord/leave', null, function (s, d) {
      D.ocupado = 0;
      if (s === 200 && d) { D.st = d; pintar(); sonidos(); return; }
      pintar();
      SK.toast(d && d.error === 'rpc_4006' || d && /permis|scope/i.test(d.detail || '') ? SK.t('Discord no dejó salir del canal: falta el permiso de voz') :
        d && d.detail ? 'Discord: ' + d.detail : SK.msg(s));
      consultar();
    });
  }
  function autorizar() {
    SK.lx('POST', '/api/discord/connect', null, function (s, d) {
      if ((s === 200 || s === 202) && d) { D.st = d; pintar(); }
      else SK.toast(d && d.reason ? d.reason : SK.msg(s));
      clearTimeout(D.t); D.t = setTimeout(consultar, 400);
    });
  }

  // ---------- consulta periódica: una sola a la vez ----------
  function activo() { return SK.widgets && SK.widgets.visible(); }
  function siguiente() {
    var k = D.st && D.st.state;
    clearTimeout(D.t); D.t = 0;
    if (activo()) D.t = setTimeout(consultar, D.pedido && !D.hay ? 700 : !visible() ? (k === 'not_configured' ? SIN_USO : LENTA) : k === 'authorizing' || k === 'connecting' ? 700 : D.v ? 300 : RAPIDA);
  }
  function consultar() {
    clearTimeout(D.t); D.t = 0;
    if (D.cb || !activo()) return;
    D.cb = 1;
    // Con el widget a la vista, la PC contesta cuando algo cambia (v = marca de lo último recibido) o a los 12 s.
    SK.lx('GET', '/api/discord' + (visible() && D.v ? '?v=' + D.v : ''), null, function (s, d) {
      D.cb = null;
      if (s === 200 && d) { D.fallos = 0; D.v = d.v; D.st = d; seguir(d); }
      else if (++D.fallos > 1 && (D.hay || SK.lugares.fijo('discord'))) { D.hay = 0; mostrar(); }   // un fallo aislado no cambia nada
      siguiente();
    });
  }
  function sinConfigurar() { return !!D.st && D.st.state === 'not_configured'; }
  // abrir() devuelve si el widget se va a mostrar: sin configurar, el acceso solo abre Discord, como cualquier otro.
  SK.discord = { consultar: consultar, abrir: function () {
    if (sinConfigurar()) return false;
    D.pedido = 1; D.pedidoT = Date.now();
    if (D.hay) mostrar();
    consultar();
    return true;
  } };
  SK.on('pantalla', function (n) { if (n === 'inicio') { if (SK.lugares.fijo('discord')) mostrar(); clearTimeout(D.t); D.t = setTimeout(consultar, SK.ENTRADA + 50); } else { clearTimeout(D.t); D.t = 0; } });
  SK.on('suspension', function () { if (activo()) consultar(); else { clearTimeout(D.t); D.t = 0; } });
  SK.on('preferencias', function (k) { if (k !== 'widgets') return; if (!SK.pref.widget('discord')) D.pedido = 0; mostrar(); });
  document.addEventListener('visibilitychange', function () { if (activo()) consultar(); else { clearTimeout(D.t); D.t = 0; } });
})();
