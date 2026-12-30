// Panel de Discord en Inicio (frame 02): canal, micrófono, ensordecer, salir del canal, soundboard y, en la tablet, las personas del canal.
// El estado SIEMPRE viene del servidor (Discord RPC), sin cambios optimistas, salvo el volumen de una persona mientras se mueve; una sola consulta a la vez; los sonidos se piden una vez por canal; un sonido que Discord descarta se
// quita sin avisar; activar el micrófono con el sonido apagado también lo restablece (como en Discord).
// Es opcional: se configura en /pc. No es un widget: se abre al tocar el acceso de Discord con Discord abierto (salvo
// que se apague en /pc) y se cierra con su ✕ o al cerrar Discord. En una sola fila (simple) van solo los botones.
// Solo se consulta con Inicio a la vista: cada 1,2 s con el widget, cada 8 s sin él y cada minuto si no está configurado.
(function () {
  'use strict';
  var SK = window.SK;
  var D = { t: 0, cb: null, st: null, fallos: 0, ocupado: 0, sonando: 0, n: 0, con: 0, hay: 0, sk: null, skErr: 0, el: null, pedido: 0, pedidoT: 0,
    g: {}, x: 0, sel: null, mio: {}, env: 0, movio: false, dedo: null, corre: false, q: false, xhr: null };   // pedido: se tocó el acceso de Discord con Discord abierto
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
    not_configured: SK.t('Falta configurar Discord en la PC.')
  };

  function boton(clase, etiqueta, fn) {
    var b = SK.el('button', 'btn dc-btn ' + clase);
    b.setAttribute('aria-label', etiqueta);
    b.addEventListener('click', fn);
    return b;
  }
  // Lo elegido en /pc para este dispositivo: las personas (pe) y los sonidos (so). Las personas, solo en la tablet y en Completo.
  function elegido(k) { var i = SK.interfaz(), d = i.discord && i.discord[SK.movil ? 'celular' : 'tablet']; return !d || d[k] !== false; }
  function conGente() { return !SK.movil && !simple() && elegido('pe'); }
  function gente() { var d = D.st; return conGente() && d && d.state === 'ready' && d.channel && d.gente || []; }
  function simple() { var a = SK.cuadricula.abre(SK.interfaz(), SK.movil, false, 0); return !!a && a.t === 1; }
  function crear() {
    var w = SK.el('div', 'tarjeta dc'), cab, tx;
    w.setAttribute('role', 'group');
    w.setAttribute('aria-label', 'Discord');
    cab = w.appendChild(SK.el('div', 'dc-cab'));
    cab.appendChild(SK.el('span', 'dc-logo', '<img src="assets/logos/discord.svg" alt="">'));
    tx = cab.appendChild(SK.el('div', 'dc-textos'));
    D.tit = tx.appendChild(SK.el('div', 'dc-titulo recorte'));
    D.sub = tx.appendChild(SK.el('div', 'dc-sub recorte'));
    D.mic = cab.appendChild(boton('', SK.t('Silenciar micrófono'), function () { var s = D.st; if (s) enviar(s.deaf ? { mute: false, deaf: false } : { mute: !s.mute }); }));
    D.sordo = cab.appendChild(boton('', SK.t('Ensordecer'), function () { var s = D.st; if (s) enviar({ deaf: !s.deaf }); }));
    D.salir = cab.appendChild(boton('dc-salir', SK.t('Desconectarse del canal de voz'), salir));
    D.salir.innerHTML = COLGAR;
    D.accion = cab.appendChild(SK.boton({ texto: SK.t('Autorizar'), tipo: 'tonal', chico: true, cierra: false, accion: autorizar }));
    D.cerrar = cab.appendChild(boton('dc-cerrar', SK.t('Cerrar Discord'), function () { SK.discord.cerrar(); }));
    D.cerrar.innerHTML = SK.icono('cerrar', 20);
    crearGente(w);
    D.grilla = w.appendChild(SK.el('div', 'dc-sonidos'));
    D.grilla.setAttribute('role', 'list');
    D.grilla.setAttribute('aria-label', 'Soundboard');
    D.nota = w.appendChild(SK.el('p', 'dc-nota'));
    crearVolumen(w);
    D.el = w;
  }

  // ---------- estado ----------
  // La respuesta a un botón no trae las personas: siguen las que había.
  function tomar(d) { if (!d.gente && d.channel && D.st) d.gente = D.st.gente; D.st = d; }
  function pintar() {
    var d = D.st, una = simple();
    var listo = d && d.state === 'ready', ocupado, txt;
    if (!D.el) crear();
    ocupado = !!(D.ocupado || (d && d.busy));
    D.tit.textContent = una && listo && d.channel ? d.channel.name : 'Discord';
    if (listo) {
      D.sub.innerHTML = d.channel ? '<i class="dc-punto"></i>' + '<span class="recorte">' + SK.esc(una ? SK.t('En llamada') : SK.t('En llamada · {0}', d.channel.name)) + '</span>' : SK.esc(SK.t('Sin canal de voz'));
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
    D.accion.classList.toggle('oculto', !d || SK.wifi || ['needs_auth', 'auth_error', 'scope_error'].indexOf(d.state) < 0);
    D.accion.textContent = d && d.state === 'needs_auth' ? SK.t('Autorizar') : SK.t('Reintentar');
    D.el.classList.toggle('dc-espera', !listo);
    pintarGente();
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
  function quiere() { return !!D.pedido && SK.pref.discord(); }
  function mostrar() {
    if (D.hay && quiere()) {
      pintar();
      SK.widgets.poner('discord', D.el);
      sonidos();   // sin esperar la próxima respuesta, que puede tardar 12 s
    }
    else { SK.widgets.quitar('discord'); D.sk = null; D.sel = null; D.dedo = null; D.x = 0; }
  }

  // ---------- personas del canal ----------
  // D.g: el botón de cada una, por id. D.x: cuánto se corrió la fila. D.sel: la del volumen abierto. D.mio: por id, el
  // { v, ap } que se eligió y Discord todavía no confirmó. D.env: hay un cambio en camino. D.movio: el dedo arrastró, no tocó.
  // D.dedo: el que mueve el volumen. D.corre: hay un dedo deslizando la fila.
  var ALTO = 14, PILA = 42;   // cada uno de la pila asoma 14 px; hasta 3
  function crearGente(w) {
    D.fila = w.appendChild(SK.el('div', 'dc-gente oculto'));
    D.fila.setAttribute('role', 'group');
    D.fila.setAttribute('aria-label', SK.t('Personas del canal'));
    D.masD = D.fila.appendChild(SK.el('span', 'dc-mas derecha oculto'));
    D.masI = D.fila.appendChild(SK.el('span', 'dc-mas oculto'));
    D.fila.addEventListener('pointerdown', tirar);
  }
  function crearPersona(p) {
    var b = SK.el('button', 'btn dc-persona', '<span class="dc-cara"><span class="dc-inicial"></span><span class="dc-sin-mic">' + SK.icono('microfono-no', 13, 2.6) + '</span></span><span class="dc-apodo"></span>');
    b.addEventListener('click', function () { if (!D.movio) elegir(p.id); });
    return b;
  }
  function pintarPersona(b, p, i) {
    var cara = b.firstChild, c = COLORES[i % COLORES.length], ap = suyo(p).ap, img;
    if (b._f !== p.f) {
      b._f = p.f; b._ok = false;
      img = cara.querySelector('img');
      if (img) cara.removeChild(img);
      if (p.f) {
        img = SK.el('img');
        img.alt = ''; img.draggable = false;
        img.onload = function () { if (b._f === p.f) { b._ok = true; cara.style.background = 'var(--surface)'; } };   // sin el color de la inicial asomando
        // Sin internet en la PC queda la inicial, y más tarde se vuelve a probar.
        img.onerror = function () { if (img.parentNode) cara.removeChild(img); setTimeout(function () { if (b._f === p.f) b._f = null; }, 30000); };
        img.src = '/api/discord/foto?id=' + encodeURIComponent(p.id) + '&h=' + p.f;
        cara.insertBefore(img, cara.lastChild);
      }
    }
    cara.style.background = 'var(--' + (b._ok ? 'surface' : c) + ')'; cara.style.color = 'var(--on-' + c + ')';
    texto(cara.firstChild, inicial(p.n));
    texto(b.lastChild, p.n);
    cara.classList.toggle('habla', !!p.h && !ap);
    cara.classList.toggle('callada', ap);
    cara.querySelector('.dc-sin-mic').classList.toggle('oculto', !p.mic && !ap);
    b.classList.toggle('elegida', D.sel === p.id);
    b.setAttribute('aria-pressed', D.sel === p.id ? 'true' : 'false');
    b.setAttribute('aria-label', ap ? SK.t('{0}, silenciado para vos', p.n) : SK.t('{0}, volumen {1} %', p.n, suyo(p).v));
  }
  function inicial(n) { var m = /[\uD800-\uDBFF][\uDC00-\uDFFF]|\S/.exec(n); return m ? m[0].toUpperCase() : '?'; }
  function texto(n, t) { if (n.textContent !== t) n.textContent = t; }
  function suyo(p) { return D.mio[p.id] || p; }
  function pintarGente() {
    var l = gente(), hay = {}, solas = l.length && !elegido('so'), id;
    D.el.classList.toggle('con-gente', !!l.length);
    D.el.classList.toggle('solo-gente', !!solas);
    D.fila.classList.toggle('oculto', !l.length);
    l.forEach(function (p) { hay[p.id] = 1; });
    for (id in D.g) if (!hay[id]) { D.fila.removeChild(D.g[id]); delete D.g[id]; }   // antes de ordenar, para no mover a los demás
    l.forEach(function (p, i) {
      var b = D.g[p.id] || (D.g[p.id] = crearPersona(p));
      pintarPersona(b, p, i);
      if (D.fila.children[i] !== b) D.fila.insertBefore(b, D.fila.children[i]);
    });
    if (D.sel && !hay[D.sel]) D.sel = null;
    acomodar();
    pintarVolumen();
  }
  // Las cuentas de la fila. El paso es el de la grilla de sonidos, así cada persona queda sobre su columna; c: el paso, u: la última.
  function medir() { var u = D.fila.clientWidth - 102, c = u / 6; return { u: u, c: c, M: Math.max(0, (gente().length - 7) * c) }; }
  // Los del medio, enteros; los que no entran se apilan en la punta.
  function lugar(m, k, x) {
    var dr = m.u - PILA * Math.min(1, (m.M - x) / m.c), iz = PILA * Math.min(1, x / m.c), q = k * m.c - x;
    var y = q > dr + .01 ? dr + Math.min((q - dr) / m.c, 3) * ALTO : q < iz - .01 ? iz + Math.max((q - iz) / m.c, -3) * ALTO : q;
    return { y: y, d: q > dr + 12, i: q < iz - 12, z: 100 - Math.round(Math.abs(q - m.u / 2) / 10) };
  }
  function acomodar() {
    var l = gente(), solas = D.el.classList.contains('solo-gente'), m, d = 0, i = 0;
    if (!l.length || !D.fila.clientWidth) return;
    m = medir();
    D.x = SK.limitar(D.x, 0, m.M);
    l.forEach(function (p, k) {
      var b = D.g[p.id], g = solas ? null : lugar(m, k, D.x);
      b.style.transform = g ? 'translateX(' + Math.round(g.y * 10) / 10 + 'px)' : '';
      b.style.zIndex = g ? g.z : '';
      b.lastChild.classList.toggle('tapado', !!g && (g.d || g.i));
      if (g && g.d) d++;
      if (g && g.i) i++;
    });
    D.masD.textContent = '+' + d; D.masI.textContent = '+' + i;
    D.masD.classList.toggle('oculto', !d); D.masI.classList.toggle('oculto', !i);
  }
  // Tocar a alguien de la pila, además, lo trae.
  function elegir(id) {
    var l = gente(), m = medir(), g, k;
    for (k = 0; k < l.length && l[k].id !== id; k++);
    if (k === l.length) return;
    g = lugar(m, k, D.x);
    if (g.d || g.i) D.x = SK.limitar((k - 3) * m.c, 0, m.M);
    D.sel = D.sel === id ? null : id; D.dedo = null;
    D.grilla.scrollTop = 0;   // quedan a la vista los primeros 7 sonidos
    pintarGente();
    if (D.sel && D.el.classList.contains('solo-gente')) D.g[id].scrollIntoView({ block: 'nearest' });
  }
  function tirar(e) {
    var m = medir(), x0 = e.clientX, s0 = D.x, f = D.fila.clientWidth / D.fila.getBoundingClientRect().width;
    if (D.corre) return;
    D.movio = false;
    if (e.button || !m.M || D.el.classList.contains('solo-gente')) return;
    D.corre = true;
    function mover(v) {
      var d = (v.clientX - x0) * f;
      if (v.pointerId !== e.pointerId) return;
      if (Math.abs(d) > 6) D.movio = true;
      if (!D.movio) return;
      D.fila.classList.add('arrastra');
      D.x = SK.limitar(s0 - d, 0, m.M);
      acomodar();
    }
    function soltar(v) {
      if (v.pointerId !== e.pointerId) return;
      window.removeEventListener('pointermove', mover); window.removeEventListener('pointerup', soltar); window.removeEventListener('pointercancel', soltar);
      D.corre = false;
      if (!D.movio) return;
      D.fila.classList.remove('arrastra');
      D.x = Math.round(D.x / m.c) * m.c;
      acomodar();
      setTimeout(function () { D.movio = false; }, 0);   // el clic que viene después no elige a nadie
    }
    window.addEventListener('pointermove', mover); window.addEventListener('pointerup', soltar); window.addEventListener('pointercancel', soltar);
  }

  // ---------- volumen de una persona, solo para uno ----------
  function crearVolumen(w) {
    var b;
    D.vol = w.appendChild(SK.el('div', 'dc-vol oculto'));
    D.calla = D.vol.appendChild(boton('', '', function () { var p = elegida(); if (p) cambiar({ v: suyo(p).v, ap: !suyo(p).ap }); }));
    D.barra = D.vol.appendChild(SK.el('div', 'dc-barra', '<i></i><u></u>'));
    D.barra.setAttribute('role', 'slider'); D.barra.setAttribute('tabindex', '0'); D.barra.setAttribute('aria-label', SK.t('Volumen'));
    D.barra.setAttribute('aria-valuemin', '0'); D.barra.setAttribute('aria-valuemax', '200');
    D.num = D.vol.appendChild(SK.el('span', 'dc-num'));
    b = D.vol.appendChild(boton('dc-cerrar', SK.t('Cerrar el volumen'), function () { D.sel = null; pintarGente(); }));
    b.innerHTML = SK.icono('cerrar', 20);
    // El 100 % retiene un poco al pasar: es el volumen de siempre.
    function pon(x) { x = SK.limitar(x, 0, 200); cambiar({ v: Math.abs(x - 100) < 6 ? 100 : Math.round(x), ap: false }); }
    function mover(e) { var r = D.dedo; if (r && e.pointerId === r.id) pon((e.clientX - r.x) / r.w * 200); }
    function soltar(e) { if (D.dedo && e.pointerId === D.dedo.id) D.dedo = null; }
    D.barra.addEventListener('pointerdown', function (e) {
      var c = D.barra.getBoundingClientRect();
      if (e.button || D.dedo) return;
      try { D.barra.setPointerCapture(e.pointerId); } catch (x) { /* el dedo ya se levantó */ }
      D.dedo = { id: e.pointerId, x: c.left, w: c.width };
      mover(e);
    });
    D.barra.addEventListener('pointermove', mover);
    D.barra.addEventListener('pointerup', soltar);
    D.barra.addEventListener('pointercancel', soltar);
    D.barra.addEventListener('lostpointercapture', soltar);
    D.barra.addEventListener('keydown', function (e) {
      var d = { ArrowRight: 10, ArrowUp: 10, ArrowLeft: -10, ArrowDown: -10 }[e.key], p = elegida();
      if (!d || !p) return;
      e.preventDefault();
      pon(suyo(p).v + d);
    });
  }
  function elegida() { return gente().filter(function (p) { return p.id === D.sel; })[0]; }
  function pintarVolumen() {
    var p = elegida(), s = p && suyo(p);
    D.vol.classList.toggle('oculto', !p);
    D.el.classList.toggle('con-volumen', !!p);
    if (!p) { D.dedo = null; return; }
    icono(D.calla, s.ap ? 'silenciado' : 'volumen', s.ap, s.ap ? SK.t('Volver a escuchar') : SK.t('Silenciar solo para vos'), false);
    D.barra.classList.toggle('callada', s.ap);
    D.barra.classList.toggle('pasa', s.v > 100);
    D.barra.firstChild.style.width = Math.max(s.v / 2, 13) + '%';
    D.barra.setAttribute('aria-valuenow', s.v);
    D.num.classList.toggle('callada', s.ap);
    texto(D.num, s.v + ' %');
  }
  // Se ve enseguida; a la PC va de a un cambio, y al volver, el último que haya quedado (aunque ya se haya cerrado el volumen).
  function cambiar(c) {
    if (!elegida()) return;
    D.mio[D.sel] = c;
    pintarGente();
    if (!D.env) mandar();
  }
  function mandar() {
    var l = gente(), id = Object.keys(D.mio)[0], c = D.mio[id];
    if (!id) return;
    if (!l.some(function (p) { return p.id === id; })) { delete D.mio[id]; return mandar(); }   // se fue del canal
    D.env = 1;
    SK.lx('POST', '/api/discord/persona', { id: id, v: c.v, ap: c.ap }, function (s, d) {
      if (s === 200 && d) tomar(d);
      if (D.mio[id] === c) delete D.mio[id];
      pintar();
      if (s !== 200) SK.toast(d && d.detail ? 'Discord: ' + d.detail : SK.msg(s));
      setTimeout(function () { D.env = 0; mandar(); }, 120);
    });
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
    if (!d || d.state !== 'ready' || simple()) { D.sk = null; return sinSonidos(''); }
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
      if (s === 200 && d) { tomar(d); pintar(); }
      else { pintar(); SK.toast(d && d.detail ? 'Discord: ' + d.detail : SK.msg(s)); consultar(); }
    });
  }
  function salir() {
    if (D.ocupado || !D.st || !D.st.channel) return;
    D.ocupado = 1; pintar();
    SK.lx('POST', '/api/discord/leave', null, function (s, d) {
      D.ocupado = 0;
      if (s === 200 && d) { tomar(d); pintar(); sonidos(); return; }
      pintar();
      SK.toast(d && d.error === 'rpc_4006' || d && /permis|scope/i.test(d.detail || '') ? SK.t('Discord no dejó salir del canal: falta el permiso de voz') :
        d && d.detail ? 'Discord: ' + d.detail : SK.msg(s));
      consultar();
    });
  }
  function autorizar() {
    SK.lx('POST', '/api/discord/connect', null, function (s, d) {
      if ((s === 200 || s === 202) && d) { tomar(d); pintar(); }
      else SK.toast(d && d.reason ? d.reason : SK.msg(s));
      clearTimeout(D.t); D.t = setTimeout(consultar, 400);
    });
  }

  // ---------- consulta periódica: una sola a la vez ----------
  function activo() { return SK.widgets && SK.widgets.visible(); }
  function siguiente() {
    var k = D.st && D.st.state;
    clearTimeout(D.t); D.t = 0;
    if (activo()) D.t = setTimeout(consultar, D.pedido && !D.hay ? 700 : !visible() ? (k === 'not_configured' ? SIN_USO : LENTA) : k === 'authorizing' || k === 'connecting' ? 700 : D.v ? (conGente() ? 100 : 300) : RAPIDA);
  }
  function consultar() {
    clearTimeout(D.t); D.t = 0;
    var q = quiere() && conGente(), n;
    if (D.cb || !activo()) return;
    n = D.cb = ++D.n; D.q = q;
    // Con el widget a la vista, la PC contesta cuando algo cambia (v = marca de lo último recibido) o a los 12 s.
    D.xhr = SK.lx('GET', '/api/discord' + (visible() && D.v ? '?v=' + D.v + (q ? '&gente=1' : '') : q ? '?gente=1' : ''), null, function (s, d) {
      if (D.cb !== n) return;   // quedó viejo: cambió lo elegido en la PC
      D.cb = null;
      if (s === 200 && d) { D.fallos = 0; D.v = d.v; D.st = d; seguir(d); }
      else if (++D.fallos > 1 && D.hay) { D.hay = 0; mostrar(); }   // un fallo aislado no cambia nada
      siguiente();
    });
  }
  // Corta la consulta en curso si pide a las personas y ya no se ven, o al revés: la PC deja de escucharlas, o empieza, en el momento.
  function revisar() {
    if (!D.cb || D.q === (activo() && quiere() && conGente())) return;
    D.cb = null;
    D.xhr.abort();
    if (activo()) consultar();
  }
  function sinConfigurar() { return !!D.st && D.st.state === 'not_configured'; }
  // abrir() devuelve si el widget se va a mostrar: sin configurar, el acceso solo abre Discord, como cualquier otro.
  SK.discord = { consultar: consultar, abrir: function () {
    if (sinConfigurar()) return false;
    D.pedido = 1; D.pedidoT = Date.now();
    if (D.hay) mostrar();
    revisar();
    consultar();
    return true;
  }, cerrar: function () { D.pedido = 0; mostrar(); revisar(); }, latir: function () { if (D.el) acomodar(); } };   // latir: cambió el ancho del panel
  SK.on('pantalla', function (n) { revisar(); if (n === 'inicio') { clearTimeout(D.t); D.t = setTimeout(consultar, SK.ENTRADA + 50); } else { clearTimeout(D.t); D.t = 0; } });
  SK.on('suspension', function () { revisar(); if (activo()) consultar(); else { clearTimeout(D.t); D.t = 0; } });
  SK.on('preferencias', function (k) { if (k !== 'widgets') return; if (!SK.pref.discord()) D.pedido = 0; mostrar(); revisar(); });
  document.addEventListener('visibilitychange', function () { if (activo()) consultar(); else { clearTimeout(D.t); D.t = 0; } });
})();
