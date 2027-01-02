'use strict';
// Accesos rápidos configurables: lee y valida apps.json (relectura por fecha de modificación),
// extrae y cachea íconos (exe/.lnk con PowerShell, juegos de Steam, sitios) y lanza
// las entradas que no son "builtin". La tablet solo manda el id: rutas, args y URLs nunca salen
// de la PC. Sin dependencias: módulos nativos, PowerShell, reg, explorer y rundll32 del sistema.
var TX = require('../../idioma');
var fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process');
var http = require('http'), https = require('https');
var plataforma = require('../../plataforma'), escritorioLib = require('../../plataforma/escritorio');
var marcas = require('./marcas'), teclas = require('../../teclas'), atajo = teclas.atajo, codigos = teclas.codigos;

// MAX es lo que se lee y se conserva de apps.json; TOPE, hasta cuántos se pueden agregar (los que muestra Inicio).
// No bajar MAX: los accesos guardados de más se perderían al guardar.
var MAX = 20, TOPE = 16, FAVORITOS = 4, BUILTIN = ['discord', 'steam', 'valorant', 'spotify'];
// Valorant no existe para Linux.
var DEFAULTS = [
  { id: 'discord', name: 'Discord', type: 'builtin' }, { id: 'steam', name: 'Steam', type: 'builtin' },
  { id: 'valorant', name: 'Valorant', type: 'builtin' }, { id: 'spotify', name: 'Spotify', type: 'builtin' }
].filter(function (d) { return !plataforma.LINUX || d.id !== 'valorant'; });
var INCLUIDAS = { discord: ['discord', 'com.discordapp.Discord', 'discord_discord'], steam: ['steam', 'com.valvesoftware.Steam', 'steam_steam'], spotify: ['spotify', 'com.spotify.Client', 'spotify_spotify', 'spotify-launcher'] };   // sus .desktop
// Colores de marca de los accesos incluidos.
var BUILTIN_COLOR = { discord: '#5863d4', steam: '#223a50', valorant: '#fa4454', spotify: '#1ed760' };   // los del frame 01
var GRAY = '#2a2a2e', ID = /^[a-z0-9-]{1,32}$/, COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
var ICON = /^[^\\/:*?"<>|\u0000-\u001f]+\.(png|svg|jpe?g|ico)$/i, PROC = /^[A-Za-z0-9 _.()+-]{1,64}\.exe$/i;
var ICON_MIME = { '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ico': 'image/x-icon' };
var FAV_MAX = 262144, FILE_MAX = 1048576;
// Apps de Microsoft Store (tipo "appx"): AppUserModelID "Familia_editor!App", como lo da Get-StartApps.
var FONDO = /^(#[0-9a-f]{6})( color( #[0-9a-f]{6})?)?\s*$/;   // lo que deja silueta.cs junto al ícono
// Apps de Linux (tipo "desktop"): el nombre de su archivo .desktop, sin la terminación.
var DESKTOP = /^[A-Za-z0-9_.+@ ()-]{1,200}$/;
var AUMID = /^[A-Za-z0-9.-]{1,100}_[a-z0-9]{13}![A-Za-z0-9._-]{1,100}$/;
// Acciones de Windows (tipo "accion", GUIA-ESTILO.md §6): nombre por defecto, ícono de la interfaz y color.
var ACCIONES = {
  captura: { name: 'Captura', glifo: 'captura', color: '#4f5bd5' },
  bloquear: { name: 'Bloquear PC', glifo: 'candado', color: '#3f4a5c' },
  escritorio: { name: 'Escritorio', glifo: 'escritorio', color: '#2f6f73' },
  tareas: { name: 'Tareas', glifo: 'tareas', color: '#3d6b3a' },
  explorador: { name: 'Explorador', glifo: 'carpeta', color: '#9a6b12' },
  descargas: { name: 'Descargas', glifo: 'descargas', color: '#2d62a8' },
  suspender: { name: 'Suspender', glifo: 'luna', color: '#4b3f72' },
  control: { name: 'Control remoto', glifo: 'mouse', color: '#6d3f6b' }   // lo abre el dispositivo (web/screens/control): en la PC no hace nada
};
// Una acción con el nombre que le puso Dockit lo muestra en el idioma actual, aunque se haya agregado en otro.
function nombreDe(e) { var a = e.type === 'accion' && ACCIONES[e.accion]; return a && TX.esAlguno(e.name, a.name) ? TX.t(a.name) : e.name; }

// Favoritos (GUIA-ESTILO.md §6): "favoritos" en apps.json es la lista de ids marcados con estrella (como mucho 4,
// en el orden de la lista de accesos). Sin esa lista, como antes, son los 4 primeros. Marca cada entrada con favorito.
function marcarFavoritos(l, favs, warn) {
  var si = {}, n = 0;
  if (Array.isArray(favs)) favs.forEach(function (id) {
    if (typeof id !== 'string' || si[id]) return;
    if (n >= FAVORITOS) { if (warn) warn('"favoritos": como mucho ' + FAVORITOS + '; se ignora "' + id + '".'); return; }
    si[id] = 1; n++;
  });
  else l.slice(0, FAVORITOS).forEach(function (e) { si[e.id] = 1; });
  l.forEach(function (e) { e.favorito = !!si[e.id]; });
  return l;
}
function sha(s) { return crypto.createHash('sha1').update(String(s)).digest('hex'); }
function isFile(f) { try { return fs.statSync(f).isFile(); } catch (e) { return false; } }
function copy(o) { var r = {}, k; for (k in o) if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k]; return r; }

// Valida el contenido ya parseado de apps.json. Devuelve las entradas válidas (máx. MAX = 20);
// cada descarte se informa con warn('<entrada>: <motivo>').
function validate(obj, warn) {
  warn = warn || function () { };
  var out = [], seen = {}, i, a;
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.apps)) { warn('apps.json no tiene una lista "apps"; se usan los 4 accesos por defecto.'); return null; }
  for (i = 0; i < obj.apps.length; i++) {
    a = obj.apps[i];
    var tag = 'entrada ' + (i + 1) + (a && typeof a.id === 'string' ? ' ("' + a.id + '")' : '');
    if (out.length >= MAX) { warn(tag + ': se ignora, el máximo es ' + MAX + ' accesos.'); continue; }
    var r = entry(a, tag, warn);
    if (typeof r === 'string') { warn(tag + ': ' + r + '; se descarta.'); continue; }
    if (seen[r.id]) { warn(tag + ': el id "' + r.id + '" está repetido; se descarta.'); continue; }
    seen[r.id] = 1; out.push(r);
  }
  return out;
}
// Una entrada: devuelve el objeto limpio o un texto con el motivo del descarte.
function entry(a, tag, warn) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return 'no es un objeto';
  if (typeof a.id !== 'string' || !ID.test(a.id)) return 'falta "id" o no cumple [a-z0-9-] (1 a 32 caracteres)';
  var name = typeof a.name === 'string' ? a.name.trim() : '';
  if (!name) return 'falta "name"';
  if (name.length > 24) return '"name" supera los 24 caracteres';
  var r = { id: a.id, name: name, type: a.type };
  if (a.type === 'builtin') {
    if (BUILTIN.indexOf(a.id) < 0) return 'los "builtin" solo pueden ser ' + BUILTIN.join(', ');
  } else if (a.type === 'exe') {
    var p = typeof a.path === 'string' && a.path.length <= 1024 ? a.path : '', linux = plataforma.LINUX && p.charAt(0) === '/';
    p = linux ? path.posix.normalize(p) : p && path.win32.normalize(p);
    if (!linux && (!p || !/^[A-Za-z]:\\|^\\\\/.test(p))) return '"path" debe ser una ruta absoluta (ej. C:\\\\Programas\\\\app.exe)';
    var ext = path.win32.extname(p).toLowerCase();
    if (!linux && ext !== '.exe' && ext !== '.lnk') return '"path" debe terminar en .exe o .lnk';
    r.path = p;
    if (a.args != null) {
      if (!linux && ext !== '.exe') return '"args" solo se admite con .exe';
      if (!Array.isArray(a.args) || a.args.length > 32 || a.args.some(function (x) { return typeof x !== 'string' || x.length > 512; })) return '"args" debe ser una lista de textos';
      r.args = a.args.slice();
    }
    if (a.process != null) {
      if (typeof a.process !== 'string' || !PROC.test(a.process)) return '"process" debe ser un nombre de proceso como "obs64.exe"';
      r.process = a.process;
    }
  } else if (a.type === 'url') {
    var u = null;
    try { u = typeof a.url === 'string' && a.url.length <= 2048 ? new URL(a.url) : null; } catch (e) { u = null; }
    if (!u || (u.protocol !== 'http:' && u.protocol !== 'https:') || !u.hostname) return '"url" debe empezar con http:// o https://';
    r.url = u.href; r.host = u.hostname;
  } else if (a.type === 'steam') {
    var id = typeof a.appid === 'number' ? String(a.appid) : a.appid;
    if (typeof id !== 'string' || !/^[1-9][0-9]{0,9}$/.test(id)) return '"appid" debe ser numérico';
    r.appid = id;
  } else if (a.type === 'appx') {
    if (typeof a.aumid !== 'string' || !AUMID.test(a.aumid)) return '"aumid" no es el id de una app de Microsoft Store';
    r.aumid = a.aumid;
  } else if (a.type === 'desktop') {
    if (typeof a.desktop !== 'string' || !DESKTOP.test(a.desktop) || a.desktop.indexOf('..') >= 0) return '"desktop" no es el nombre de una app instalada';
    r.desktop = a.desktop;
  } else if (a.type === 'accion') {
    if (!Object.prototype.hasOwnProperty.call(ACCIONES, a.accion)) return '"accion" debe ser ' + Object.keys(ACCIONES).join(', ');
    r.accion = a.accion;
  } else if (a.type === 'teclas') {
    var tl = atajo(a.teclas);
    if (typeof tl === 'string') return tl;
    r.teclas = tl;
  } else return '"type" debe ser builtin, exe, url, steam, appx, desktop, accion o teclas';
  if (a.color != null) {
    if (typeof a.color === 'string' && COLOR.test(a.color)) r.color = a.color.toLowerCase();
    else warn(tag + ': "color" inválido (usar #rgb o #rrggbb); se usa el color por defecto.');
  }
  if (a.icon != null) {
    if (typeof a.icon === 'string' && ICON.test(a.icon) && a.icon.indexOf('..') < 0) r.icon = a.icon;
    else warn(tag + ': "icon" inválido (solo un nombre de archivo png/svg/jpg/ico dentro de la carpeta apps\\iconos de los datos); se ignora.');
  }
  // Qué ícono se usa: "si" (de la biblioteca, ver marcas.js) manda; "auto": true ignora "icon" sin borrarlo; si no, "icon" o el automático.
  if (a.si != null) {
    if (typeof a.si === 'string' && marcas.get(a.si)) r.si = a.si;
    else warn(tag + ': "si" no es un ícono de la biblioteca; se ignora.');
  }
  if (a.auto === true && !r.si) r.auto = true;
  return r;
}
// Tipo de imagen por sus primeros bytes (los íconos en caché se guardan sin extensión).
function sniff(b) {
  if (!b || b.length < 4) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return 'image/x-icon';
  if (b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp';
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  var t = b.toString('utf8', 0, Math.min(b.length, 512)).replace(/^﻿/, '').trim();
  if (t.charAt(0) === '<' && /<svg[\s>]/i.test(b.toString('utf8', 0, Math.min(b.length, 4096)))) return 'image/svg+xml';
  return null;
}

// El ícono automático lo arma PowerShell con System.Drawing (silueta.ps1 y silueta.cs, que explica cómo decide).
// Cambiar ESTILO rehace todos los que están en la caché.
var ESTILO = 'dibujo1|', PS_SILUETA = path.join(__dirname, 'silueta.ps1');
var OSCURO = '#3f3d49';   // el fondo de los que son casi negros

// El lado más grande de una imagen, por su cabecera: para quedarse con la mejor de un sitio. 0: no es una imagen que se pueda usar.
function lado(b) {
  var m = b && sniff(b), i, n = 0;
  if (m === 'image/png' && b.length > 24) return Math.max(b.readUInt32BE(16), b.readUInt32BE(20));
  if (m === 'image/gif' && b.length > 10) return Math.max(b.readUInt16LE(6), b.readUInt16LE(8));
  if (m === 'image/bmp' && b.length > 26) return Math.max(Math.abs(b.readInt32LE(18)), Math.abs(b.readInt32LE(22)));
  if (m === 'image/x-icon' && b.length > 6) { for (i = 0; i < b.readUInt16LE(4) && 8 + i * 16 <= b.length; i++) n = Math.max(n, b[6 + i * 16] || 256); return n; }
  if (m === 'image/jpeg') {
    for (i = 2; i + 9 < b.length && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2))
      if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xcf && [0xc4, 0xc8, 0xcc].indexOf(b[i + 1]) < 0) return Math.max(b.readUInt16BE(i + 5), b.readUInt16BE(i + 7));
    return 1;
  }
  return 0;
}

// Suspender la PC. Si Windows no quiere, PowerShell sale con error y queda en el registro.
var ORDEN_SUSPENDER = "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.Windows.Forms; " +
  "if (-not [System.Windows.Forms.Application]::SetSuspendState([System.Windows.Forms.PowerState]::Suspend, $false, $false)) { throw 'Windows no la suspendio' }";

// o: { file, dir, log, platform, spawn, execFile, steamPath, sitio, antesDeSuspender, ordenSuspender (solo las pruebas) }
function create(o) {
  o = o || {};
  var log = o.log || function () { }, platform = o.platform || process.platform;
  var LINUX = platform === 'linux', pc = plataforma.linux, menu = o.menu || escritorioLib.crear({ idioma: TX.actual });
  var spawn = o.spawn || cp.spawn, execFile = o.execFile || cp.execFile;
  var dir = path.resolve(o.dir), cacheDir = path.join(dir, '.cache');
  var sitio = o.sitio || function (host) { return 'https://' + host; };
  var cur = DEFAULTS.map(copy), stamp = null, FAIL = {}, PEND = {}, WARNED = {}, STEAM = o.steamPath;

  function warn(m) { log('Accesos rápidos: ' + m); }
  // Relee apps.json solo si cambió su fecha de modificación (o su tamaño).
  function list() {
    var st = null, s;
    try { st = fs.statSync(o.file); } catch (e) { st = null; }
    s = st ? st.mtimeMs + ':' + st.size : 'none';
    if (s === stamp) return cur;
    stamp = s; FAIL = {}; WARNED = {}; // al cambiar el archivo se reintentan los íconos que fallaron

    if (!st) { warn('no existe ' + o.file + '; se usan los 4 accesos por defecto.'); cur = marcarFavoritos(DEFAULTS.map(copy)); return cur; }
    var j;
    try { j = JSON.parse(fs.readFileSync(o.file, 'utf8').replace(/^﻿/, '')); }
    catch (e) { warn('apps.json no es JSON válido (' + e.message + '); se usan los 4 accesos por defecto.'); cur = marcarFavoritos(DEFAULTS.map(copy)); return cur; }
    var v = validate(j, warn);
    cur = v ? marcarFavoritos(v, j.favoritos, warn) : marcarFavoritos(DEFAULTS.map(copy));
    if (v && !v.length) warn('apps.json no tiene entradas válidas.');
    return cur;
  }
  function get(id) {
    var l = list(), i;
    for (i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  }
  function override(e) {
    if (!e.icon || e.si || e.auto) return null;
    var f = path.join(dir, e.icon), st;
    if (path.dirname(f) !== dir) return null;
    try { st = fs.statSync(f); } catch (er) { return null; }
    return st.isFile() ? { file: f, mtime: Math.round(st.mtimeMs) } : null;
  }
  // Clave del ícono automático: depende de la fuente, así que cambiar la ruta/appid/sitio lo regenera,
  // y del estilo (ESTILO). null: no hay ícono automático (la tablet muestra la inicial). En Linux, los programas sueltos no traen.
  function autoKey(e) {
    if (LINUX ? !pc.programa() || e.type === 'exe' : platform !== 'win32') return null;
    if (e.type === 'desktop') return ESTILO + 'desktop|' + e.desktop;
    if (e.type === 'exe') return ESTILO + 'exe|' + e.path.toLowerCase();
    if (e.type === 'steam') return ESTILO + 'steam|' + e.appid;
    if (e.type === 'url') return ESTILO + 'url|' + e.host.toLowerCase();
    if (e.type === 'appx') return ESTILO + 'appx|' + e.aumid.toLowerCase();
    return null;   // accion y teclas: la tablet dibuja un ícono de la interfaz (glifo)
  }
  // Lo que decidió silueta.cs: { color: el fondo, entero: es el original, a color }. null hasta que se genera el ícono.
  function colorFile(k) { return path.join(cacheDir, sha(k).slice(0, 20) + '.color'); }
  function autoFondo(k) {
    var m;
    try { m = FONDO.exec(fs.readFileSync(colorFile(k), 'utf8')); } catch (er) { return null; }
    return m && { color: oscurecer(m[1]), entero: !!m[2], manda: m[3] ? m[3].trim() : '' };
  }
  // Baja el color hasta que una silueta blanca se lea; los casi negros pasan a un gris.
  function oscurecer(c) {
    var n, rgb, i, l;
    n = parseInt(c.slice(1), 16); rgb = [n >> 16 & 255, n >> 8 & 255, n & 255];
    function lum(a) { return a.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce(function (s, v, j) { return s + v * [0.2126, 0.7152, 0.0722][j]; }, 0); }
    if (lum(rgb) < 0.012) return OSCURO;
    for (i = 0; i < 12 && (l = lum(rgb)) > 0.3; i++) rgb = rgb.map(function (v) { return Math.round(v * 0.88); });
    return '#' + rgb.map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join('');
  }
  // Un símbolo no tiene color: va el del ícono del programa, si lo hay.
  function sinColor(e) { return !!autoKey(e) && !(marcas.get(e.si) || {}).color; }
  // Color sin "color" en apps.json.
  function colorAuto(e, fondo) {
    var m = e.si && e.si !== e.id && marcas.get(e.si);   // los símbolos no tienen color: queda el del acceso
    return (m && m.color && oscurecer(m.color)) || BUILTIN_COLOR[e.id] || (e.accion && ACCIONES[e.accion].color) || (fondo && fondo.color) || GRAY;
  }
  function iconUrl(e, extra) { return '/api/apps/icon?id=' + encodeURIComponent(e.id) + '&v=' + sha(JSON.stringify(e) + '|' + extra).slice(0, 10); }
  // Lista para la tablet: sin rutas, args ni URLs de destino.
  function publicList() {
    return list().map(function (e) {
      var ov = override(e), k = autoKey(e), icon = null, fondo = null;
      if (e.icon && !ov && !e.si && !e.auto && !WARNED[e.id]) { WARNED[e.id] = 1; warn('"' + e.id + '": no se encontró ' + path.join(dir, e.icon) + '; se usa el ícono automático.'); }
      if (e.si) { icon = iconUrl(e, 'si'); if (sinColor(e) && !FAIL[k]) fondo = autoFondo(k) || {}; }
      else if (ov) icon = iconUrl(e, ov.mtime);
      else if (e.type === 'builtin') icon = 'assets/logos/' + e.id + '.svg';
      else if (k && !FAIL[k]) { icon = iconUrl(e, ESTILO); fondo = autoFondo(k) || {}; }
      // propio: un PNG propio en apps/iconos se muestra entero, sin silueta ni color de fondo (excepción de la guía §9).
      var p = { id: e.id, name: nombreDe(e), type: e.type, color: e.color || colorAuto(e, fondo),
        icon: icon, propio: !!(ov && /\.png$/i.test(ov.file)), favorito: !!e.favorito };
      if (fondo && fondo.entero && !e.si) p.entero = true;   // el ícono va a color, no en blanco: un poco más grande
      if (fondo && !fondo.color) p.falta = true;    // todavía no se generó: al llegar el ícono, hay que releer la lista
      // Acciones y atajos no tienen imagen: la tablet dibuja el ícono de la interfaz que corresponde.
      if (!icon && e.type === 'accion') p.glifo = ACCIONES[e.accion].glifo;
      if (!icon && e.type === 'teclas') p.glifo = 'teclado';
      if (e.type === 'accion') p.accion = e.accion;   // también con ícono propio: Suspender se confirma en la tablet
      if (e.type === 'teclas') p.teclas = e.teclas.slice();
      return p;
    });
  }

  // Lista para la página de la PC: la pública más qué abre cada acceso (nunca la ruta completa) y de dónde sale su ícono.
  function detalle() {
    var l = list(), pub = publicList();
    return pub.map(function (p, i) {
      var e = l[i], m = e.si && marcas.get(e.si);
      p.abre = e.type === 'exe' ? (e.path.charAt(0) === '/' ? path.posix : path.win32).basename(e.path) : e.type === 'url' ? e.host : '';
      p.fuente = e.si ? 'si' : override(e) ? 'archivo' : 'auto';
      p.si = e.si || null; p.siTitulo = m ? m.titulo : null; p.deMarca = !!(m && m.color);
      p.conArchivo = !!(e.icon && isFile(path.join(dir, e.icon)));
      p.colorFijo = !!e.color;
      return p;
    });
  }
  // Cambia cada vez que cambia apps.json: la tablet la ve en /api/pc/stats y vuelve a pedir la lista.
  function version() { list(); return sha(String(stamp)).slice(0, 8); }

  // ---- íconos ----
  function readImg(f, max) {
    try { var b = fs.readFileSync(f); return b.length && b.length <= max ? b : null; } catch (e) { return null; }
  }
  function store(k, b) {
    try { fs.mkdirSync(cacheDir, { recursive: true }); var f = path.join(cacheDir, sha(k).slice(0, 20)); fs.writeFileSync(f + '.tmp', b); fs.renameSync(f + '.tmp', f); } catch (e) { /* sin caché en disco: se sirve igual */ }
  }
  // Corre PS_SILUETA sobre src (modo 'exe' o 'img'). Devuelve el PNG o null (fallo → inicial).
  function silhouette(k, src, modo, cb) {
    try { fs.mkdirSync(cacheDir, { recursive: true }); } catch (er) { return cb(null); }
    var dst = path.join(cacheDir, sha(k).slice(0, 20) + '.ps.png'), env = copy(process.env);
    env.SD_ICON_SRC = src; env.SD_ICON_DST = dst; env.SD_ICON_MODO = modo;
    execFile(LINUX ? pc.programa() : 'powershell.exe', LINUX ? ['silueta'] : ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', PS_SILUETA],
      { windowsHide: true, timeout: 15000, env: env }, function (err) {
        var b = err ? null : readImg(dst, FILE_MAX), c = '';
        try { fs.unlinkSync(dst); } catch (er) { /* nada que borrar */ }
        try { c = fs.readFileSync(dst + '.color', 'utf8').trim(); fs.unlinkSync(dst + '.color'); } catch (er) { c = ''; }
        if (b && FONDO.test(c)) { try { fs.writeFileSync(colorFile(k), c); } catch (er) { /* sin color: queda el gris */ } }
        cb(b && sniff(b) === 'image/png' ? b : null);
      });
  }
  // Bytes ya obtenidos (Steam, favicon): pasan por un archivo temporal. SVG u otros formatos que
  // System.Drawing no lee → fallo (inicial).
  function silhouetteBytes(k, b, cb) {
    if (!lado(b) && !(LINUX && sniff(b) === 'image/svg+xml')) return cb(null);
    var src = path.join(cacheDir, sha(k).slice(0, 20) + '.src.tmp');
    try { fs.mkdirSync(cacheDir, { recursive: true }); fs.writeFileSync(src, b); } catch (er) { return cb(null); }
    silhouette(k, src, 'img', function (r) {
      try { fs.unlinkSync(src); } catch (er) { /* nada que borrar */ }
      cb(r);
    });
  }
  function fromExe(e, cb) {
    if (!isFile(e.path)) return cb(null);
    silhouette(autoKey(e), e.path, 'exe', cb);
  }
  function fromDesktop(e, cb) {
    var d = menu.uno(e.desktop), f = d && menu.icono(d.icon);
    if (!f) return cb(null);
    silhouette(autoKey(e), f, 'img', cb);
  }
  // App de Microsoft Store: el logo sin fondo del paquete (logo-appx.ps1 da la ruta); el que da Windows por shell es
  // el mosaico, con el fondo de Windows.
  var PS_LOGO_APPX = path.join(__dirname, 'logo-appx.ps1');
  function fromAppx(e, cb) {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', PS_LOGO_APPX],
      { windowsHide: true, timeout: 15000, env: Object.assign({}, process.env, { SK_AUMID: e.aumid }) }, function (err, so) {
        var p = err ? '' : String(so || '').trim().split(/\r?\n/).pop();
        if (!p || !/\.png$/i.test(p) || !isFile(p)) return cb(null);
        silhouette(autoKey(e), p, 'img', cb);
      });
  }
  function steamDir(cb) {
    if (STEAM !== undefined) return cb(STEAM);
    if (LINUX) {
      STEAM = ['.steam/steam', '.local/share/Steam', '.var/app/com.valvesoftware.Steam/.local/share/Steam', 'snap/steam/common/.local/share/Steam'].map(function (d) { return path.join(require('os').homedir(), d); }).filter(function (d) { return fs.existsSync(path.join(d, 'appcache')); })[0] || null;
      return cb(STEAM);
    }
    execFile('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { windowsHide: true, timeout: 5000 }, function (err, so) {
      var m = !err && /SteamPath\s+REG_\w+\s+(.+)/i.exec(String(so || ''));
      STEAM = m ? path.normalize(m[1].trim()) : null;
      cb(STEAM);
    });
  }
  function fromSteam(e, cb) {
    steamDir(function (sd) {
      if (!sd) return cb(null);
      var lc = path.join(sd, 'appcache', 'librarycache'), c = [path.join(lc, e.appid + '_icon.jpg')], i, a;
      // Formato nuevo: carpeta por juego; el ícono es el archivo con nombre de hash (40 hex).
      try { a = fs.readdirSync(path.join(lc, e.appid)); } catch (er) { a = []; }
      for (i = 0; i < a.length; i++) if (/^[0-9a-f]{40}\.(jpg|png|ico)$/i.test(a[i])) c.push(path.join(lc, e.appid, a[i]));
      for (i = 0; i < c.length; i++) { var b = readImg(c[i], FILE_MAX); if (b && sniff(b)) return cb(b); }
      cb(null);
    });
  }
  function download(u, left, done) {
    var mod = u.protocol === 'https:' ? https : u.protocol === 'http:' ? http : null;
    if (!mod) return done(null);
    var rq = mod.get(u, { headers: { 'User-Agent': 'Dockit', Accept: 'image/*' } }, function (res) {
      var s = res.statusCode, loc = res.headers.location;
      if (s >= 300 && s < 400 && loc && left > 0) {
        res.resume();
        var nx; try { nx = new URL(loc, u); } catch (er) { return done(null); }
        return download(nx, left - 1, done);
      }
      var ct = String(res.headers['content-type'] || ''), n = 0, a = [];
      if (s !== 200 || !/^image\//i.test(ct) || Number(res.headers['content-length'] || 0) > FAV_MAX) { res.resume(); return done(null); }
      res.on('data', function (c) { n += c.length; if (n > FAV_MAX) { rq.destroy(); return done(null); } a.push(c); });
      res.on('end', function () { if (n <= FAV_MAX) done(Buffer.concat(a)); });
      res.on('error', function () { done(null); });
    });
    rq.on('error', function () { done(null); });
    done.req = rq;
  }
  // El más grande de los dos íconos que suelen tener los sitios. Sin servicios de terceros.
  function fromUrl(e, cb) {
    Promise.all(['/apple-touch-icon.png', '/favicon.ico'].map(function (f) {
      return new Promise(function (ok) {
        var fin = false, t;
        function done(b) { if (fin) return; fin = true; clearTimeout(t); if (done.req) done.req.destroy(); ok(b); }
        t = setTimeout(function () { done(null); }, 5000);
        try { download(new URL(sitio(e.host) + f), 3, done); } catch (er) { done(null); }
      });
    })).then(function (l) { cb(lado(l[1]) > lado(l[0]) ? l[1] : l[0]); });
  }
  // Ícono de una entrada: override de apps/iconos/, caché en disco o extracción perezosa.
  // Devuelve { mime, buf } o null. Los fallos quedan en memoria hasta que cambie la entrada.
  function icon(id) {
    return new Promise(function (ok) {
      var e = get(id);
      if (!e) return ok(null);
      if (e.si) {
        var svg = { mime: 'image/svg+xml', buf: marcas.svg(e.si) };
        if (!sinColor(e) || autoFondo(autoKey(e))) return ok(svg);
        return generar(e, autoKey(e)).then(function () { ok(svg); });
      }
      var ov = override(e);
      if (ov) {
        var ob = readImg(ov.file, FILE_MAX);
        return ok(ob ? { mime: ICON_MIME[path.extname(ov.file).toLowerCase()] || sniff(ob) || 'application/octet-stream', buf: ob } : null);
      }
      var k = autoKey(e);
      if (!k) return ok(null);
      generar(e, k).then(function (b) { ok(b ? { mime: sniff(b), buf: b } : null); });
    });
  }
  // El automático, de la caché o recién hecho. Promesa con el PNG o null.
  function generar(e, k) {
    if (FAIL[k]) return Promise.resolve(null);
    var hecho = readImg(path.join(cacheDir, sha(k).slice(0, 20)), FILE_MAX);
    if (hecho && sniff(hecho)) return Promise.resolve(hecho);
    if (!PEND[k]) PEND[k] = new Promise(function (res) {
      var fn = e.type === 'exe' ? fromExe : e.type === 'desktop' ? fromDesktop : e.type === 'appx' ? fromAppx : e.type === 'steam' ? fromSteam : fromUrl;
      // exe y appx ya devuelven el PNG; Steam y los sitios devuelven la imagen original, que se convierte acá.
      var fin = e.type === 'exe' || e.type === 'appx' || e.type === 'desktop' ? res : function (b) { if (!b) return res(null); silhouetteBytes(k, b, res); };
      try { fn(e, fin); } catch (er) { res(null); }
    }).then(function (b) {
      delete PEND[k];
      if (!b || !sniff(b)) { FAIL[k] = 1; return null; }
      store(k, b);
      return b;
    });
    return PEND[k];
  }

  // El dibujo y el color para un aviso (modules/medios), con lo mismo que los accesos: la marca, por el nombre de la app; si no, el dibujo
  // separado de su fondo. b: el dibujo en blanco, o null (los que no se separan: va la inicial sobre el color que manda en su ícono).
  // color: '' si no hay o si es casi negro. pedir(): promesa con los bytes del ícono que da Windows, o null; se llama una sola vez por app.
  var SIN_FIGURA = {};
  function figura(nombre, aumid, pedir) {
    var m = nombre && (marcas.porNombre(nombre) || marcas.porNombre(nombre.replace(/^Microsoft /i, ''), true)), marca = m && { b: marcas.svg(m.slug), tipo: 'image/svg+xml', color: m.color ? vivo(m.color) : '' };
    if (LINUX) {
      if (!aumid) aumid = nombre;
      pedir = function () { var d = menu.buscar(aumid) || menu.buscar(nombre), f = d && menu.icono(d.icon); return Promise.resolve(f ? readImg(f, FILE_MAX) : null); };
    }
    if (m && m.color || (LINUX ? !pc.programa() : platform !== 'win32') || !aumid) return Promise.resolve(marca || null);
    var k = ESTILO + 'aviso|' + aumid.toLowerCase(), b = autoFondo(k) && readImg(path.join(cacheDir, sha(k).slice(0, 20)), FILE_MAX);
    function lista(b) {
      var f = b && autoFondo(k), color = f ? vivo(f.entero ? f.manda : f.color) : '';
      if (marca) { marca.color = color; return marca; }
      return f ? { b: f.entero ? null : b, tipo: 'image/png', silueta: true, color: color } : null;
    }
    if (b) return Promise.resolve(lista(b));
    if (SIN_FIGURA[k]) return Promise.resolve(lista(null));
    if (!PEND[k]) PEND[k] = pedir().then(function (src) {
      if (!src) return null;   // Windows no lo dio: con el próximo aviso se vuelve a pedir
      return new Promise(function (res) { silhouetteBytes(k, src, res); }).then(function (r) { if (r) store(k, r); else SIN_FIGURA[k] = 1; return r; });
    }).catch(function () { return null; }).then(function (r) { delete PEND[k]; return r; });
    return PEND[k].then(lista);
  }
  // El color, si se distingue del fondo del aviso; los casi negros, '' (el dispositivo pone su gris).
  function vivo(c) {
    if (!c) return '';
    c = oscurecer(c);
    var n = parseInt(c.slice(1), 16), a = [n >> 16 & 255, n >> 8 & 255, n & 255], mayor = Math.max.apply(null, a);
    return c === OSCURO || (mayor < 64 && mayor - Math.min.apply(null, a) < 48) ? '' : c;
  }

  // ---- lanzamiento (todos los tipos menos builtin: esos están en sistema/index.js) ----
  function running(name) {
    return new Promise(function (ok) {
      execFile('tasklist', ['/FI', 'IMAGENAME eq ' + name, '/NH'], { windowsHide: true, timeout: 3000 }, function (err, so) {
        ok(!err && String(so || '').toLowerCase().indexOf(name.toLowerCase()) >= 0);
      });
    });
  }
  function start(cmd, args, opt) {
    var ch = spawn(cmd, args, opt);
    if (ch && ch.on) ch.on('error', function () { /* el sistema no pudo abrirlo */ });
    if (ch && ch.unref) ch.unref();
  }
  // Abre URLs, steam:// y accesos directos sin pasar por cmd.exe (el & de una URL rompería "start").
  function shellOpen(target) { start('rundll32.exe', ['url.dll,FileProtocolHandler', target], { detached: true, stdio: 'ignore' }); }
  // Trae al frente la ventana de un programa abierto (aviso › Abrir en la PC). true si quedó al frente.
  // frente.ps1 busca la ventana con título del proceso (no MainWindowHandle, que en algunos programas es una ventana interna),
  // la restaura si está minimizada o en la bandeja y le pasa el foco aunque el servidor esté en segundo plano.
  var PS_FRENTE = path.join(__dirname, 'frente.ps1');
  function alFrente(proc) {
    return new Promise(function (ok) {
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', PS_FRENTE],
        { windowsHide: true, timeout: 8000, env: Object.assign({}, process.env, { SK_PROC: proc.replace(/\.exe$/i, '') }) },
        function (err, so) { ok(!err && /^ok\s*$/m.test(String(so || ''))); });
    });
  }
  // Atajo de teclado en la PC (teclas.ps1, SendInput sobre la ventana que esté al frente). true si se apretó.
  var PS_TECLAS = path.join(__dirname, 'teclas.ps1');
  function pulsar(t) {
    if (LINUX) return o.pulsar(codigos(t));
    return new Promise(function (ok) {
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', PS_TECLAS],
        { windowsHide: true, timeout: 8000, env: Object.assign({}, process.env, { SK_TECLAS: codigos(t).join(',') }) },
        function (err, so) { ok(!err && /^ok\s*$/m.test(String(so || ''))); });
    });
  }
  // o.antesDeSuspender(seguir): lo que hay que terminar antes (apagar las pantallas de los dispositivos). Mientras tanto, otro pedido no suma nada.
  // Las pruebas usan un simulador (DOCKIT_SUSPENDER_HELPER, un .js): nunca suspenden la PC.
  var suspendiendo = false;
  function suspender() {
    if (suspendiendo) return;
    suspendiendo = true;
    (o.antesDeSuspender || function (seguir) { seguir(); })(function () {
      var simulado = process.env.DOCKIT_SUSPENDER_HELPER;
      suspendiendo = false;
      // Sin detached: PowerShell se queda sin consola y termina enseguida, con código 0 y sin ejecutar nada.
      execFile(simulado ? process.execPath : 'powershell.exe', simulado ? [simulado] : ['-NoProfile', '-NonInteractive', '-Command', o.ordenSuspender || ORDEN_SUSPENDER],
        { windowsHide: true }, function (e, so, se) {
          if (e) log('No se pudo suspender la PC: ' + (String(se || '').trim() || e.message).replace(/\s+/g, ' ').slice(0, 300));
        });
    });
  }
  // Acciones de Windows. Bloquear no va por teclas: Win+L no se puede simular con SendInput.
  function accion(a) {
    var hecho = { status: 200, body: { ok: true } };
    if (a === 'captura') return pulsar(['shift', 'win', 's']).then(function (ok) { return ok ? hecho : { status: 500, body: { error: 'keys_failed' } }; });
    if (a === 'escritorio') return pulsar(['win', 'd']).then(function (ok) { return ok ? hecho : { status: 500, body: { error: 'keys_failed' } }; });
    if (a === 'bloquear') start('rundll32.exe', ['user32.dll,LockWorkStation'], { detached: true, stdio: 'ignore' });
    else if (a === 'tareas') start('taskmgr.exe', [], { detached: true, stdio: 'ignore' });
    else if (a === 'explorador') start('explorer.exe', [], { detached: true, stdio: 'ignore' });
    else if (a === 'descargas') start('explorer.exe', ['shell:Downloads'], { detached: true, stdio: 'ignore' });
    else if (a === 'suspender') suspender();   // contesta enseguida, sin esperar las pantallas
    else if (a !== 'control') return Promise.resolve({ status: 400, body: { error: 'bad_app' } });
    return Promise.resolve(hecho);
  }
  function abrirExe(e) {
    // windowsHide queda en false: con true, Windows le pide a los programas de escritorio que arranquen ocultos.
    if (path.win32.extname(e.path).toLowerCase() === '.lnk') start('explorer.exe', [e.path], { detached: true, stdio: 'ignore' });
    else start(e.path, e.args || [], { cwd: path.win32.dirname(e.path), detached: true, windowsHide: false, stdio: 'ignore' });
  }
  // El programa que hay que mirar para saber si ya está abierto. Las apps de la Store no lo dicen; el de Spotify se conoce,
  // y hace falta: con Spotify abierto, su acceso lleva a la pantalla de Spotify (web/screens/inicio/inicio.js).
  function procesoDe(e) {
    if (e.process) return e.process;
    return /^SpotifyAB\.SpotifyMusic_/i.test(e.aumid || '') || /(^|[\\/])spotify\.(exe|lnk)$/i.test(e.path || '') ? 'Spotify.exe' : null;
  }
  // ---------- En Linux ----------
  var BIEN = { status: 200, body: { ok: true } };
  function noEsta(e) { return { status: 404, body: { error: 'not_found', reason: TX.t('No se encontró {0} en la PC', nombreDe(e)) } }; }
  function salio(ok) { return ok ? BIEN : { status: 500, body: { error: 'launch_failed' } }; }
  // Abrir una que ya está abierta trae la suya al frente: en Linux se encarga cada app.
  function abrirDesktop(d, e) {
    var c = d && menu.orden(d);
    return c ? (o.lanzar || pc.lanzar)(c.exe, c.args, { cwd: c.cwd, env: pc.entornoLimpio() }).then(salio) : Promise.resolve(noEsta(e));
  }
  function primera(l) { return l.map(menu.uno).filter(Boolean)[0]; }
  function apretado(r) { return r === true ? BIEN : r === 'permiso' ? { status: 409, body: { error: 'permiso', reason: TX.t('Aceptá el permiso en la pantalla de la PC y volvé a tocarlo') } } : { status: 500, body: { error: 'keys_failed', reason: TX.t('No se pudo apretar el atajo en la PC') } }; }
  function accionLinux(a) {
    var abrir = o.abrir || pc.abrir;
    if (a === 'control') return Promise.resolve(BIEN);
    if (a === 'suspender') return (o.suspender ? o.suspender() : pc.energia('suspend')).then(function (e) { return e ? { status: 500, body: { error: 'launch_failed', detail: e } } : BIEN; });
    if (a === 'explorador') return abrir(require('os').homedir()).then(salio);
    if (a === 'descargas') return abrir(pc.descargas()).then(salio);
    if (a === 'tareas') return abrirDesktop(primera((/KDE/.test(process.env.XDG_CURRENT_DESKTOP || '') ? ['org.kde.plasma-systemmonitor', 'org.kde.ksysguard'] : []).concat('org.gnome.SystemMonitor', 'gnome-system-monitor', 'org.kde.plasma-systemmonitor', 'org.kde.ksysguard', 'io.missioncenter.MissionCenter', 'xfce4-taskmanager', 'mate-system-monitor', 'lxtask', 'btop', 'htop')), { name: TX.t('el monitor del sistema') });
    // La captura termina cuando la persona eligió qué: si no falló enseguida, ya se abrió.
    return Promise.race([pc.orden1(['accion', a], a === 'captura' ? { timeout: 120000 } : null)].concat(a === 'captura' ? new Promise(function (ok) { setTimeout(function () { ok({ codigo: 0 }); }, 3000); }) : [])).then(function (r) {
      if (r.codigo === 0) return BIEN;
      return a === 'escritorio' ? pulsar(['win', 'd']).then(apretado) : salio(false);
    });
  }
  function launchLinux(e, frente) {
    var incl = INCLUIDAS[e.id];
    if (e.type === 'url') return pc.abrir(e.url).then(salio);
    if (e.type === 'steam') return pc.abrir('steam://rungameid/' + e.appid).then(salio);
    if (e.type === 'accion') return accionLinux(e.accion);
    if (e.type === 'teclas') return pulsar(e.teclas).then(apretado);
    // Con Spotify abierto, su acceso lleva a la pantalla de Spotify (web/screens/inicio/inicio.js).
    if (!frente && (e.id === 'spotify' || INCLUIDAS.spotify.indexOf(e.desktop) >= 0) && pc.corriendo('spotify')) return { status: 200, body: { ok: true, already: true } };
    if (e.type === 'builtin') return incl ? abrirDesktop(primera(incl), e) : noEsta(e);
    if (e.type === 'desktop') return abrirDesktop(menu.uno(e.desktop), e);
    if (e.type !== 'exe') return { status: 400, body: { error: 'bad_app' } };
    if (e.path.charAt(0) !== '/' || !isFile(e.path)) return noEsta(e);
    return pc.lanzar(e.path, e.args || [], { cwd: path.dirname(e.path), env: pc.entornoLimpio() }).then(salio);
  }
  // frente: si ya está abierto, traer su ventana al frente; si no tiene ventana (p. ej. en la bandeja), abrirlo otra
  // vez, que en los programas de una sola instancia muestra la que ya existe.
  function launch(e, frente) {
    return Promise.resolve().then(function () {
      if (LINUX) return launchLinux(e, frente);
      if (platform !== 'win32') return { status: 503, body: { error: 'unsupported' } };
      if (e.type === 'url') { shellOpen(e.url); return { status: 200, body: { ok: true } }; }
      if (e.type === 'steam') { shellOpen('steam://rungameid/' + e.appid); return { status: 200, body: { ok: true } }; }
      var proc = procesoDe(e);
      // Store: se abre por el shell; si ya está abierta, Windows muestra la que hay.
      if (e.type === 'appx') {
        return (proc && !frente ? running(proc) : Promise.resolve(false)).then(function (already) {
          if (already) return { status: 200, body: { ok: true, already: true } };
          start('explorer.exe', ['shell:AppsFolder\\' + e.aumid], { detached: true, stdio: 'ignore' });
          return { status: 200, body: { ok: true } };
        });
      }
      if (e.type === 'accion') return accion(e.accion);
      if (e.type === 'teclas') return pulsar(e.teclas).then(function (ok) { return ok ? { status: 200, body: { ok: true } } : { status: 500, body: { error: 'keys_failed', reason: TX.t('No se pudo apretar el atajo en la PC') } }; });
      if (e.type !== 'exe') return { status: 400, body: { error: 'bad_app' } };
      if (!isFile(e.path)) return { status: 404, body: { error: 'not_found', reason: TX.t('No se encontró {0} en la PC', nombreDe(e)) } };
      return (proc ? running(proc) : Promise.resolve(false)).then(function (already) {
        if (already && !frente) return { status: 200, body: { ok: true, already: true } };
        if (already) return alFrente(proc).then(function (si) { if (!si) abrirExe(e); return { status: 200, body: { ok: true, already: true, frente: si } }; });
        abrirExe(e);
        return { status: 200, body: { ok: true } };
      });
    }).catch(function () { return { status: 500, body: { error: 'launch_failed' } }; });
  }

  // ---- edición desde la página de la PC ----
  // Apps instaladas: accesos .lnk del menú Inicio de Windows (todos los usuarios y el actual). La tablet recibe
  // una clave opaca por acceso, nunca la ruta. Se relee como mucho una vez por minuto.
  var INST = { t: 0, list: [], por: {} };
  var RUIDO = /uninstall|desinstal|readme|l[eé]eme|help|ayuda|documentation|documentaci[oó]n|manual|website|sitio web|release notes|changelog|license|licencia/i;
  function startMenus() {
    if (o.startMenus) return o.startMenus;
    var E = process.env, l = [];
    if (E.ProgramData) l.push(path.join(E.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'));
    if (E.APPDATA) l.push(path.join(E.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs'));
    return l;
  }
  // Accesos del Escritorio (del usuario, de OneDrive y el público): sin subcarpetas. En los tests, ninguno.
  function escritorios() {
    if (o.escritorios) return o.escritorios;
    if (o.startMenus) return [];
    var E = process.env, l = [];
    if (E.USERPROFILE) l.push(path.join(E.USERPROFILE, 'Desktop'));
    if (E.OneDrive) l.push(path.join(E.OneDrive, 'Desktop'), path.join(E.OneDrive, 'Escritorio'));
    if (E.PUBLIC) l.push(path.join(E.PUBLIC, 'Desktop'));
    return l;
  }
  // Apps de Microsoft Store (Get-StartApps, las que tienen "!" en el id). Se leen aparte porque tardan ~1 s;
  // la ruta las pide antes de listar (tienda()). Cada 5 min como mucho.
  var TIENDA = { t: 0, list: [], pend: null };
  function tienda() {
    if (TIENDA.t && Date.now() - TIENDA.t < 300000) return Promise.resolve(TIENDA.list);
    if (TIENDA.pend) return TIENDA.pend;
    var leer = o.startApps || function () {
      if (platform !== 'win32' || o.startMenus) return Promise.resolve([]);
      return new Promise(function (ok, mal) {
        execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | ConvertTo-Json -Compress'],
          { windowsHide: true, timeout: 15000, maxBuffer: 4194304 }, function (err, so) {
            var l; if (err) return mal(err);
            try { l = JSON.parse(String(so || '[]')); } catch (e) { return mal(e); }
            ok(Array.isArray(l) ? l : [l]);
          });
      });
    };
    TIENDA.pend = leer().then(function (l) {
      TIENDA = { t: Date.now(), pend: null, list: (l || []).filter(function (x) { return x && typeof x.Name === 'string' && typeof x.AppID === 'string' && AUMID.test(x.AppID); })
        .map(function (x) { return { name: x.Name.trim(), aumid: x.AppID }; }) };
      INST.t = 0;   // la lista de instaladas se rearma con estas
      return TIENDA.list;
    }, function () { TIENDA.pend = null; return TIENDA.list; });   // falló: queda la lista anterior y se reintenta en el próximo pedido
    return TIENDA.pend;
  }
  function installed() {
    if (!(INST.t && Date.now() - INST.t < 60000)) {
      var vistos = {}, out = [], por = {};
      var recorrer = function (d, nivel) {
        var a, i, p, st, n, ext, m, k;
        try { a = fs.readdirSync(d); } catch (e) { return; }
        for (i = 0; i < a.length; i++) {
          p = path.join(d, a[i]);
          try { st = fs.statSync(p); } catch (e) { continue; }
          if (st.isDirectory()) { if (nivel < 3) recorrer(p, nivel + 1); continue; }
          ext = path.extname(a[i]).toLowerCase();
          if (ext !== '.lnk' && ext !== '.url') continue;
          n = a[i].slice(0, -4).trim();
          if (!n || RUIDO.test(n) || vistos[n.toLowerCase()]) continue;
          m = null;
          // .url: solo los juegos de Steam (steam://rungameid/N); el resto de los enlaces web no son apps.
          if (ext === '.url') {
            try { m = /^URL=steam:\/\/rungameid\/([1-9][0-9]{0,9})\s*$/mi.exec(fs.readFileSync(p, 'utf8')); } catch (e) { m = null; }
            if (!m) continue;
          }
          vistos[n.toLowerCase()] = 1;
          k = sha('inst|' + p).slice(0, 16);
          por[k] = m ? { name: n, appid: m[1] } : { name: n, path: p };
          out.push({ key: k, name: n });
        }
      };
      startMenus().forEach(function (d) { recorrer(d, 0); });
      escritorios().forEach(function (d) { recorrer(d, 3); });   // nivel 3: sin entrar en carpetas
      if (LINUX) menu.todas().forEach(function (d) {
        var n = d.name, k;
        if (/^app\.dockit\./.test(d.id) || RUIDO.test(d.original) || vistos[n.toLowerCase()]) return;
        vistos[n.toLowerCase()] = 1; k = sha('desktop|' + d.id).slice(0, 16);
        por[k] = d.steam ? { name: n, appid: d.steam } : { name: n, desktop: d.id };
        out.push({ key: k, name: n });
      });
      TIENDA.list.forEach(function (x) {
        if (!x.name || RUIDO.test(x.name) || vistos[x.name.toLowerCase()]) return;
        vistos[x.name.toLowerCase()] = 1;
        var k = sha('appx|' + x.aumid).slice(0, 16);
        por[k] = { name: x.name, aumid: x.aumid };
        out.push({ key: k, name: x.name });
      });
      out.sort(function (x, y) { return x.name.localeCompare(y.name, 'es', { sensitivity: 'base' }); });
      INST = { t: Date.now(), list: out, por: por };
    }
    // added: ya hay un acceso con esa ruta o ese juego (se calcula en cada pedido).
    var ya = {};
    list().forEach(function (e) { if (e.path) ya['p|' + e.path.toLowerCase()] = 1; if (e.appid) ya['s|' + e.appid] = 1; if (e.aumid) ya['a|' + e.aumid] = 1; if (e.desktop) ya['d|' + e.desktop] = 1; });
    return INST.list.map(function (x) {
      var e = INST.por[x.key];
      return { key: x.key, name: x.name, added: !!(e.path ? ya['p|' + e.path.toLowerCase()] : e.aumid ? ya['a|' + e.aumid] : e.desktop ? ya['d|' + e.desktop] : ya['s|' + e.appid]) };
    });
  }
  function slug(n, usados) {
    var b = String(n).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28) || 'app', id = b, i = 2;
    while (usados[id]) id = b + '-' + i++;
    return id;
  }
  // Proceso del destino de un .lnk (para no abrir otra instancia si ya está abierta). Solo en Windows; si falla, sin proceso.
  function destino(lnk) {
    return new Promise(function (ok) {
      if (platform !== 'win32') return ok(null);
      var env = copy(process.env);
      env.SK_LNK = lnk;
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '(New-Object -ComObject WScript.Shell).CreateShortcut($env:SK_LNK).TargetPath'],
        { windowsHide: true, timeout: 5000, env: env }, function (err, so) {
          var t = err ? '' : String(so || '').trim(), b = path.win32.basename(t);
          ok(/\.exe$/i.test(t) && PROC.test(b) ? b : null);
        });
    });
  }
  // Examinar…: la ventana de Windows para elegir un .exe o .lnk. Devuelve { key, name }; la clave sirve para add. Una por vez.
  var ELEGIDOS = {}, EXAMINANDO = false, PS_EXAMINAR = path.join(__dirname, 'examinar.ps1');
  // En Linux, la ventana la abre el escritorio (portal). Vale un programa suelto o el .desktop de una app instalada.
  function examinarLinux() {
    EXAMINANDO = true;
    return pc.orden1(['elegir'], { timeout: 300000, env: Object.assign({}, process.env, { SK_TITULO: TX.t('Elegir un programa para Dockit') }) }).then(function (r) {
      var p = r.texto.trim(), d, k, n;
      EXAMINANDO = false;
      if (r.codigo) return { status: 500, body: { error: 'dialog_failed', reason: TX.t('No se pudo abrir la ventana para elegir el programa') } };
      if (!p) return { status: 200, body: { ok: true, cancelado: true } };
      if (/\.desktop$/.test(p)) d = menu.uno(path.basename(p).slice(0, -8));
      try { if (!d) { if (/\.desktop$/.test(p) || !isFile(p)) throw 0; fs.accessSync(p, fs.constants.X_OK); } } catch (e) { return { status: 400, body: { error: 'bad_file', reason: TX.t('Elegí un programa o una app instalada') } }; }
      n = d ? d.name : path.basename(p).replace(/[-_.](x86_64|amd64|linux).*$/i, '').replace(/\.(appimage|sh|bin|run)$/i, ''); k = sha('elegido|' + p).slice(0, 16);
      ELEGIDOS[k] = d ? { name: n, desktop: d.id } : { name: n, path: p };
      return { status: 200, body: { ok: true, key: k, name: n } };
    });
  }
  function examinar() {
    if (LINUX && !EXAMINANDO) return examinarLinux();
    if (LINUX) return Promise.resolve({ status: 409, body: { error: 'busy', reason: TX.t('Ya hay una ventana abierta para elegir el programa') } });
    if (platform !== 'win32') return Promise.resolve({ status: 503, body: { error: 'unsupported' } });
    if (EXAMINANDO) return Promise.resolve({ status: 409, body: { error: 'busy', reason: TX.t('Ya hay una ventana abierta para elegir el programa') } });
    EXAMINANDO = true;
    return new Promise(function (ok) {
      execFile('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', PS_EXAMINAR],
        { windowsHide: true, timeout: 300000, env: Object.assign({}, process.env, { SK_TITULO: TX.t('Elegir un programa para Dockit'), SK_FILTRO: TX.t('Programas') }) }, function (err, so) {
        var p = err ? '' : String(so || '').trim(), k, n;
        EXAMINANDO = false;
        if (err) return ok({ status: 500, body: { error: 'dialog_failed', reason: TX.t('No se pudo abrir la ventana para elegir el programa') } });
        if (!p) return ok({ status: 200, body: { ok: true, cancelado: true } });
        if (!/\.(exe|lnk)$/i.test(p) || !isFile(p)) return ok({ status: 400, body: { error: 'bad_file', reason: TX.t('Elegí un .exe o un acceso directo') } });
        n = path.win32.basename(p).slice(0, -4); k = sha('elegido|' + p).slice(0, 16);
        ELEGIDOS[k] = { name: n, path: p };
        ok({ status: 200, body: { ok: true, key: k, name: n } });
      });
    });
  }
  // Ícono propio (PNG o SVG) subido desde la PC: queda en apps/iconos/<id>-propio.<ext> y la entrada pasa a usarlo.
  function subirIcono(id, b) {
    var e = get(id), m = b && sniff(b), ext = m === 'image/png' ? 'png' : m === 'image/svg+xml' ? 'svg' : null, n;
    if (!e) return Promise.resolve({ status: 400, body: { error: 'bad_id' } });
    if (!ext) return Promise.resolve({ status: 400, body: { error: 'bad_image', reason: TX.t('El ícono tiene que ser PNG o SVG') } });
    if (b.length > FILE_MAX) return Promise.resolve({ status: 400, body: { error: 'too_big', reason: TX.t('El ícono puede pesar hasta 1 MB') } });
    n = id + '-propio.' + ext;
    try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, n + '.tmp'), b); fs.renameSync(path.join(dir, n + '.tmp'), path.join(dir, n)); }
    catch (er) { return Promise.resolve({ status: 500, body: { error: 'write_failed' } }); }
    return save([], [], [], null, [], [{ id: id, archivo: n }]);
  }
  // Guarda cambios hechos en la tablet o en la página de la PC sobre apps.json:
  //   order: ids en el orden nuevo; remove: ids a quitar; add: claves de installed().
  // Las entradas que la tablet no conoce (descartadas por validate, agregadas a mano en la PC mientras tanto) se
  // conservan al final en su orden. Se conservan tal cual los campos de cada entrada. Si apps.json existe pero no se
  // puede leer, no se escribe nada (se perdería la lista). Devuelve una promesa de { status, body }.
  // fav (opcional): la lista completa de favoritos, como mucho 4 ids que queden en la lista. Sin fav, se conservan
  // los que había (menos los quitados).
  // nuevos (opcional): accesos armados en la interfaz, solo de tipo url, accion o teclas: { type, name, url | accion | teclas }.
  // editar (opcional): [{ id, name?, color?, fuente?, si? }]; color null vuelve al automático. fuente: 'auto', 'si' (con si: clave
  // de la biblioteca) o 'archivo' (el de "icon"). archivo solo lo usa subirIcono.
  // base (opcional): la version() con la que se leyó la lista; si cambió mientras tanto → 409, para no deshacer lo del otro lado.
  // La tablet y la PC pueden guardar a la vez: cada guardado espera al anterior, porque lee, espera a PowerShell y recién escribe.
  var FILA = Promise.resolve();
  function escribir(raw) {
    fs.mkdirSync(path.dirname(o.file), { recursive: true });
    fs.writeFileSync(o.file + '.tmp', JSON.stringify(raw, null, 2) + '\n');
    fs.renameSync(o.file + '.tmp', o.file);
    stamp = null;   // releer aunque la fecha no cambie
  }
  // Si se llama como una marca, usa su ícono. Los números de los juegos son parte del nombre.
  function marcaDe(a) { return a.desktop === 'org.kde.dolphin' ||   // el administrador de archivos de KDE: la marca Dolphin es otra cosa
    ['exe', 'appx', 'desktop', 'steam', 'url'].indexOf(a.type) < 0 ? null : marcas.porNombre(a.name, a.type === 'steam'); }
  function save() {
    var a = arguments, p = FILA.then(function () { return guardar.apply(null, a); });
    FILA = p.catch(function () { /* el error lo ve quien lo pidió */ });
    return p;
  }
  function guardar(order, add, remove, fav, nuevos, editar, base) {
    if (base != null && base !== version()) return Promise.resolve({ status: 409, body: { error: 'stale', reason: TX.t('Los accesos cambiaron desde otro lado: probá de nuevo') } });
    var lista = function (x) { return x == null ? [] : x; };
    add = lista(add); remove = lista(remove); nuevos = lista(nuevos); editar = lista(editar);
    if (!Array.isArray(nuevos) || nuevos.length > MAX || !Array.isArray(editar) || editar.length > 64)
      return Promise.resolve({ status: 400, body: { error: 'bad_body' } });
    if (fav != null && !(Array.isArray(fav) && fav.length <= FAVORITOS && fav.every(function (y) { return typeof y === 'string'; })))
      return Promise.resolve({ status: 400, body: { error: 'bad_fav', reason: TX.t('Como mucho {0} favoritos', FAVORITOS) } });
    if (![order, add, remove].every(function (x) { return Array.isArray(x) && x.length <= 64 && x.every(function (y) { return typeof y === 'string'; }); }))
      return Promise.resolve({ status: 400, body: { error: 'bad_body' } });
    var raw = null, texto = null, crudo = {}, orig = [], out = [], usados = {}, quitar = {}, i, e;
    try { texto = fs.readFileSync(o.file, 'utf8'); } catch (er) { if (er.code !== 'ENOENT') return Promise.resolve({ status: 500, body: { error: 'read_failed', detail: er.message } }); }
    if (texto != null) {
      try { raw = JSON.parse(texto.replace(/^\uFEFF/, '')); } catch (er) { raw = null; }
      if (!raw || typeof raw !== 'object' || !Array.isArray(raw.apps))
        return Promise.resolve({ status: 409, body: { error: 'bad_file', reason: TX.t('apps.json tiene un error: corregilo en la PC') } });
    } else raw = { apps: DEFAULTS.map(copy) };
    raw.apps.forEach(function (a) {
      if (a && typeof a.id === 'string' && !crudo[a.id]) { crudo[a.id] = a; orig.push(a.id); }   // con ids repetidos vale el primero, como en validate
    });
    remove.forEach(function (id) { quitar[id] = 1; });
    for (i = 0; i < order.length; i++) {
      if (!crudo[order[i]] || usados[order[i]] || quitar[order[i]]) return Promise.resolve({ status: 400, body: { error: 'bad_id', id: order[i] } });
      usados[order[i]] = 1; out.push(crudo[order[i]]);
    }
    orig.forEach(function (id) { if (!usados[id] && !quitar[id]) { usados[id] = 1; out.push(crudo[id]); } });
    raw.apps.forEach(function (a) { if (!(a && typeof a.id === 'string' && crudo[a.id] === a)) out.push(a); });   // sin id o con id repetido: se conservan
    if (add.length) installed();
    var nuevas = [], vistas = {};
    for (i = 0; i < add.length; i++) {
      if (vistas[add[i]]) continue;
      vistas[add[i]] = 1;
      e = INST.por[add[i]] || ELEGIDOS[add[i]];
      if (!e) return Promise.resolve({ status: 404, body: { error: 'not_found', reason: TX.t('Ese programa ya no está en la PC') } });
      var id = slug(e.name, usados);
      usados[id] = 1;
      nuevas.push(e.desktop ? { id: id, name: e.name.slice(0, 24).trim(), type: 'desktop', desktop: e.desktop } : e.aumid ? { id: id, name: e.name.slice(0, 24).trim(), type: 'appx', aumid: e.aumid } :
        e.appid ? { id: id, name: e.name.slice(0, 24).trim(), type: 'steam', appid: e.appid } : { id: id, name: e.name.slice(0, 24).trim(), type: 'exe', path: e.path });
    }
    if (fav) for (i = 0; i < fav.length; i++) if (!crudo[fav[i]] || quitar[fav[i]]) return Promise.resolve({ status: 400, body: { error: 'bad_id', id: fav[i] } });
    // Edición: solo nombre, color e ícono, sobre la entrada tal como está en el archivo.
    for (i = 0; i < editar.length; i++) {
      var ed = editar[i], dst = ed && typeof ed.id === 'string' ? crudo[ed.id] : null, nom;
      if (!dst || quitar[ed.id]) return Promise.resolve({ status: 400, body: { error: 'bad_id', id: ed && ed.id } });
      if (ed.name != null) {
        nom = typeof ed.name === 'string' ? ed.name.trim() : '';
        if (!nom || nom.length > 24) return Promise.resolve({ status: 400, body: { error: 'bad_name', reason: TX.t('El nombre tiene que tener entre 1 y 24 letras') } });
      }
      if (ed.color !== undefined && ed.color !== null && !(typeof ed.color === 'string' && COLOR.test(ed.color))) return Promise.resolve({ status: 400, body: { error: 'bad_color' } });
      if (ed.archivo !== undefined && !(typeof ed.archivo === 'string' && ICON.test(ed.archivo))) return Promise.resolve({ status: 400, body: { error: 'bad_icon' } });
      if (ed.fuente !== undefined && (['auto', 'si', 'archivo'].indexOf(ed.fuente) < 0 || (ed.fuente === 'si' && !(typeof ed.si === 'string' && marcas.get(ed.si))) ||
        (ed.fuente === 'archivo' && !(typeof dst.icon === 'string' && ICON.test(dst.icon))))) return Promise.resolve({ status: 400, body: { error: 'bad_icon', reason: TX.t('Ese ícono no está disponible') } });
    }
    editar.forEach(function (ed) {
      var dst = crudo[ed.id];
      if (ed.name != null) dst.name = ed.name.trim();
      if (ed.color === null) delete dst.color; else if (ed.color !== undefined) dst.color = ed.color.toLowerCase();
      if (ed.archivo) dst.icon = ed.archivo;
      if (ed.fuente || ed.archivo) { delete dst.si; delete dst.auto; }
      if (ed.fuente === 'si') dst.si = ed.si;
      if (ed.fuente === 'auto' && dst.icon) dst.auto = true;   // se conserva cuál era el archivo propio
    });
    // Armados en la interfaz: se validan igual que si vinieran del archivo.
    for (i = 0; i < nuevos.length; i++) {
      var nv = nuevos[i];
      if (!nv || typeof nv !== 'object' || ['url', 'accion', 'teclas'].indexOf(nv.type) < 0) return Promise.resolve({ status: 400, body: { error: 'bad_nuevo', reason: TX.t('Tipo de acceso desconocido') } });
      var crudoN = { id: slug(nv.name || (nv.accion && ACCIONES[nv.accion] && ACCIONES[nv.accion].name) || 'acceso', usados), name: typeof nv.name === 'string' ? nv.name : '', type: nv.type };
      if (nv.type === 'url') crudoN.url = nv.url;
      if (nv.type === 'accion') { crudoN.accion = nv.accion; if (!crudoN.name && ACCIONES[nv.accion]) crudoN.name = TX.t(ACCIONES[nv.accion].name); }
      if (nv.type === 'teclas') crudoN.teclas = nv.teclas;
      var ok = entry(crudoN, 'nuevo');
      if (typeof ok === 'string') return Promise.resolve({ status: 400, body: { error: 'bad_nuevo', reason: TX.actual() === 'es' ? ok.replace(/^"(\w+)"/, '$1') : TX.t('El acceso no es válido: revisá el nombre y los datos') } });
      if (ok.teclas) crudoN.teclas = ok.teclas;   // ordenadas
      if (ok.url) crudoN.url = ok.url;
      crudoN.name = ok.name;
      usados[crudoN.id] = 1;
      nuevas.push(crudoN);
    }
    if (nuevas.length && validate({ apps: out }).length + nuevas.length > TOPE) return Promise.resolve({ status: 400, body: { error: 'too_many', reason: TX.t('El máximo es {0} accesos', TOPE) } });
    return Promise.all(nuevas.map(function (n) { return n.type === 'exe' ? (/\.exe$/i.test(n.path) ? Promise.resolve(PROC.test(path.win32.basename(n.path)) ? path.win32.basename(n.path) : null) : destino(n.path)) : Promise.resolve(null); })).then(function (procs) {
      nuevas.forEach(function (n, j) {
        var m = marcaDe(n);
        if (procs[j]) n.process = procs[j];
        if (m) n.si = m.slug;   // se llama igual que una marca: usa su ícono
      });
      raw.apps = out.concat(nuevas);
      if (texto == null) raw.marcas = true;
      if (fav) raw.favoritos = fav.filter(function (id, k) { return fav.indexOf(id) === k; });
      else if (Array.isArray(raw.favoritos)) raw.favoritos = raw.favoritos.filter(function (id) { return !quitar[id]; });
      try {
        escribir(raw);
      } catch (er) { return { status: 500, body: { error: 'write_failed', detail: er.message } }; }
      return { status: 200, body: { ok: true, apps: publicList(), v: version() } };
    });
  }

  // A los accesos que ya estaban se les busca la marca una sola vez ("marcas": true en apps.json): no a los que tienen otro ícono ni a los
  // que se pusieron en automático a mano.
  function ponerMarcas() {
    return FILA = FILA.then(function () {
      var raw;
      if (platform !== 'win32' && !LINUX) return;
      try { raw = JSON.parse(fs.readFileSync(o.file, 'utf8').replace(/^\uFEFF/, '')); } catch (er) { return; }
      if (!raw || !Array.isArray(raw.apps) || raw.marcas) return;
      raw.apps.forEach(function (a) {
        var m = a && typeof a.name === 'string' && !a.icon && !a.si && a.auto !== true ? marcaDe(a) : null;
        if (m) a.si = m.slug;
      });
      raw.marcas = true;
      escribir(raw);
    }).catch(function (er) { warn('no se pudieron buscar las marcas (' + er.message + ').'); });
  }

  return { list: list, get: get, ponerMarcas: ponerMarcas, publicList: publicList, icon: icon, figura: figura, launch: launch, installed: installed, tienda: tienda, save: save,
    detalle: detalle, version: version, examinar: examinar, subirIcono: subirIcono };
}

module.exports = { create: create, validate: validate, sniff: sniff, lado: lado, BUILTIN: BUILTIN, DEFAULTS: DEFAULTS, MAX: MAX, TOPE: TOPE };
