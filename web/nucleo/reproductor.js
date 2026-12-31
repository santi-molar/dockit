// Estado de reproducción. Sin el DOM. Dos fuentes, con el mismo formato de estado (el de /me/player de Spotify):
// - Medios de Windows (SMTC, /api/medios): lo que suene en la PC, en cualquier app. Se consulta cada 2 s y decide la
//   fuente: si suena otra app y Spotify no, o Spotify no está conectado, el estado sale de ahí (R.fuente = 'smtc', modo básico:
//   reproducir, anterior, siguiente, buscar en la canción y el volumen general de Windows).
// - Spotify (modo avanzado), si está conectado y es lo que suena (o no suena nada): R.fuente = 'spotify'.
// Spotify:
// - sondeo de /me/player cada 3 s sonando y 6 s en pausa; se frena con la página oculta, en suspensión o con 429;
// - el avance se calcula localmente (progress_ms + tiempo transcurrido) y se avisa una vez por segundo, solo sonando;
// - sin reproducción activa pero con Spotify abierto, se muestra en pausa la última canción que sonó;
// - comandos con re-sondeo a los 350 ms; el volumen es el del equipo de Spotify (GUIA-ESTILO.md §9) y se manda
//   como mucho cada 100 ms mientras se arrastra. Mientras se arrastra y hasta 400 ms después de la respuesta del
//   último envío, el volumen que llega del sondeo se ignora: es el eco del valor viejo y hacía saltar la barra.
// Eventos: 'reproductor' (estado d o null, con d.syn si es la última canción), 'avance' (ms), 'cancion' (item).
(function () {
  'use strict';
  var SK = window.SK, E = SK.estado;
  var R = SK.rep = { d: null, at: 0, vuelo: 0, pt: 0, iv: 0, cerca: 0, tid: undefined, pref: null, m: null, fuente: null, ultSp: 0, mVuelo: 0, mPed: 0, mUlt: 0, sinPc: false };
  try { R.pref = localStorage.getItem('sk.equipo'); } catch (e) { /* sin almacenamiento */ }

  function pos() {
    var d = R.d, it = d && d.item, p;
    if (!it) return 0;
    p = d.progress_ms || 0;
    if (d.is_playing) p += Date.now() - R.at;
    return Math.min(p, it.duration_ms || p);
  }
  R.pos = pos;

  // ---- última canción (se guarda en la tablet) ----
  var ULT = null, ULTK = '';
  try { ULT = JSON.parse(localStorage.getItem('sk.ultima')); } catch (e) { ULT = null; }
  function liviano(it) {
    return {
      id: it.id, name: it.name, type: it.type, uri: it.uri, duration_ms: it.duration_ms,
      artists: (it.artists || []).map(function (a) { return { id: a.id, name: a.name }; }),
      album: it.album ? { id: it.album.id, name: it.album.name, uri: it.album.uri, images: it.album.images || [] } : undefined,
      images: it.images, show: it.show ? { name: it.show.name } : undefined
    };
  }
  function guardarUltima(d) {
    var k;
    if (!d || !d.item || !d.item.id || d.syn) return;
    k = d.item.id + '|' + (d.is_playing ? 'p' : d.progress_ms);
    if (k === ULTK) return;
    ULTK = k;
    ULT = { item: liviano(d.item), progress_ms: d.progress_ms || 0 };
    try { localStorage.setItem('sk.ultima', JSON.stringify(ULT)); } catch (e) { /* sin almacenamiento */ }
  }
  function elegirEquipo(lista) {
    var i;
    for (i = 0; i < lista.length; i++) if (lista[i].id === R.pref) return lista[i];
    for (i = 0; i < lista.length; i++) if (lista[i].type === 'Computer') return lista[i];
    return lista[0] || null;
  }
  // Sin reproducción activa: si hay algún equipo (Spotify abierto), estado en pausa con la última canción.
  function quieto() {
    if (!ULT || !ULT.item) { R.d = null; pintar(); return; }
    SK.req('GET', '/me/player/devices', null, function (st, dd) {
      var dv;
      if (st !== 200 || R.fuente !== 'spotify') return;
      dv = elegirEquipo((dd && dd.devices) || []);
      if (!dv) { R.d = null; pintar(); return; }
      R.d = { item: ULT.item, progress_ms: ULT.progress_ms || 0, is_playing: false, device: dv, shuffle_state: false, repeat_state: 'off', syn: 1 };
      R.at = Date.now();
      pintar();
    });
  }

  function pintar() {
    if (volFijo()) fijarVol(R.d);   // el eco viejo no pisa lo que se eligió
    var it = R.d && R.d.item, id = it ? it.id : null;
    if (id !== R.tid) { R.tid = id; SK.emit('cancion', it || null); }
    SK.emit('reproductor', R.d);
    avance();
  }
  function avance() {
    var d = R.d, it = d && d.item, du = it ? it.duration_ms : 0, p;
    if (document.hidden || E.suspendido) return;
    p = pos();
    if (d && d.is_playing && du && p >= du - 300 && Date.now() - R.cerca > 3000) { R.cerca = Date.now(); setTimeout(sondear, 900); }
    SK.emit('avance', p);
  }
  function sondear(lento) {
    var t0, fijo;
    if (document.hidden || (E.suspendido && !lento) || Date.now() < E.bloqueoHasta || R.fuente !== 'spotify') return;
    if (R.vuelo && Date.now() - R.vuelo < 8000) return;
    t0 = R.vuelo = R.ultSp = Date.now();
    fijo = volFijo();   // si salió con el volumen recién cambiado, su respuesta trae el valor viejo aunque llegue tarde
    SK.req('GET', '/me/player?additional_types=track,episode', null, function (s, d) {
      R.vuelo = 0;
      if (R.fuente !== 'spotify') return;   // mientras tanto pasó a sonar otra app
      if (fijo) fijarVol(d);
      if (s === 204 || (s === 200 && !d)) quieto();
      else if (s === 200) { R.d = d; R.at = (t0 + Date.now()) / 2; guardarUltima(d); pintar(); }
    });
  }
  R.sondear = sondear;
  R.ultima = function () { return ULT && ULT.item || null; };

  // ---- medios de Windows (SMTC) ----
  // Spotify manda si está conectado y es lo que suena, o si no suena nada en la PC (una pestaña en pausa no cuenta). Mientras suena,
  // otra app no le saca el lugar: ni siquiera si suena en el navegador o en otro equipo, que Windows no reconoce como Spotify.
  function suenaSpotify() { return R.fuente === 'spotify' && !!R.d && !R.d.syn && !!R.d.is_playing; }
  function usaSpotify() { var m = R.m; return E.spotify === true && (suenaSpotify() || !m || !m.supported || !m.hay || !m.sonando || m.spotify); }
  function desdeMedios(m) {
    return {
      fuente: 'smtc', is_playing: !!m.sonando, progress_ms: m.pos || 0, device: null, puede: m.puede || {},
      // El id no usa la tapa: Windows suele darla un momento después del título y sería otra canción.
      item: { id: 'smtc:' + [m.app, m.titulo, m.artista, m.album].join('|'), name: m.titulo || m.app || SK.t('Sin título'), type: 'track', duration_ms: m.dur || 0,
        artists: m.artista ? [{ name: m.artista }] : [], album: { name: m.album || '' }, app: m.app, imagen: m.tapa ? '/api/medios/tapa?k=' + m.tapa : '' }
    };
  }
  // Elige la fuente con lo último que se sabe. Pasar a Spotify pide su estado enseguida.
  function decidir() {
    var antes = R.fuente;
    R.fuente = usaSpotify() ? 'spotify' : R.m && R.m.supported && R.m.hay ? 'smtc' : null;
    if (R.fuente === 'smtc') { R.d = desdeMedios(R.m); R.at = R.m.at ? R.m.at : Date.now(); if (volFijo()) R.m.volumen = { v: V.v }; pintar(); }
    else if (R.fuente === 'spotify' && antes !== 'spotify') {
      // Mientras llega el primer sondeo, la última canción en pausa (no "Nada sonando" por un instante).
      R.d = ULT && ULT.item ? { item: ULT.item, progress_ms: ULT.progress_ms || 0, is_playing: false, device: null, syn: 1 } : null;
      R.at = Date.now(); pintar(); sondear(E.suspendido);
    } else if (!R.fuente && antes !== null) { R.d = null; pintar(); }
    else if (!R.fuente && R.tid === undefined) pintar();   // primera vez: que la barra muestre por qué no hay nada
  }
  // Con los medios apagados en la PC (o el ayudante caído) se vuelve a mirar cada 15 s, no cada 2.
  function sondearMedios(lento) {
    var n;
    if (document.hidden || (E.suspendido && !lento)) return;
    if (R.mVuelo && Date.now() - R.mVuelo < 8000) return;
    if (!lento && R.m && R.m.supported === false && Date.now() - R.mUlt < 15000) return;
    R.mVuelo = R.mUlt = Date.now(); n = ++R.mPed;
    SK.lx('GET', '/api/medios', null, function (s, d) {
      R.mVuelo = 0;
      if (n !== R.mPed) return;   // un comando pidió otro estado más nuevo
      R.sinPc = s === 0;
      R.m = s === 200 && d ? d : s === 0 ? null : { supported: false, reason: SK.t('No se pudo leer lo que suena en la PC') };
      if (R.m && R.m.supported && R.m.hay) R.m.at = Date.now();
      decidir();
    });
  }

  function arrancar() {
    clearTimeout(R.pt);
    // Una vuelta por segundo: medios cada 2 s; Spotify cada 3 s sonando y 6 s en pausa, solo si es la fuente.
    (function vuelta() {
      if (Date.now() - R.mUlt >= 1900) sondearMedios();
      if (R.fuente === 'spotify' && Date.now() - R.ultSp >= (R.d && R.d.is_playing ? 3000 : 6000) - 100) sondear();
      R.pt = setTimeout(vuelta, 1000);
    })();
    if (!R.iv) R.iv = setInterval(function () { if (R.d && R.d.is_playing) avance(); }, 1000);
    pintar();
  }
  function frenar() { clearTimeout(R.pt); clearInterval(R.iv); R.pt = R.iv = 0; }
  // En suspensión, para que la canción que se ve no quede congelada: una consulta cuando termina el tema,
  // o cada 60 s como máximo. Sin el reloj de cada segundo.
  function lento() {
    var d = R.d, du = d && d.item ? d.item.duration_ms : 0, resta = du ? du - pos() : 0, t = 60000;
    // Si el tema ya debería haber terminado (la última consulta falló), no se insiste: 60 s.
    if (d && d.is_playing && resta > 0) t = Math.max(5000, Math.min(t, resta + 1500));
    R.pt = setTimeout(function () { sondearMedios(true); sondear(true); lento(); }, t);
  }
  // Con la página oculta no queda ningún reloj; en suspensión, solo el lento. Se retoma al volver.
  function retomar() {
    frenar();
    if (document.hidden) return;
    if (E.suspendido || E.pleno) lento(); else arrancar();
  }
  document.addEventListener('visibilitychange', retomar);

  // ---- sesión de Spotify: se consulta al cargar; sin sesión se vuelve a mirar cada 10 s ----
  var VT = 0;
  function verSesion() {
    clearTimeout(VT);
    SK.lx('GET', '/api/auth/status', null, function (s, d) {
      var antes = E.spotify;
      E.spotify = s === 200 && d && d.connected ? true : s === 200 && d && !d.configured ? 'sin-configurar' : s === 200 ? false : s === 0 ? 'sin-pc' : 'error';
      if (E.spotify === true) {
        if (d.needs_reauth && !R.avisoPermisos) { R.avisoPermisos = 1; SK.toast(SK.t('Faltan permisos nuevos de Spotify: reconectá desde la PC')); }
      } else VT = setTimeout(verSesion, 10000);
      if (antes !== E.spotify) decidir();
      if (!R.pt && !document.hidden) retomar();
      if (antes !== E.spotify) SK.emit('sesion', E.spotify === true);
    });
  }
  SK.on('sesion', function (ok) { if (!ok && E.spotify === true) verSesion(); });
  R.verSesion = verSesion;

  // ---- comandos ----
  function cmd(m, u, b, bien, mal) {
    SK.req(m, u, b, function (s) {
      if (s >= 200 && s < 300) { setTimeout(sondear, 350); if (bien) bien(); }
      else if (mal) mal(s);
      else SK.toast(SK.msg(s));
    });
  }
  R.cmd = cmd;
  function conEquipo(cb) {
    if (R.d && R.d.device) return cb(R.d.device.id);
    SK.req('GET', '/me/player/devices', null, function (s, d) {
      var p;
      if (s !== 200) return SK.toast(SK.msg(s));
      p = elegirEquipo((d && d.devices) || []);
      if (!p) return SK.toast(SK.msg(404));
      cb(p.id);
    });
  }
  R.conEquipo = conEquipo;
  // Por qué no hay Spotify, en una línea (pantalla de Spotify, búsqueda y avisos).
  R.motivo = function () {
    var s = E.spotify;
    return s === 'sin-pc' ? SK.t('Sin conexión con la PC') : s === 'sin-configurar' ? SK.t('Configurá Spotify en la página de la PC') :
      s === 'error' ? SK.t('El servidor de la PC respondió con un error') : SK.t('Conectalo desde la PC');
  };
  // Sin nada sonando: título y detalle para la barra inferior, la Letra y la suspensión.
  R.vacio = function () {
    if (E.spotify === 'sin-pc' || (R.sinPc && E.spotify !== true)) return [SK.t('Sin conexión con la PC'), SK.t('Fijate que Dockit esté abierto en la PC')];
    if (R.m && R.m.supported === false && E.spotify !== true) return [SK.t('Nada sonando'), R.m.reason || SK.t('Los controles multimedia están desactivados en la PC')];
    return [SK.t('Nada sonando'), E.spotify === true ? SK.t('Poné algo en la PC o elegí en Spotify') : SK.t('Poné música o un video en la PC')];
  };
  function sinSesion() {
    if (E.spotify === true || R.fuente === 'smtc') return false;
    SK.toast(R.m && R.m.supported ? SK.t('No hay nada sonando en la PC') : E.spotify === false || E.spotify === null ? SK.t('Spotify no está conectado: conectalo desde la PC') : R.motivo());
    return true;
  }
  R.sinSesion = sinSesion;
  // Modo básico: los comandos van al ayudante de Windows, y se vuelve a leer lo que suena enseguida.
  function medio(a, pos) {
    R.mPed++; R.mVuelo = 0;   // un sondeo que ya salió traería el estado de antes del comando
    SK.lx('POST', '/api/medios/accion', { a: a, pos: pos }, function (s, d) {
      R.mPed++; R.mVuelo = 0;
      setTimeout(sondearMedios, 250);
      if (s !== 200) SK.toast(s === 409 ? SK.t('No hay nada sonando en la PC') : SK.msg(s));
      else if (d && d.hecho === false) SK.toast(SK.t('Esa app no aceptó el comando'));
    });
  }
  R.basico = function () { return R.fuente === 'smtc'; };
  // Ir a una posición (ms), en cualquiera de las dos fuentes.
  R.irA = function (ms) {
    if (!R.d || !R.d.item) return;
    if (R.fuente === 'smtc' && R.d.puede && R.d.puede.pos === false) return SK.toast(SK.t('Esa app no deja moverse en la canción'));
    R.d.progress_ms = ms; R.at = Date.now();
    if (R.fuente === 'smtc') medio('seek', ms); else cmd('PUT', '/me/player/seek?position_ms=' + ms);
  };
  R.alternar = function () {
    var d = R.d, p;
    if (R.fuente === 'smtc') { d.progress_ms = pos(); R.at = Date.now(); d.is_playing = !d.is_playing; pintar(); return medio('toggle'); }
    if (sinSesion()) return;
    if (!d || d.syn) { conEquipo(function (id) { cmd('PUT', '/me/player', { device_ids: [id], play: true }); }); return; }
    p = d.is_playing;
    d.progress_ms = pos(); R.at = Date.now(); d.is_playing = !p;
    pintar();
    cmd('PUT', p ? '/me/player/pause' : '/me/player/play');
  };
  R.siguiente = function () {
    if (R.fuente === 'smtc') return R.d.puede.sig === false ? SK.toast(SK.t('Esa app no tiene siguiente')) : medio('next');
    if (sinSesion()) return; if (R.d && R.d.syn) return R.alternar(); cmd('POST', '/me/player/next');
  };
  R.anterior = function () {
    if (R.fuente === 'smtc') return R.d.puede.ant === false ? SK.toast(SK.t('Esa app no tiene anterior')) : medio('prev');
    if (sinSesion()) return; if (R.d && R.d.syn) return R.alternar(); cmd('POST', '/me/player/previous');
  };

  // Volumen: el del equipo de Spotify, o en modo básico el general de Windows. null si no se puede cambiar.
  R.volumen = function () {
    var dv = R.d && R.d.device;
    if (R.fuente === 'smtc') return R.m && R.m.volumen ? Math.round(R.m.volumen.v) : null;
    return dv && dv.volume_percent != null && dv.supports_volume !== false ? Math.round(dv.volume_percent) : null;
  };
  var V = { t: 0, pend: 0, v: 0, dedo: 0, vuelo: 0, hasta: 0, dev: null };
  function volFijo() { return V.dedo || V.pend || V.vuelo || Date.now() < V.hasta; }
  // Pone el volumen elegido en el estado que llegó, solo si es el mismo equipo (si cambió de equipo, manda el nuevo).
  function fijarVol(d) { if (d && d.device && d.device.id === V.dev) d.device.volume_percent = V.v; }
  function mandarVol(v) {
    var basico = R.fuente === 'smtc';
    V.vuelo++;
    (basico ? function (cb) { SK.lx('POST', '/api/mixer/volume', { key: 'master', volume: v }, cb); } : function (cb) { SK.req('PUT', '/me/player/volume?volume_percent=' + v, null, cb); })(function (s) {
      V.vuelo--;
      V.hasta = Date.now() + (basico ? 1800 : 400);   // el servidor guarda el volumen de Windows 1,5 s: no volver al viejo
      if (s >= 200 && s < 300) return;
      V.hasta = 0;
      setTimeout(function () { if (basico) sondearMedios(); else sondear(); }, 450);   // no se pudo: vuelve a mostrar el volumen real
      SK.toast(basico ? SK.t('No se pudo cambiar el volumen de Windows') : s === 404 ? SK.t('No hay un equipo activo para cambiar el volumen') : SK.msg(s));
    });
  }
  R.ponerVolumen = function (v, final) {
    V.v = v;
    V.dev = R.d && R.d.device ? R.d.device.id : null;
    V.dedo = final ? 0 : 1;
    V.hasta = Date.now() + 400;
    if (R.d && R.d.device) R.d.device.volume_percent = v;
    if (R.fuente === 'smtc' && R.m) R.m.volumen = { v: v };
    if (final) { clearTimeout(V.t); V.pend = 0; mandarVol(v); return; }
    if (V.pend) return;
    V.pend = 1;
    V.t = setTimeout(function () { V.pend = 0; mandarVol(V.v); }, 100);
  };

  // Suspensión y pomodoro en pantalla completa: solo el sondeo lento. Al volver, se pide el estado enseguida.
  SK.on('suspension', retomar);
  SK.on('pleno', retomar);

  SK.imagen = function (o, ancho) {
    var a = (o && (o.images || (o.album && o.album.images))) || [], r = a[0], i;
    if (o && o.imagen !== undefined) return o.imagen;   // modo básico: la tapa que da Windows
    for (i = 0; i < a.length; i++) if (a[i].width >= ancho) r = a[i];
    return r ? '/api/img?u=' + encodeURIComponent(r.url) : '';
  };
  SK.artistas = function (t) { return (t.artists || []).map(function (x) { return x.name; }).join(', ') || (t.show && t.show.name) || ''; };
})();
