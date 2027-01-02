'use strict';
// Las apps instaladas en Linux: sus archivos .desktop, sus íconos y cómo se abren. Los datos vienen de carpetas del sistema y de la
// persona (XDG); Flatpak y Snap dejan los suyos en las propias.
var fs = require('fs'), os = require('os'), path = require('path');

function leer(f) { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return null; } }
function listar(d) { try { return fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return []; } }
function esArchivo(f) { try { return fs.statSync(f).isFile(); } catch (e) { return false; } }
function ejecutable(f) { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch (e) { return false; } }
function enPath(exe, env) {
  if (exe.indexOf('/') >= 0) return ejecutable(exe) ? exe : null;
  return (env.PATH || '/usr/local/bin:/usr/bin:/bin').split(':').map(function (d) { return path.join(d, exe); }).filter(ejecutable)[0] || null;
}

// El grupo [Desktop Entry] como { clave: valor }.
function partes(texto) {
  var r = {}, dentro = false;
  String(texto || '').split(/\r?\n/).forEach(function (l) {
    var m;
    if (/^\s*\[/.test(l)) { dentro = l.trim() === '[Desktop Entry]'; return; }
    if (dentro && (m = /^([A-Za-z0-9-]+(?:\[[^\]]+\])?)\s*=\s*(.*)$/.exec(l)) && r[m[1]] === undefined) r[m[1]] = m[2].trim();
  });
  return r;
}
function sinEscapes(s) { return String(s || '').replace(/\\([sntr\\])/g, function (x, c) { return { s: ' ', n: '\n', t: '\t', r: '\r', '\\': '\\' }[c]; }); }
// La línea Exec en argumentos, sin los lugares para archivos (%U y parecidos). null si no se entiende.
function argumentos(exec, d) {
  var s = sinEscapes(exec), r = [], i = 0, c, a, hay;
  while (i < s.length) {
    while (s[i] === ' ' || s[i] === '\t') i++;
    if (i >= s.length) break;
    a = ''; hay = false;
    while (i < s.length && s[i] !== ' ' && s[i] !== '\t') {
      c = s[i];
      if (c === '"') {
        for (i++; i < s.length && s[i] !== '"'; i++) { if (s[i] === '\\' && /["`$\\]/.test(s[i + 1] || '')) i++; a += s[i]; }
        if (i >= s.length) return null;
        i++; hay = true; continue;
      }
      if (c === '%') {
        i += 2;
        if (s[i - 1] === '%') { a += '%'; hay = true; }
        else if (s[i - 1] === 'c') { a += d.name; hay = true; }
        else if (s[i - 1] === 'k') { a += d.archivo; hay = true; }
        else if (s[i - 1] === 'i' && d.icon) { r.push('--icon'); a += d.icon; hay = true; }
        continue;
      }
      a += c; hay = true; i++;
    }
    if (hay) r.push(a);
  }
  return r.length ? r : null;
}

// o: { env, casa, idioma() } — en las pruebas, carpetas de mentira.
function crear(o) {
  o = o || {};
  var env = o.env || process.env, casa = o.casa || os.homedir();
  function dirs() {
    var suya = env.XDG_DATA_HOME && path.isAbsolute(env.XDG_DATA_HOME) ? env.XDG_DATA_HOME : path.join(casa, '.local/share');
    var l = [suya].concat((env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':'));
    // Si Dockit no arrancó desde el escritorio, estas pueden faltar en la lista.
    if (!o.solo) l.push(path.join(casa, '.local/share/flatpak/exports/share'), '/var/lib/flatpak/exports/share', '/var/lib/snapd/desktop', '/usr/share');
    return l.filter(function (d, i) { return d && path.isAbsolute(d) && l.indexOf(d) === i; });
  }
  function nombre(p, clave) {
    var id = o.idioma ? o.idioma() : 'es', region = (/^([a-z]+_[A-Z]+)/.exec(env.LC_ALL || env.LC_MESSAGES || env.LANG || '') || [])[1];
    return sinEscapes((region && region.indexOf(id + '_') === 0 && p[clave + '[' + region + ']']) || p[clave + '[' + id + ']'] || p[clave] || '').trim();
  }
  function entrada(id, archivo, texto) {
    var p = partes(texto), d, m;
    if (p.Type !== 'Application' || p.Hidden === 'true' || !p.Exec) return null;
    d = { id: id, archivo: archivo, name: nombre(p, 'Name'), original: sinEscapes(p.Name), icon: sinEscapes(p.Icon), oculta: p.NoDisplay === 'true', terminal: p.Terminal === 'true', dir: sinEscapes(p.Path), exec: p.Exec };
    if (!d.name) return null;
    m = /steam:\/\/rungameid\/([1-9][0-9]{0,9})\b/.exec(p.Exec); if (m) d.steam = m[1];
    var donde = (env.XDG_CURRENT_DESKTOP || '').split(':').filter(Boolean), lista = function (s) { return String(s || '').split(';').filter(Boolean); };
    if (donde.length && ((p.OnlyShowIn && !lista(p.OnlyShowIn).some(function (x) { return donde.indexOf(x) >= 0; })) || lista(p.NotShowIn).some(function (x) { return donde.indexOf(x) >= 0; }))) d.oculta = true;
    if (p.TryExec && !enPath(sinEscapes(p.TryExec), env)) d.oculta = true;
    return d;
  }
  // El archivo de un id: «kde-cosa» puede ser kde/cosa.desktop.
  function uno(id) {
    var l, i, f, t;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_.+@ ()-]{1,200}$/.test(id) || id.indexOf('..') >= 0) return null;
    for (l = dirs(), i = 0; i < l.length; i++) {
      f = path.join(l[i], 'applications', id + '.desktop'); t = leer(f);
      if (t == null && id.indexOf('-') > 0) { f = path.join(l[i], 'applications', id.replace('-', '/') + '.desktop'); t = leer(f); }
      if (t != null) return entrada(id, f, t);
    }
    return null;
  }
  // Las que muestra el menú. La primera carpeta manda: una copia en la de la persona tapa la del sistema.
  function todas() {
    var vistos = {}, r = [];
    function recorrer(d, antes, nivel) {
      listar(d).forEach(function (x) {
        var f = path.join(d, x.name), id, e;
        if (x.isDirectory()) { if (nivel < 2) recorrer(f, antes + x.name + '-', nivel + 1); return; }
        if (!/\.desktop$/.test(x.name)) return;
        id = antes + x.name.slice(0, -8);
        if (vistos[id]) return;
        vistos[id] = 1; e = entrada(id, f, leer(f));
        if (e && !e.oculta) r.push(e);
      });
    }
    dirs().forEach(function (d) { recorrer(path.join(d, 'applications'), '', 0); });
    return r;
  }
  // Por el id que da una app o, si no lo da, por su nombre.
  function buscar(quien) {
    var q = String(quien || '').replace(/\.desktop$/, ''), e = q && uno(q), l;
    if (e || !q) return e || null;
    q = q.toLowerCase(); l = todas();
    return l.filter(function (x) { return x.id.toLowerCase() === q || x.name.toLowerCase() === q || x.original.toLowerCase() === q; })[0] ||
      l.filter(function (x) { return x.id.toLowerCase().split('.').pop() === q || path.basename((argumentos(x.exec, x) || [''])[0]).toLowerCase() === q; })[0] || null;
  }

  // ---------- Íconos ----------
  // El mejor archivo para ese nombre: primero el que trae la app (hicolor), después los de los temas del sistema. SVG, o el PNG más grande.
  var TEMAS = ['hicolor', 'breeze', 'Adwaita', 'Papirus', 'gnome', 'Yaru', 'elementary-xfce', 'oxygen'], GRUPOS = ['apps', 'mimetypes', 'categories', 'legacy', 'places', 'devices'];
  function icono(n) {
    var l = [path.join(casa, '.icons')].concat(dirs().map(function (d) { return path.join(d, 'icons'); })), i, j, r;
    if (!n) return null;
    if (path.isAbsolute(n)) return esArchivo(n) ? n : null;
    n = n.replace(/\.(png|svg|xpm)$/, '');
    if (!/^[A-Za-z0-9_.+@ -]{1,200}$/.test(n)) return null;
    for (i = 0; i < TEMAS.length; i++) for (j = 0; j < l.length; j++) { r = enTema(path.join(l[j], TEMAS[i]), n); if (r) return r; }
    for (j = 0; j < l.length; j++) for (r of [n + '.svg', n + '.png']) if (esArchivo(path.join(l[j], r))) return path.join(l[j], r);
    for (r of dirs()) { r = path.join(r, 'pixmaps', n); if (esArchivo(r + '.svg')) return r + '.svg'; if (esArchivo(r + '.png')) return r + '.png'; }
    return null;
  }
  // tema/48x48/apps o tema/apps/48. Los de menos de 48 no alcanzan para dibujar uno de 128, salvo que no haya otro.
  function enTema(base, n) {
    var mejor = null, lado = 0;
    function probar(d, t) {
      var m = /^(\d+)/.exec(t), v = /^scalable/.test(t) ? 1000 : m ? +m[1] * (/@2x?$/.test(t) ? 2 : 1) : 0;
      if (/^symbolic/.test(t) || !v) return;
      if (v > lado && esArchivo(path.join(d, n + '.png'))) { mejor = path.join(d, n + '.png'); lado = v; }
      if (v + 200 > lado && esArchivo(path.join(d, n + '.svg'))) { mejor = path.join(d, n + '.svg'); lado = v + 200; }
    }
    listar(base).forEach(function (x) {
      var d = path.join(base, x.name);
      if (/^(\d|scalable)/.test(x.name)) GRUPOS.forEach(function (g) { probar(path.join(d, g), x.name); });
      else if (GRUPOS.indexOf(x.name) >= 0) listar(d).forEach(function (t) { probar(path.join(d, t.name), t.name); });
    });
    return mejor;
  }

  // ---------- Abrir ----------
  // { exe, args, cwd } para esa entrada, o null. Las de terminal necesitan una.
  function orden(d) {
    var a = argumentos(d.exec, d), t;
    if (!a) return null;
    if (d.terminal) {
      t = [['xdg-terminal-exec'], ['x-terminal-emulator', '-e'], ['gnome-terminal', '--'], ['konsole', '-e'], ['xfce4-terminal', '-x'], ['kitty'], ['alacritty', '-e'], ['foot'], ['xterm', '-e']].filter(function (x) { return enPath(x[0], env); })[0];
      if (!t) return null;
      a = t.concat(a);
    }
    if (!enPath(a[0], env)) return null;
    return { exe: a[0], args: a.slice(1), cwd: d.dir && fs.existsSync(d.dir) ? d.dir : casa };
  }
  return { uno: uno, todas: todas, buscar: buscar, icono: icono, orden: orden, enPath: function (x) { return enPath(x, env); } };
}
module.exports = { crear: crear, partes: partes, argumentos: argumentos };
