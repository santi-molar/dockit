// Spotify › cola (frame 16) y diálogo de dispositivos (frame 17).
// Cola: solo lectura (la API de Spotify no deja vaciarla, reordenarla ni separar lo agregado a mano del contexto), así
// que va una sola lista "A continuación", sin "Limpiar cola" ni manijas. Se relee al abrirla, al cambiar de canción, al
// agregar algo y cada 20 s mientras se ve.
// Dispositivos: equipos de Spotify Connect, ícono según el tipo, transferir manteniendo si sonaba, recordar el elegido
// y, si no hay ninguno, abrir Spotify en la PC y esperar hasta 12 s a que aparezca.
(function () {
  'use strict';
  var SK = window.SK, SP = SK.sp, R = SK.rep, e = SP.e;
  var C = { iv: 0, vuelo: 0, firma: '', tid: undefined };

  SP.registrar('cola', {
    crear: function (el) {
      var izq = el.appendChild(SK.el('div', 'tarjeta sp-izq sp-cola-izq')), der;
      izq.appendChild(SK.texto('div', 'sp-k', SK.t('Reproduciendo ahora')));
      C.tapa = izq.appendChild(SK.el('div', 'sp-cola-tapa'));
      C.nombre = izq.appendChild(SK.el('div', 'sp-cola-n'));
      C.artista = izq.appendChild(SK.el('div', 'sp-cola-a'));
      der = el.appendChild(SK.el('div', 'tarjeta sp-der sp-cola-der'));
      der.appendChild(SK.texto('h3', 'sp-cola-t', SK.t('A continuación')));
      C.lista = der.appendChild(SK.el('div', 'sp-cola-l'));
    },
    mostrar: function () {
      C.tid = undefined;
      actual();
      C.firma = null;
      SP.nota(C.lista, SK.t('Cargando…'));
      leer();
      clearInterval(C.iv);
      C.iv = setInterval(function () { if (!document.hidden) leer(); }, 20000);
    },
    ocultar: function () { clearInterval(C.iv); C.iv = 0; }
  });
  function abierta() { return SP.vista === 'cola' && SP.visible(); }
  SK.on('cancion', function () { if (abierta()) { actual(); setTimeout(leer, 600); } });
  SK.on('sp-cola', function () { if (abierta()) leer(); });

  // Lo que suena, del estado del reproductor (se actualiza solo).
  function actual() {
    var it = R.d && R.d.item, id = it ? it.id : null;
    if (id === C.tid) return;
    C.tid = id;
    C.tapa.textContent = '';
    if (!it) {
      C.tapa.appendChild(SK.el('span', 'sp-tapa sp-cola-img sp-cola-nada', SK.icono('musica', 72)));
      C.nombre.textContent = SK.t('Nada sonando');
      C.artista.textContent = SK.t('Abrí Spotify en la PC y elegí algo');
      return;
    }
    C.tapa.appendChild(SP.tapa(it, 640, 'sp-cola-img'));
    C.nombre.textContent = it.name;
    C.artista.textContent = SK.artistas(it);
  }
  function leer() {
    if (!abierta() || Date.now() < SK.estado.bloqueoHasta || (C.vuelo && Date.now() - C.vuelo < 6000)) return;
    if (SK.estado.spotify !== true) return SP.nota(C.lista, R.motivo());
    C.vuelo = Date.now();
    SK.req('GET', '/me/player/queue', null, function (s, d) {
      var q, firma;
      C.vuelo = 0;
      if (!abierta()) return;
      if (s !== 200 && s !== 204) { C.firma = null; return SP.nota(C.lista, SK.msg(s)); }
      q = ((d && d.queue) || []).filter(function (t) { return t && t.uri; }).slice(0, 40);
      firma = q.map(function (t) { return t.uri; }).join('|');
      if (firma === C.firma) return;
      C.firma = firma;
      C.lista.textContent = '';
      if (!q.length) return SP.nota(C.lista, SK.t('No hay canciones en la cola.'));
      q.forEach(function (t) { C.lista.appendChild(SP.filaTema(t, null, null, true)); });
    });
  }

  // ---------- dispositivos ----------
  var icono = SP.iconoEquipo = function (t) {
    t = String(t || '').toLowerCase();
    if (t.indexOf('computer') >= 0) return 'salida';
    if (t.indexOf('tablet') >= 0 || t.indexOf('cast') >= 0) return 'tablet';
    if (t.indexOf('smartphone') >= 0 || t.indexOf('phone') >= 0) return 'celular';
    return 'altavoz';
  };
  var DV = { dlg: null, lista: null, abriendo: 0 };
  // boton: el que lo abrió (queda marcado mientras está abierto). Lo usan Spotify y Letra.
  SP.dispositivos = function (boton) {
    var cuerpo;
    boton = boton || SP.el.equipos;
    if (!SP.listo()) return;
    cuerpo = SK.el('div', 'sp-equipos-l');
    DV.lista = cuerpo;
    SP.nota(cuerpo, SK.t('Consultando…'));
    if (boton) boton.setAttribute('aria-pressed', 'true');
    DV.dlg = SK.dialogo({ titulo: SK.t('Reproducir en'), subtitulo: SK.t('Elegí dónde suena la música'), ancho: 560, arriba: 110, clase: 'sp-equipos', cuerpo: cuerpo,
      alCerrar: function () { if (boton) boton.setAttribute('aria-pressed', 'false'); DV.dlg = null; } });
    listar();
  };
  function vigente(l) { return DV.dlg && DV.lista === l; }
  function listar() {
    var l = DV.lista;
    SK.req('GET', '/me/player/devices', null, function (s, d) {
      var eq;
      if (!vigente(l)) return;
      l.textContent = '';
      if (s !== 200) return SP.nota(l, SK.msg(s));
      eq = ((d && d.devices) || []).filter(function (x) { return x && x.id; });
      if (!eq.length) return sinEquipos(l);
      eq.forEach(function (x) {
        var on = !!x.is_active, b = l.appendChild(SK.el('button', 'btn sp-equipo')), tx;
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.appendChild(SK.el('span', 'sp-equipo-ico', SK.icono(icono(x.type), 24)));
        tx = b.appendChild(SK.el('span', 'sp-equipo-tx'));
        tx.appendChild(SK.texto('span', 'sp-equipo-n', x.name));
        tx.appendChild(SK.texto('span', 'sp-equipo-s', on ? (R.d && R.d.is_playing ? SK.t('Reproduciendo ahora') : SK.t('En pausa')) : SK.t('Disponible')));
        if (on) b.appendChild(SK.el('span', 'sp-equipo-eq', SK.icono('sonando', 20)));
        b.addEventListener('click', function () { if (!on) pasar(x); });
      });
    });
  }
  function pasar(x) {
    R.pref = x.id;
    try { localStorage.setItem('sk.equipo', x.id); } catch (er) { /* sin almacenamiento */ }
    SK.req('PUT', '/me/player', { device_ids: [x.id], play: !!(R.d && R.d.is_playing) }, function (s) {
      if (s >= 200 && s < 300) {
        SK.toast(SK.t('Reproduciendo en {0}', x.name));
        if (DV.dlg) DV.dlg.cerrar();
        setTimeout(R.sondear, 600);
      } else SK.toast(SK.msg(s));
    });
  }
  function sinEquipos(l) {
    var b;
    SP.nota(l, SK.t('No hay equipos de Spotify. Abrí Spotify en la PC (con la misma cuenta).'));
    b = l.appendChild(SK.boton({ tipo: 'tonal', texto: DV.abriendo ? SK.t('Abriendo Spotify…') : SK.t('Abrir Spotify en la PC'), cierra: false, accion: function () { abrirEnPc(l); } }));
    b.classList.add('sp-nota-btn');
    b.disabled = !!DV.abriendo;
  }
  function abrirEnPc(l) {
    if (DV.abriendo) return;
    DV.abriendo = 1;
    sinEquipos(l);
    SK.lx('POST', '/api/spotify/launch', null, function (s, d) {
      var n = 0;
      if (s !== 200) {
        DV.abriendo = 0;
        if (vigente(l)) sinEquipos(l);
        return SK.toast(s === 503 && d && d.reason ? d.reason : s === 500 ? SK.t('No se pudo abrir Spotify en la PC') : SK.msg(s));
      }
      (function esperar() {
        SK.req('GET', '/me/player/devices', null, function (st, dd) {
          var hay = st === 200 && dd && (dd.devices || []).some(function (x) { return x && x.id; });
          if (hay || ++n >= 12) {
            DV.abriendo = 0;
            if (hay) { SK.toast(SK.t('Spotify se abrió en la PC')); R.sondear(); }
            else SK.toast(SK.t('Spotify no se conectó. Abrilo a mano en la PC'));
            if (vigente(l)) listar();
            return;
          }
          setTimeout(esperar, 1000);
        });
      })();
    });
  }
})();
