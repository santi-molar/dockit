'use strict';
// Configuración de Dockit (config.json en la carpeta de datos). Reemplaza al .env para quien instala Dockit:
// se edita desde la página de la PC (/pc) y los módulos la leen en cada uso, así los cambios valen sin reiniciar.
// Una variable de entorno con un valor válido gana y deja ese campo fijo (desarrollo y pruebas); vacía es como si
// no estuviera, e inválida se avisa en el log y se ignora.
// Se relee del disco si cambió (por si se editó a mano), mirándolo como mucho una vez por segundo. Esquema fijo y
// validado: los campos que no cumplen se descartan y se avisa. Un archivo roto se guarda aparte antes de pisarlo.
var fs = require('fs'), path = require('path'), crypto = require('crypto'), lugares = require('../web/nucleo/lugares'), cuadricula = require('../web/nucleo/cuadricula'), mate = require('../web/nucleo/mate'), teclas = require('./teclas'), imagenes = require('./imagenes');
var file = null, firma = '', mirado = 0, guardado = vacio(), oyentes = [], version = 1, roto = false, avisados = {};
var NUM = /^-?\d{1,3}(\.\d+)?$/, ID = /^[0-9a-f]{32}$/i, ID_DISCORD = /^\d{17,20}$/, CLAVE_DISCORD = /^[\w-]{16,128}$/, PAIS = /^[A-Z]{2}$/;

// Lo que se prende y se apaga. actualizaciones: buscar versiones nuevas solo; en false está en pausa (modules/instalacion).
// pantallas: apagar y prender la de los dispositivos por cable con la PC (modules/sistema/adb.js).
var INTEGRACIONES = ['mezclador', 'temperaturas', 'medios', 'notificaciones', 'actualizaciones', 'pantallas'];
var APAGAR = { mezclador: 'DOCKIT_MIXER', temperaturas: 'DOCKIT_THERMALS', medios: 'DOCKIT_MEDIA', notificaciones: 'DOCKIT_NOTIFICATIONS', actualizaciones: 'DOCKIT_UPDATES', pantallas: 'DOCKIT_SCREENS' };   // =off
var IDIOMAS = ['auto', 'es', 'en'];   // auto: el de Windows (idioma.js)
// atajoNota: las teclas que abren la nota rápida (teclas.js); null, sin atajo.
// Cómo se ve Dockit en todos los dispositivos (/pc, Personalización). temas: los de web/styles/temas.css más el de fábrica.
// lugares: los widgets de Inicio en la tablet (web/nucleo/lugares.js); null, la distribución de fábrica.
// inicio: { tablet, celular }, los widgets y accesos en la cuadrícula de Inicio (web/nucleo/cuadricula.js); null: sale de lugares, directos y celular, los de antes.
// celular: { p: [página 1, página 2], dir1, dir2 }, los widgets de Inicio en el celular y los accesos de cada uno (hasta 15).
var TEMAS = ['dockit', 'lavanda', 'cielo', 'turquesa', 'menta', 'lima', 'durazno', 'rosa', 'grafito'], LETRAS = ['normal', 'grande'], AVISOS = ['txt', 'from', 'off'];
// reloj: el estilo del de Inicio y del de la suspensión. relojClima: si lleva el clima. 'ninguno' es de antes de la cuadrícula (ahora es no
// poner el widget): solo se lee, y en ese caso relojSus guarda el estilo.
// discordAbre: { tablet, celular }, si Discord se abre en Inicio al tocar su acceso. discord: { tablet, celular }, de qué tamaño y dónde
// (web/nucleo/cuadricula.js, abre) y, en la tablet, qué muestra: pe, las personas del canal; so, los sonidos.
// disenos: { tablet, celular }, los que guardó la persona: { a: el que está usando (0: ninguno), l: [{ id, n: nombre, o: barras ocultas, g: accesos grandes, p: páginas }] }.
var RELOJES = ['clasico', 'gordo', 'pildora', 'galleta'];   // web/nucleo/reloj.js
var SUSPENSION = [0, 5, 10, 15, 30, 60];   // minutos sin tocar el dispositivo hasta que se suspende solo; 0, nunca
// ocultar: { tablet, celular }, las barras que no se ven en Inicio (web/components/barras.js).
// pomodoro: minutos de enfoque y de descanso, y rondas.
// playlists: las del widget de Spotify, hasta 4 (ids); vacía, las primeras de la cuenta.
var ID_PLAYLIST = /^[A-Za-z0-9]{16,40}$/, MAX_PLAYLISTS = 4;
// directos: los accesos (ids) de los dos widgets de accesos directos, hasta 6 en cada uno; vacía, los primeros de la lista.
var ID_ACCESO = /^[a-z0-9-]{1,32}$/, MAX_DIRECTOS = 6, MAX_CELULAR = 15;
var POMODORO = { foco: [5, 90], corto: [1, 30], rondas: [1, 8] };   // en minutos; además, pleno: si el enfoque va en pantalla completa
// mate: el patio, el cuero, el cumpleaños ([mes, día] o null), si se viste en las otras fechas y si mira los avisos (web/nucleo/mate.js).
// fotos: las del widget (modules/fotos), hasta 20: l: [{ i: imagen, x, y: el punto que se ve, en % }]; forma, solo en 2 × 2; cada: cada cuánto
// cambia, en segundos (un día: a la medianoche).
var FORMAS = ['cuadro', 'galleta'], CADA = [30, 300, 3600, 86400], MAX_FOTOS = 20;
function fabrica() { return { tema: 'dockit', reloj: 'clasico', relojClima: true, discordAbre: { tablet: true, celular: true }, discord: { tablet: { t: 2, l: null, pe: true, so: true }, celular: { t: 2, l: null } }, letra: 'normal', avisos: 'txt', suspension: 30, inicio: { tablet: null, celular: null }, lugares: null, directos: { dir1: [], dir2: [] }, celular: lugares.celularOriginal(), ocultar: { tablet: { lateral: false, musica: false }, celular: { lateral: false, musica: false } }, disenos: { tablet: { a: 0, l: [] }, celular: { a: 0, l: [] } }, pomodoro: { foco: 25, corto: 5, rondas: 4, pleno: false }, fotos: { l: [], forma: 'cuadro', cada: 300 }, mate: Object.assign({}, mate.FABRICA), playlists: [] }; }
function vacio() { return { idioma: 'auto', interfaz: fabrica(), clima: null, spotify: { clientId: '', mercado: '' }, discord: null, mezclador: true, temperaturas: true, medios: true, notificaciones: true, actualizaciones: true, pantallas: true, atajoNota: ['alt', 'shift', 'n'], claude: { detalle: false, plan: false, permisos: false, avisos: false, seguir: false, espera: 30 } }; }
// claude: lo que se prende en Conexiones (modules/claude). Suma a v lo que venga; false si algo no vale.
function ponerClaude(v, p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return false;
  return Object.keys(v).every(function (k) {
    if (!(k in p)) return true;
    if (k === 'espera' ? [15, 30, 60].indexOf(p[k]) < 0 : typeof p[k] !== 'boolean') return false;
    v[k] = p[k];
    return true;
  });
}
function avisarUnaVez(clave, msg) { if (avisados[clave] === msg) return; avisados[clave] = msg; console.warn(new Date().toLocaleTimeString() + ' Configuración: ' + msg); }
function texto(v, max) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().slice(0, max) : ''; }
function coord(v, lim) { var n = typeof v === 'number' ? v : NUM.test(String(v)) ? parseFloat(v) : NaN; return isFinite(n) && Math.abs(n) <= lim ? Math.round(n * 1e4) / 1e4 : null; }
function clima(c) {
  if (!c || typeof c !== 'object') return null;
  var lat = coord(c.lat, 90), lon = coord(c.lon, 180);
  return lat === null || lon === null ? null : { lat: lat, lon: lon, ciudad: texto(c.ciudad, 80) };
}
// Copia con lo justo si la distribución es válida; si no, null. LoL todavía no está: el modelo lo contempla, pero no se acepta.
function lugaresValidos(e) {
  try {
    if (!lugares.valida(e) || lugares.donde(e, 'lol') || e.inv.lol) return null;
    var inv = {};
    Object.keys(e.inv).forEach(function (id) { inv[id] = [e.inv[id][0], e.inv[id][1]]; });
    return { q: e.q.map(function (c) { var r = { a: c.a ? 1 : 0, m: [c.m[0] || null, c.m[1] || null] }; if (c.t) r.t = 1; return r; }), inv: inv };
  } catch (x) { return null; }
}
// La cuadrícula de la tablet, con lo justo, o null si no cierra.
function justas(l) { return l.map(function (x) { return { id: x.id, f: x.f, c: x.c, z: x.z }; }); }   // sin lo que venga de más
function cuadriculaValida(l) { l = cuadricula.alDia(l); return cuadricula.valida(l) ? justas(l) : null; }
// Los que se guardaron cuando los accesos iban en íconos sueltos (acc1, acc2) y el celular tenía solo una segunda página para elegir.
function deAntes(i) {
  var e = i && i.lugares;
  if (e && Array.isArray(e.q) && e.q.length === 4 && e.q.every(function (c) { return c && Array.isArray(c.m) && c.m.length === 2; })) ['acc1', 'acc2'].forEach(function (id) {
    var p = lugares.donde(e, id), c = p && e.q[p.q];
    if (!p) return;
    c.m[p.h] = !lugares.donde(e, 'dir1') ? 'dir1' : !lugares.donde(e, 'dir2') ? 'dir2' : null;
    if (!c.m[p.h]) c.a = 0; else if (id === 'acc2' && c.a && p.q === 1) c.t = 1;
  });
  // Antes de la 0.6.0, que Discord se abriera al usarlo dependía de darle un lugar.
  if (e && !('discordAbre' in i) && lugaresValidos(e) && !e.inv.discord && !lugares.donde(e, 'discord')) i.discordAbre = false;
  if (i && typeof i === 'object') discordDeAntes(i, e);
  if (i && Array.isArray(i.celular)) { e = lugares.celularOriginal(); e.p[1] = i.celular; i.celular = e; }
  // Hasta la 0.6.2 las barras ocultas y que Discord se abriera eran uno solo para los dos dispositivos.
  if (i && typeof i.discordAbre === 'boolean') i.discordAbre = { tablet: i.discordAbre, celular: i.discordAbre };
  if (i && i.ocultar && typeof i.ocultar === 'object' && 'lateral' in i.ocultar) i.ocultar = { tablet: i.ocultar, celular: i.ocultar };
  return i;
}
// Discord era un widget que podía quedar fijo en la tablet: sale de ahí, y se abre en el cuarto más cercano a donde estaba.
function discordDeAntes(i, e) {
  var l = i.inicio && i.inicio.tablet, x = Array.isArray(l) && l.filter(function (y) { return y && y.id === 'discord'; })[0], p = null, q;
  if (x) { i.inicio.tablet = l.filter(function (y) { return y !== x; }); p = [x.f > 0 ? 2 : 0, x.c >= 2 ? 1 : 0]; }
  else if (!l && e && lugaresValidos(e) && (q = lugares.donde(e, 'discord'))) p = [q.q % 2 * 2, q.q < 2 ? 0 : 1];
  if (p && !('discord' in i)) { i.discord = { tablet: { t: 2, l: p } }; i.discordAbre = true; }
}
function discordLugar(d) {
  var l = d && d.l;
  if (!d || (d.t !== 1 && d.t !== 2) || (l !== null && !(Array.isArray(l) && l.length === 2 && Number.isInteger(l[0]) && l[0] >= 0 && l[0] < 4 && (l[1] === 0 || l[1] === 1)))) return null;
  return { t: d.t, l: l && l.slice() };
}
// En la tablet, además, qué muestra: sin decirlo, todo. Nada no es una opción: para eso está el simple.
function discordTablet(d) {
  var r = discordLugar(d);
  if (!r) return null;
  r.pe = !('pe' in d) || d.pe; r.so = !('so' in d) || d.so;
  return typeof r.pe === 'boolean' && typeof r.so === 'boolean' && (r.pe || r.so) ? r : null;
}
// Lo que va por dispositivo: uno o los dos, { tablet, celular }. fn(valor, dispositivo): lo que se guarda, o null si no vale.
function porDispositivo(v, p, fn) {
  var k = p && typeof p === 'object' ? ['tablet', 'celular'].filter(function (x) { return x in p; }) : [];
  return !!k.length && k.every(function (x) { var d = fn(p[x], x); if (d !== null) v[x] = d; return d !== null; });
}
function barras(o) { return o && typeof o.lateral === 'boolean' && typeof o.musica === 'boolean' ? { lateral: o.lateral, musica: o.musica } : null; }
// Los diseños de un dispositivo. Uno puede nombrar un acceso que después se borró: al usarlo se saltea. leer: vienen del archivo, y uno
// dañado no arrastra a los demás; si los manda /pc, se rechazan todos.
var MAX_DISENOS = 20;
function disenosValidos(d, cual, leer) {
  var vistos = {}, l;
  if (!d || typeof d !== 'object' || !Array.isArray(d.l) || !Number.isSafeInteger(d.a) || d.l.length > MAX_DISENOS) return null;
  l = d.l.map(function (x) {
    var n = x && texto(x.n, 24), o = x && barras(x.o), g = !!x && x.g === true, q = x && Array.isArray(x.p) ? x.p.map(cuadricula.alDia) : null, p = null;
    if (!n || !o || !Number.isSafeInteger(x.id) || x.id < 1 || vistos[x.id] || !q) return null;
    if (cual === 'tablet') p = q.length === 1 && !g && cuadricula.valida(q[0]) ? q : null;
    else if (cuadricula.celularValido({ grande: g, normal: g ? null : q, grandes: g ? q : null })) p = q;
    if (p) vistos[x.id] = 1;
    return p && { id: x.id, n: n, o: o, g: g, p: p.map(justas) };
  });
  if (leer) return { a: vistos[d.a] ? d.a : 0, l: l.filter(Boolean) };
  return l.every(Boolean) && (d.a === 0 || vistos[d.a]) ? { a: d.a, l: l } : null;
}
// Los accesos de cada widget de accesos directos: { dir1: [ids], dir2: [ids] }. Uno que se borró después no molesta: no se dibuja.
function directosValidos(p, max) {
  function lista(l) { return Array.isArray(l) && l.length <= max && l.every(function (x, i) { return typeof x === 'string' && ID_ACCESO.test(x) && l.indexOf(x) === i; }); }
  return p && typeof p === 'object' && lista(p.dir1) && lista(p.dir2) ? { dir1: p.dir1.slice(), dir2: p.dir2.slice() } : null;
}
function pomodoroValido(p) {
  var v = {};
  if (!p || typeof p !== 'object') return null;
  if (!Object.keys(POMODORO).every(function (k) { v[k] = p[k]; return Number.isInteger(p[k]) && p[k] >= POMODORO[k][0] && p[k] <= POMODORO[k][1]; })) return null;
  if ('pleno' in p) { if (typeof p.pleno !== 'boolean') return null; v.pleno = p.pleno; }   // lo de antes de la 0.8.0 no la trae
  return v;
}
function fotosValidas(p) {
  var vistas = {};
  function punto(n) { return Number.isInteger(n) && n >= 0 && n <= 100; }
  if (!p || !Array.isArray(p.l) || p.l.length > MAX_FOTOS || FORMAS.indexOf(p.forma) < 0 || CADA.indexOf(p.cada) < 0) return null;
  if (!p.l.every(function (f) { var bien = !!f && typeof f.i === 'string' && imagenes.NOMBRE.test(f.i) && !vistas[f.i] && punto(f.x) && punto(f.y); if (bien) vistas[f.i] = 1; return bien; })) return null;
  return { l: p.l.map(function (f) { return { i: f.i, x: f.x, y: f.y }; }), forma: p.forma, cada: p.cada };
}
function playlistsValidas(l) {
  return Array.isArray(l) && l.length <= MAX_PLAYLISTS && l.every(function (x, i) { return typeof x === 'string' && ID_PLAYLIST.test(x) && l.indexOf(x) === i; }) ? l.slice() : null;
}
// Las cuadrículas de Inicio: { tablet, celular }, una o las dos. null: la que corresponda.
function ponerInicio(v, p) {
  var bien = true, hay = false;
  [['tablet', cuadriculaValida], ['celular', celularNuevo]].forEach(function (x) {
    var de = p && typeof p === 'object' && x[0] in p ? p[x[0]] : undefined, l = de && x[1](de);
    if (de === undefined) return;
    hay = true;
    if (l || de === null) v.inicio[x[0]] = l; else bien = false;   // una mal armada no arrastra a la otra
  });
  return bien && hay;
}
function celularNuevo(c) {
  function paginas(p) { return p && p.map(justas); }
  function alDia(p) { return Array.isArray(p) ? p.map(cuadricula.alDia) : p; }
  if (c && typeof c === 'object') c = { grande: c.grande, normal: alDia(c.normal), grandes: alDia(c.grandes) };
  return cuadricula.celularValido(c) ? { grande: c.grande, normal: paginas(c.normal), grandes: paginas(c.grandes) } : null;
}
// Pone en v lo válido de p y devuelve los campos que no lo son.
function ponerInterfaz(v, p, leer) {
  var malos = [], l;
  if (!p || typeof p !== 'object' || Array.isArray(p)) return ['interfaz'];
  [['tema', TEMAS], ['reloj', RELOJES.concat('ninguno')], ['letra', LETRAS], ['avisos', AVISOS], ['suspension', SUSPENSION]].forEach(function (x) {
    if (!(x[0] in p)) return;
    if (x[1].indexOf(p[x[0]]) >= 0) v[x[0]] = p[x[0]]; else malos.push('interfaz.' + x[0]);
  });
  if (v.reloj !== 'ninguno') delete v.relojSus; else v.relojSus = RELOJES.indexOf(p.relojSus) >= 0 ? p.relojSus : v.relojSus || 'clasico';
  if ('relojClima' in p) { if (typeof p.relojClima === 'boolean') v.relojClima = p.relojClima; else malos.push('interfaz.relojClima'); }
  if ('discordAbre' in p && !porDispositivo(v.discordAbre, p.discordAbre, function (x) { return typeof x === 'boolean' ? x : null; })) malos.push('interfaz.discordAbre');
  if ('disenos' in p && !porDispositivo(v.disenos, p.disenos, function (x, k) { return disenosValidos(x, k, leer); })) malos.push('interfaz.disenos');
  if ('lugares' in p) { l = p.lugares === null ? null : lugaresValidos(p.lugares); if (l || p.lugares === null) v.lugares = l; else malos.push('interfaz.lugares'); }
  if ('inicio' in p && !ponerInicio(v, p.inicio)) malos.push('interfaz.inicio');
  if ('discord' in p && !porDispositivo(v.discord, p.discord, function (x, k) { return k === 'tablet' ? discordTablet(x) : discordLugar(x); })) malos.push('interfaz.discord');
  if ('directos' in p) { l = directosValidos(p.directos, MAX_DIRECTOS); if (l) v.directos = l; else malos.push('interfaz.directos'); }
  if ('celular' in p) { l = lugares.celularValido(p.celular) && directosValidos(p.celular, MAX_CELULAR); if (l) v.celular = { p: p.celular.p.map(function (x) { return x.slice(); }), dir1: l.dir1, dir2: l.dir2 }; else malos.push('interfaz.celular'); }
  if ('ocultar' in p && !porDispositivo(v.ocultar, p.ocultar, barras)) malos.push('interfaz.ocultar');
  if ('pomodoro' in p) { l = pomodoroValido(p.pomodoro); if (l) v.pomodoro = l; else malos.push('interfaz.pomodoro'); }
  if ('mate' in p) { l = p.mate; if (mate.valido(l)) v.mate = { patio: l.patio, cuero: l.cuero, cumple: l.cumple && l.cumple.slice(), fechas: l.fechas, avisos: l.avisos }; else malos.push('interfaz.mate'); }
  if ('fotos' in p) { l = fotosValidas(p.fotos); if (l) v.fotos = l; else malos.push('interfaz.fotos'); }
  if ('playlists' in p) { l = playlistsValidas(p.playlists); if (l) v.playlists = l; else malos.push('interfaz.playlists'); }
  return malos;
}
function idValido(v) { return typeof v === 'string' && ID.test(v.trim()) ? v.trim().toLowerCase() : null; }
// La app de Discord del usuario: los dos datos o nada. null si alguno no es válido.
function discordValido(d) {
  var id = d && typeof d.clientId === 'string' ? d.clientId.trim() : '', clave = d && typeof d.clientSecret === 'string' ? d.clientSecret.trim() : '';
  return ID_DISCORD.test(id) && CLAVE_DISCORD.test(clave) ? { clientId: id, clientSecret: clave } : null;
}
function paisValido(v) { return typeof v === 'string' && PAIS.test(v.trim().toUpperCase()) ? v.trim().toUpperCase() : null; }
// Del archivo: lo válido se usa y lo inválido se descarta (con aviso).
function limpiar(o) {
  var v = vacio(), s = o && o.spotify, malos = [];
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { v: v, malos: ['todo el archivo'] };
  if (o.clima != null && !(v.clima = clima(o.clima))) malos.push('clima');
  if (s && typeof s === 'object') {
    if (s.clientId && !(v.spotify.clientId = idValido(s.clientId) || '')) malos.push('spotify.clientId');
    if (s.mercado && !(v.spotify.mercado = paisValido(s.mercado) || '')) malos.push('spotify.mercado');
  } else if (s != null) malos.push('spotify');
  if (o.discord != null && !(v.discord = discordValido(o.discord))) malos.push('discord');
  if (o.idioma != null) { if (IDIOMAS.indexOf(o.idioma) >= 0) v.idioma = o.idioma; else malos.push('idioma'); }
  if ('atajoNota' in o) { if (o.atajoNota === null || teclas.global(o.atajoNota)) v.atajoNota = o.atajoNota && teclas.global(o.atajoNota); else malos.push('atajoNota'); }
  if (o.claude != null && !ponerClaude(v.claude, o.claude)) malos.push('claude');
  if (o.interfaz != null) malos = malos.concat(ponerInterfaz(v.interfaz, deAntes(o.interfaz), true));
  INTEGRACIONES.forEach(function (k) { if (k in o) { if (typeof o[k] === 'boolean') v[k] = o[k]; else malos.push(k); } });
  return { v: v, malos: malos };
}

function firmaDisco() { try { var st = fs.statSync(file); return st.mtimeMs + ':' + st.size; } catch (e) { return 'none'; } }
function leerDisco(ya) {
  var f, antes, l;
  if (!file || (!ya && Date.now() - mirado < 1000)) return guardado;
  mirado = Date.now();
  f = firmaDisco();
  if (f === firma) return guardado;
  antes = JSON.stringify(guardado);
  firma = f; roto = false;
  if (f === 'none') guardado = vacio();
  else {
    try { l = limpiar(JSON.parse(fs.readFileSync(file, 'utf8'))); }
    catch (e) {
      if (e.code === 'EBUSY' || e.code === 'EPERM') { firma = ''; return guardado; }   // bloqueado: se reintenta
      roto = true;
      avisarUnaVez('archivo', file + ' no es JSON válido; se usa lo último que se leyó bien. Al guardar desde la PC, el archivo roto queda como config.json.roto.');
      return guardado;
    }
    guardado = l.v;
    if (l.malos.length) avisarUnaVez('campos', 'en ' + file + ' se ignoró lo que no es válido: ' + l.malos.join(', ') + '.');
  }
  if (JSON.stringify(guardado) !== antes) cambio();
  return guardado;
}
function guardar() {
  var tmp = file + '.' + process.pid + '.tmp';
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (roto) { try { fs.copyFileSync(file, file + '.roto'); } catch (e) { /* ya no está */ } }
    fs.writeFileSync(tmp, JSON.stringify(guardado, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file); firma = firmaDisco(); mirado = Date.now(); roto = false; return true;
  } catch (e) { try { fs.unlinkSync(tmp); } catch (e2) { /* no llegó a crearse */ } return false; }
}
function cambio() { version++; var c = get(); oyentes.forEach(function (fn) { try { fn(c); } catch (e) { /* un oyente roto no frena a los demás */ } }); }

// Lo que fija el entorno (process.env se lee en cada llamada). Vacía = no está; inválida = se avisa y se ignora.
function entorno() {
  var E = process.env, r = {}, v;
  function hay(k) { return typeof E[k] === 'string' && E[k].trim() !== ''; }
  if (hay('DOCKIT_WX_LAT') || hay('DOCKIT_WX_LON')) {
    v = clima({ lat: E.DOCKIT_WX_LAT, lon: E.DOCKIT_WX_LON, ciudad: E.DOCKIT_WX_CITY || '' });
    if (v) r.clima = v; else avisarUnaVez('DOCKIT_WX', 'DOCKIT_WX_LAT y DOCKIT_WX_LON no son coordenadas válidas; se ignoran.');
  }
  if (hay('SPOTIFY_CLIENT_ID')) { if ((v = idValido(E.SPOTIFY_CLIENT_ID))) r.clientId = v; else avisarUnaVez('SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_ID no es un Client ID válido; se ignora.'); }
  if (hay('SPOTIFY_MARKET')) { if ((v = paisValido(E.SPOTIFY_MARKET))) r.mercado = v; else avisarUnaVez('SPOTIFY_MARKET', 'SPOTIFY_MARKET no es un país de 2 letras; se ignora.'); }
  if (hay('DISCORD_CLIENT_ID') || hay('DISCORD_CLIENT_SECRET')) {
    v = discordValido({ clientId: E.DISCORD_CLIENT_ID, clientSecret: E.DISCORD_CLIENT_SECRET });
    if (v) r.discord = v; else avisarUnaVez('DISCORD', 'DISCORD_CLIENT_ID y DISCORD_CLIENT_SECRET no son válidos; se ignoran.');
  }
  if (hay('DOCKIT_LANG')) { v = E.DOCKIT_LANG.trim().toLowerCase(); if (IDIOMAS.indexOf(v) >= 0) r.idioma = v; else avisarUnaVez('DOCKIT_LANG', 'DOCKIT_LANG tiene que ser es, en o auto; se ignora.'); }
  INTEGRACIONES.forEach(function (k) { if (E[APAGAR[k]] === 'off') r[k] = false; });
  return r;
}

function init(dir) { file = path.join(dir, 'config.json'); firma = ''; mirado = 0; guardado = vacio(); roto = false; leerDisco(true); }
// Configuración en uso (una copia): lo guardado con lo del entorno encima. fijos: los campos que manda el entorno.
// La clave de Discord no viene acá: /pc recibe esta copia entera. La pide solo su módulo, con discord().
function get() {
  var g = leerDisco(), e = entorno(), fijos = [];
  var c = { idioma: g.idioma, interfaz: JSON.parse(JSON.stringify(g.interfaz)), clima: g.clima && { lat: g.clima.lat, lon: g.clima.lon, ciudad: g.clima.ciudad }, spotify: { clientId: g.spotify.clientId, mercado: g.spotify.mercado }, discord: g.discord && { clientId: g.discord.clientId }, atajoNota: g.atajoNota && g.atajoNota.slice(), claude: Object.assign({}, g.claude) };
  INTEGRACIONES.forEach(function (k) { c[k] = g[k]; });
  if ('idioma' in e) { c.idioma = e.idioma; fijos.push('idioma'); }
  if ('clima' in e) { c.clima = e.clima; fijos.push('clima'); }
  if ('clientId' in e) { c.spotify.clientId = e.clientId; fijos.push('spotify.clientId'); }
  if ('mercado' in e) { c.spotify.mercado = e.mercado; fijos.push('spotify.mercado'); }
  if ('discord' in e) { c.discord = { clientId: e.discord.clientId }; fijos.push('discord'); }
  INTEGRACIONES.forEach(function (k) { if (k in e) { c[k] = false; fijos.push(k); } });
  c.fijos = fijos;
  return c;
}
// { clientId, clientSecret } de la app de Discord, o null. La clave no sale del servidor.
function discord() { var d = entorno().discord || leerDisco().discord; return d ? { clientId: d.clientId, clientSecret: d.clientSecret } : null; }
// Lo que necesita un dispositivo para dibujarse, con una marca de su contenido. La marca viaja en cada respuesta
// (http.js, X-Interfaz): así todos se enteran de un cambio en cualquier pantalla. Los diseños guardados son de /pc: no van.
var IU = { de: null, v: '' };
function sinDisenos(k, v) { return k === 'disenos' ? undefined : v; }
function interfaz() {
  var i = JSON.parse(JSON.stringify(leerDisco().interfaz, sinDisenos));
  i.v = marcaInterfaz();
  return i;
}
function marcaInterfaz() {
  var i = leerDisco().interfaz;
  if (IU.de !== i) IU = { de: i, v: crypto.createHash('sha1').update(JSON.stringify(i, sinDisenos)).digest('hex').slice(0, 10) };
  return IU.v;
}
// Parche parcial: { idioma, interfaz: { tema, reloj, relojClima, discordAbre, discord, disenos, letra, avisos, suspension, inicio, lugares, directos, celular, ocultar, pomodoro, fotos, playlists }, clima: {lat, lon, ciudad} | null, spotify: { clientId, mercado }, discord: { clientId, clientSecret } | null, mezclador, temperaturas, medios, notificaciones, actualizaciones, pantallas, atajoNota, claude }.
// Devuelve { error } si algo no es válido (no se guarda nada), o la configuración nueva.
function set(p) {
  var n, s, antes;
  if (!p || typeof p !== 'object' || Array.isArray(p)) return { error: 'bad_json' };
  leerDisco(true);
  n = JSON.parse(JSON.stringify(guardado));
  if ('idioma' in p) {
    if (IDIOMAS.indexOf(p.idioma) < 0) return { error: 'bad_language' };
    n.idioma = p.idioma;
  }
  if ('interfaz' in p && ponerInterfaz(n.interfaz, p.interfaz).length) return { error: 'bad_interface' };
  // «Deshacer» puede traer una foto cuya imagen ya se borró del disco: esa no vuelve.
  if (p.interfaz && 'fotos' in p.interfaz) n.interfaz.fotos.l = n.interfaz.fotos.l.filter(function (f) { return fs.existsSync(path.join(path.dirname(file), 'fotos', f.i + '.jpg')); });
  if ('claude' in p && !ponerClaude(n.claude, p.claude)) return { error: 'bad_value' };
  if ('atajoNota' in p) {
    n.atajoNota = p.atajoNota && teclas.global(p.atajoNota);
    if (p.atajoNota !== null && !n.atajoNota) return { error: 'bad_shortcut' };
  }
  if ('clima' in p) {
    if (p.clima === null) n.clima = null;
    else if (!(n.clima = clima(p.clima))) return { error: 'bad_location' };
  }
  if ('spotify' in p) {
    s = p.spotify;
    if (!s || typeof s !== 'object') return { error: 'bad_spotify' };
    if ('clientId' in s) {
      if (typeof s.clientId !== 'string' || (s.clientId.trim() && !idValido(s.clientId))) return { error: 'bad_client_id' };
      n.spotify.clientId = idValido(s.clientId) || '';
    }
    if ('mercado' in s) {
      if (typeof s.mercado !== 'string' || (s.mercado.trim() && !paisValido(s.mercado))) return { error: 'bad_market' };
      n.spotify.mercado = paisValido(s.mercado) || '';
    }
  }
  if ('discord' in p) {
    n.discord = p.discord === null ? null : discordValido(p.discord);
    if (p.discord !== null && !n.discord) return { error: ID_DISCORD.test(String((p.discord || {}).clientId).trim()) ? 'bad_discord_secret' : 'bad_discord_id' };
  }
  for (var i = 0; i < INTEGRACIONES.length; i++) {
    if (!(INTEGRACIONES[i] in p)) continue;
    if (typeof p[INTEGRACIONES[i]] !== 'boolean') return { error: 'bad_value' };
    n[INTEGRACIONES[i]] = p[INTEGRACIONES[i]];
  }
  if (JSON.stringify(n) === JSON.stringify(guardado) && !roto) return get();
  antes = guardado;
  guardado = n;
  if (file && !guardar()) { guardado = antes; return { error: 'save_failed' }; }
  if (JSON.stringify(n) !== JSON.stringify(antes)) cambio();
  return get();
}
// fn(config) cada vez que cambia lo guardado (desde /pc o editando el archivo).
function alCambiar(fn) { oyentes.push(fn); }
// Sube con cada cambio: la tablet lo ve en /api/pc/stats y vuelve a pedir lo que dependa de la configuración.
function getVersion() { return version; }

module.exports = { init: init, get: get, set: set, discord: discord, interfaz: interfaz, marcaInterfaz: marcaInterfaz, TEMAS: TEMAS, alCambiar: alCambiar, version: getVersion };
