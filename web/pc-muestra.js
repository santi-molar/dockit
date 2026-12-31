// La interfaz del dispositivo en modo muestra: Inicio con datos de ejemplo, para verlo a escala en la PC (/pc, Personalización;
// pc-organizar.js). Corre en un marco, antes que todo lo demás, y lo aísla: ningún pedido sale de acá, así que no sondea ni le ordena
// nada a la PC, y lo que se guarda en el navegador queda en memoria. Los ejemplos son inventados.
// La página de afuera da la configuración (SK.muestra, al cargar) y la cambia con MUESTRA.poner({ interfaz, apps, discord, cumple, plan, foto }, fn);
// fn se llama cuando ya está puesta.
(function () {
  'use strict';
  var D, n = 0, abierto = false, memoria = {}, TAPAS = ['#a8c7fa', '#ffb1c1', '#ffd166', '#8fe0a8'];
  try { D = window.parent.SK.muestra(window.frameElement); memoria['sk.idioma'] = window.parent.SK.idioma; } catch (e) { D = { interfaz: {}, apps: [] }; }
  // SK todavía no está al cargar, pero sí cuando se piden los ejemplos.

  Object.defineProperty(window, 'localStorage', { value: {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(memoria, k) ? memoria[k] : null; },
    setItem: function (k, v) { memoria[k] = String(v); }, removeItem: function (k) { delete memoria[k]; }
  } });

  // ---------- Los ejemplos ----------
  function tapa(i) { return 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><path fill="' + TAPAS[i] + '" d="M0 0h300v300H0z"/></svg>'); }
  function tema(i, nombre, artista, s) { return { id: 'm' + i, uri: 'm' + i, type: 'track', name: nombre, duration_ms: s * 1000, artists: [{ name: artista }], imagen: tapa(i % 4) }; }
  function clima() {
    var h = new Date().getHours(), horas = [], i, x;
    for (i = 1; i <= 12; i++) { x = (h + i) % 24; horas.push({ h: x, t: 22 + Math.round(7 * Math.cos((x - 15) / 12 * Math.PI)), c: 0, d: x > 6 && x < 20 ? 1 : 0 }); }
    return { ok: true, temp: 27, codigo: 0, dia: 1, hora: h, cond: 'clear', desc: SK.t('Despejado'), city: '', horas: horas, dias: [{ max: 29, min: 15, c: 0 }, { max: 30, min: 16, c: 0 }], at: Date.now() };
  }
  function nota(id, k, c, x, y, g, s, o) { o.id = id; o.k = k; o.c = c; o.x = x; o.y = y; o.g = g; o.z = +id.slice(1); o.s = s; return o; }
  function lista(l) { return l.map(function (t, i) { return { id: 't' + i, t: t, ok: false }; }); }
  var RESPUESTAS = {
    '/api/interfaz': function () { return D.interfaz; },
    '/api/apps': function () { return { apps: D.apps, v: n }; },
    '/api/weather': clima,
    '/api/pc/stats': function () { return { cpu: { load: 26, temp: 48 }, gpu: { load: 4, temp: 41 }, ram: { percent: 52, used: 17179869184 }, accesos: n }; },
    '/api/bateria': function () { return { v: 1, puesto: true, ninguno: false, l: [['buds', SK.t('Auriculares'), 50], ['mouse', 'Mouse', 62], ['teclado', SK.t('Teclado'), 73]].map(function (x) { return { id: x[0], n: x[1], t: x[0], p: x[2], c: false, ev: 0 }; }) }; },
    '/api/auth/status': function () { return { connected: true, configured: true }; },
    '/api/medios': function () { return { supported: true, hay: false }; },
    '/api/s/me/player': function () { return { item: tema(3, SK.t('Luces del puerto'), SK.t('Los Faroles'), 214), is_playing: false, progress_ms: 77000, device: { id: 'm', type: 'Computer', volume_percent: 60 }, repeat_state: 'off' }; },
    '/api/s/me/player/queue': function () { return { queue: [tema(0, 'Mareas', SK.t('Los Faroles'), 198), tema(1, 'Ruta 2', 'Norte Claro', 241), tema(2, SK.t('Sin apuro'), 'Vera Lunes', 187), tema(3, 'Terraza', SK.t('Los Faroles'), 226)] }; },
    '/api/claude': function () {
      return { supported: true, puesto: true, detalle: true, chats: [{ id: 'a', nombre: SK.t('Arreglar el buscador'), estado: 'espera', permiso: true, hace: 60, ra: 'web:main', pedido: { id: 'p', h: 'Bash', c: [['', '$ npm test -- --coverage']] } }, { id: 'b', nombre: SK.t('Página nueva'), estado: 'trabaja', hace: 240 }, { id: 'c', nombre: SK.t('Pruebas'), estado: 'listo', hace: 900, tardo: 420 }] };
    },
    '/api/claude/uso': function () {
      function pr(l) { return l.map(function (x) { return { n: x[0], t: x[1] * 1000 }; }); }
      var s = { total: 2710000, min: 560, chats: 14, ya: 6, proyectos: pr([[SK.t('tienda'), 1540], ['web', 720], ['bot', 450]]), barras: [420, 610, 180, 0, 540, 90, 870].map(function (x, i) { return { d: (new Date().getDay() + 1 + i) % 7, t: x * 1000 }; }) };
      return { activo: true, hoy: { total: 870000 }, sem: s, mes: s, cuadros: '', seguidos: 3, plan: D.plan ? { hace: 60, viejo: false, cinco: { queda: 58, en: 6600, dia: 0 }, siete: { queda: 82, en: 259200, dia: 4 } } : null };
    },
    '/api/notas': function () {
      return { v: 'm', notas: [nota('n3', 'lista', 'amarillo', 14, 20, -3, 1, { items: lista([SK.t('Comprar café'), SK.t('Pilas AA'), SK.t('Llamar a Ana')]) }),
        nota('n1', 'texto', 'rosa', 176, 24, 3, 1, { t: SK.t('Turno el martes a las 10:30') }), nota('n2', 'texto', 'celeste', 350, 60, -4, 1, { t: SK.t('Regar las plantas') })] };
    },
    '/api/discord': function () { return { state: 'ready', channel: { id: 'm', name: 'General' }, mute: false, deaf: false,
      gente: ['Ana', 'Bruno', 'Cami', 'Dante', 'Eli'].map(function (s, i) { return { id: s, n: s, f: '', mic: i === 3, ap: false, v: 100, h: i === 1 }; }) }; },
    '/api/discord/soundboard': function () { return { sounds: [SK.t('Aplausos'), SK.t('Grillos'), SK.t('Redoble'), SK.t('Bocina'), SK.t('Campana')].map(function (s, i) { return { id: i, name: s }; }) }; }
  };

  // Un pedido de mentira, con lo que usa nucleo/api.js. Contesta en el turno siguiente, como uno de verdad.
  window.XMLHttpRequest = function () { this.status = 0; this.responseText = ''; };
  window.XMLHttpRequest.prototype = {
    open: function (m, u) { this.r = m === 'GET' && RESPUESTAS[u.split('?')[0]]; },
    setRequestHeader: function () {}, getResponseHeader: function () { return null; }, abort: function () { this.onload = null; },
    send: function () {
      var x = this;
      setTimeout(function () { x.status = x.r ? 200 : 204; if (x.r) x.responseText = JSON.stringify(x.r()); if (x.onload) x.onload(); }, 0);
    }
  };

  // D.discord: abierto, como al tocar su acceso.
  function discord() { var SK = window.SK; if (!!D.discord === abierto) return; abierto = !!D.discord; if (abierto) SK.discord.abrir(); else SK.discord.cerrar(); }
  function mostrar() { discord(); window.SK.wgUso.latir(); window.SK.wgFotos.latir(); window.SK.wgMate.probar(D.cumple ? 'cumple' : ''); }   // cumple: el mate, vestido para ese día
  function dar() { D.interfaz.v = 'm' + ++n; }
  dar();
  memoria['sk.interfaz'] = JSON.stringify(D.interfaz);
  memoria['sk.accesos'] = JSON.stringify(D.apps);
  window.MUESTRA = {
    foto: function () { return D.foto; },
    poner: function (d, listo) {
      var v;
      D = d; dar(); v = D.interfaz.v;
      window.SK.pc.leer();   // si cambiaron los accesos, los vuelve a pedir
      (function pedir() { if (v !== D.interfaz.v) return; if (window.SK.interfaz().v === v) { mostrar(); if (listo) listo(); return; } window.SK.interfazPC(v); setTimeout(pedir, 15); })();   // con otro cambio en camino, espera
    },
    // Después de cargar todo (pc-muestra.html): lo mismo que nucleo/arranque.js, sin sesiones guardadas ni service worker.
    arrancar: function () {
      var SK = window.SK, raiz = SK.raiz();
      memoria['sk.clima'] = JSON.stringify(clima());
      SK.barraLateral(raiz); SK.barraInferior(raiz); SK.barrasOcultas(raiz);
      SK.ir('inicio');
      mostrar();
      SK.rep.verSesion();
    }
  };
})();
