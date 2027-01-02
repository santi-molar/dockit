'use strict';
// Linux: dónde van los datos, el idioma, los sensores, la energía, abrir direcciones y el programa con los ayudantes.
// Los sensores se leen de /sys y /proc, sin servicio ni permisos aparte.
var fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
var RAIZ = path.join(__dirname, '..', '..'), E = process.env;

function leer(f) { try { return fs.readFileSync(f, 'utf8').trim(); } catch (e) { return ''; } }
function listar(d) { try { return fs.readdirSync(d).sort(); } catch (e) { return []; } }
function num(f, div) { var s = leer(f), n = parseFloat(s); return s && isFinite(n) ? n / (div || 1) : null; }
function redondo(n) { return n == null ? null : Math.round(n); }

// ~/.local/share/dockit. Solo la lee el usuario: guarda los inicios de sesión.
function datos(nombre) {
  var base = E.XDG_DATA_HOME, d;
  d = path.join(base && path.isAbsolute(base) ? base : path.join(os.homedir(), '.local', 'share'), nombre.toLowerCase());
  try { fs.mkdirSync(d, { recursive: true, mode: 448 }); fs.chmodSync(d, 448); } catch (e) { /* lo dirá quien escriba */ }
  return d;
}
// El idioma del sistema, en el orden en que lo miran los programas. LANGUAGE es una lista y no cuenta si el idioma es C.
function idioma(env) {
  var v = env.LC_ALL || env.LC_MESSAGES || env.LANG || '';
  if (env.LANGUAGE && v && !/^(C|POSIX)\b/.test(v)) v = env.LANGUAGE;
  return /^es(_|\.|@|:|-|$)/i.test(v) ? 'es' : 'en';
}

// ---------- El programa ----------
// El de los ayudantes (linux/src/ayudante.rs): al lado de la app, al lado del servidor o recién compilado.
function programa() {
  return [E.DOCKIT_AYUDANTE, E.DOCKIT_APP_EXE && path.join(path.dirname(E.DOCKIT_APP_EXE), 'dockit-ayudante'), path.join(RAIZ, 'dockit-ayudante'), path.join(RAIZ, 'linux', 'target', 'release', 'dockit-ayudante')].filter(function (f) {
    try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch (e) { return false; }
  })[0] || null;
}
// Lo que hay que abrir para un ayudante: { exe, args }. Falla si no está el programa.
function ayudante(nombre) {
  var f = programa();
  return f ? Promise.resolve({ exe: f, args: ['ayudante', nombre] }) : Promise.reject(new Error('Falta el programa de Dockit (linux/)'));
}
// Una orden suelta del programa (linux/src/ordenes.rs, silueta.rs): promesa con { codigo, texto }. 3: este escritorio no la tiene.
function orden1(args, op) {
  var f = programa();
  if (!f) return Promise.resolve({ codigo: -1, texto: '' });
  return new Promise(function (ok) {
    cp.execFile(f, args, Object.assign({ timeout: 15000 }, op), function (e, so) { ok({ codigo: e ? (typeof e.code === 'number' ? e.code : -1) : 0, texto: String(so || '') }); });
  });
}
function puede(cosa) { return cosa === 'energia' || cosa === 'abrir' || cosa === 'sensores' || cosa === 'adb' || !!programa(); }

// ---------- Abrir ----------
// Suelto, para que siga si se cierra Dockit.
function lanzar(exe, args, op) {
  return new Promise(function (ok) {
    var h;
    try { h = cp.spawn(exe, args, Object.assign({ detached: true, stdio: 'ignore' }, op)); } catch (e) { return ok(false); }
    h.on('error', function () { ok(false); });
    h.on('spawn', function () { h.unref(); ok(true); });
  });
}
// Lo de Dockit (DOCKIT_*) no le llega a lo que se abre.
function entornoLimpio() { var r = {}, k; for (k in E) if (!/^DOCKIT_/.test(k)) r[k] = E[k]; return r; }
function abrir(direccion) { return lanzar('xdg-open', [direccion], { env: entornoLimpio() }); }
// El programa con ese nombre está abierto. comm guarda 15 letras.
function corriendo(nombre) { return listar('/proc').some(function (p) { return /^\d+$/.test(p) && leer('/proc/' + p + '/comm').toLowerCase() === nombre.toLowerCase().slice(0, 15); }); }
function descargas() {
  var m = /^XDG_DOWNLOAD_DIR="?(.*?)"?\s*$/m.exec(leer(path.join(E.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'user-dirs.dirs'))), d = m && m[1].replace(/^\$HOME/, os.homedir());
  return d && fs.existsSync(d) ? d : [path.join(os.homedir(), 'Descargas'), path.join(os.homedir(), 'Downloads')].filter(function (x) { return fs.existsSync(x); })[0] || os.homedir();
}

// El firewall prendido y la orden que deja entrar a los dispositivos por WiFi, o null. ufw guarda ahí si está activo; firewalld es un servicio.
function firewall(puerto) {
  if (/^ENABLED=yes/m.test(leer('/etc/ufw/ufw.conf'))) return 'sudo ufw allow ' + puerto;   // TCP, y UDP para la búsqueda automática
  return corriendo('firewalld') ? 'sudo firewall-cmd --permanent --add-port={' + puerto + '/tcp,' + puerto + '/udp} && sudo firewall-cmd --reload' : null;
}

// ---------- Energía ----------
var ORDEN = { shutdown: 'poweroff', restart: 'reboot', suspend: 'suspend' };
// logind le permite apagar, reiniciar y suspender a quien está sentado en la PC. DOCKIT_SYSTEMCTL es para las pruebas.
function energia(accion) {
  return new Promise(function (ok) {
    var t = setTimeout(function () { ok(''); }, 3000);   // si en 3 s no dijo que no, está en camino
    cp.execFile(E.DOCKIT_SYSTEMCTL || 'systemctl', [ORDEN[accion]], { timeout: 15000 }, function (e, so, se) { clearTimeout(t); ok(e ? String(se || e.message).trim().slice(0, 200) || 'falló' : ''); });
  });
}

// ---------- Sensores ----------
// sys y proc se pasan en las pruebas.
var antes = null, nvidia = { t: 0, d: null, p: null, no: 0 };
function uso(proc) {
  var c = (/^cpu +(.+)$/m.exec(leer(path.join(proc, 'stat'))) || ['', ''])[1].split(' ').map(Number), total, quieto, r = null;
  if (c.length < 5) return null;
  total = c.slice(0, 8).reduce(function (a, b) { return a + b; }, 0); quieto = c[3] + c[4];
  if (antes && total > antes.total) { r = Math.min(100, Math.max(0, (1 - (quieto - antes.quieto) / (total - antes.total)) * 100)); if (total - antes.total < 20) return antes.r; }
  antes = { total: total, quieto: quieto, r: r };
  return r;
}
// Cada chip con sus temperaturas: [{ nombre, dir, temps: [{ e, n }] }].
function chips(sys) {
  var base = path.join(sys, 'class', 'hwmon');
  return listar(base).map(function (h) {
    var d = path.join(base, h);
    return { nombre: leer(path.join(d, 'name')), dir: d, temps: listar(d).map(function (f) { return /^(temp\d+)_input$/.exec(f); }).filter(Boolean).map(function (m) {
      return { e: leer(path.join(d, m[1] + '_label')), n: num(path.join(d, m[0]), 1000) };
    }).filter(function (t) { return t.n !== null && t.n > 0 && t.n < 150; }) };
  });
}
function etiqueta(c, re) { return c.temps.filter(function (t) { return re.test(t.e); })[0]; }
function mayor(c) { return c.temps.reduce(function (a, t) { return Math.max(a, t.n); }, 0) || null; }
// La del paquete; si el chip no la da, la del núcleo más caliente. Sin chip conocido, la zona térmica del procesador.
function tempCpu(l, sys) {
  var c = l.filter(function (x) { return /^(coretemp|k10temp|zenpower|cpu_thermal|cpu-thermal|scpi_sensors)$/.test(x.nombre) && x.temps.length; })[0], t, z, base = path.join(sys, 'class', 'thermal');
  if (c) { t = etiqueta(c, /^(Package id 0|Tdie|Tctl)$/); return t ? t.n : mayor(c); }
  z = listar(base).filter(function (x) { return /^(x86_pkg_temp|cpu[-_]?thermal|soc[-_]?thermal|TCPU)$/i.test(leer(path.join(base, x, 'type'))); })[0];
  t = z ? num(path.join(base, z, 'temp'), 1000) : null;
  return t > 0 && t < 150 ? t : null;
}
function reloj(sys, proc) {
  var base = path.join(sys, 'devices', 'system', 'cpu'), l = listar(base).filter(function (x) { return /^cpu\d+$/.test(x); }).map(function (x) { return num(path.join(base, x, 'cpufreq', 'scaling_cur_freq'), 1e6); }).filter(Boolean);
  if (!l.length) l = (leer(path.join(proc, 'cpuinfo')).match(/^cpu MHz\s*:.*$/mg) || []).map(function (x) { return parseFloat(x.split(':')[1]) / 1000; });
  return l.length ? Math.round(l.reduce(function (a, b) { return a + b; }, 0) / l.length * 10) / 10 : null;
}
// AMD: el controlador amdgpu lo da todo. Con dos, la de más memoria (la otra es la del procesador).
function amd(l) {
  var g = l.filter(function (c) { return c.nombre === 'amdgpu'; }).map(function (c) {
    var d = path.join(c.dir, 'device'), t = etiqueta(c, /^edge$/) || c.temps[0], h = etiqueta(c, /^junction$/), f = num(path.join(c.dir, 'freq1_input'), 1e9), w = num(path.join(c.dir, 'power1_average'), 1e6);
    if (w === null) w = num(path.join(c.dir, 'power1_input'), 1e6);
    return { vram: num(path.join(d, 'mem_info_vram_total')) || 0, g: { name: leer(path.join(d, 'product_name')) || 'AMD Radeon', edge: t ? redondo(t.n) : null, hotspot: h ? redondo(h.n) : null, load: redondo(num(path.join(d, 'gpu_busy_percent'))), clock: f === null ? null : Math.round(f * 10) / 10, power: redondo(w) } };
  }).sort(function (a, b) { return b.vram - a.vram; })[0];
  return g ? g.g : null;
}
function deNvidia(s) {
  var x = String(s || '').split('\n')[0].split(',').map(function (y) { return y.trim(); });
  function n(i) { var v = parseFloat(x[i]); return isFinite(v) ? v : null; }
  if (x.length < 5) return null;
  return { name: x[0], edge: redondo(n(1)), hotspot: null, load: redondo(n(2)), clock: n(3) === null ? null : Math.round(n(3) / 100) / 10, power: redondo(n(4)) };
}
// NVIDIA: hay que preguntarle a nvidia-smi, como mucho cada 2 s. Dormida (notebooks con dos placas) no se le pregunta: la despertaría.
function deLaNvidia(sys) {
  var base = path.join(sys, 'bus', 'pci', 'drivers', 'nvidia'), l = listar(base).filter(function (x) { return /^[0-9a-f]{4}:/.test(x); });
  if (!l.length || Date.now() < nvidia.no) return Promise.resolve(null);
  if (l.every(function (x) { return leer(path.join(base, x, 'power', 'runtime_status')) === 'suspended'; })) return Promise.resolve({ name: 'NVIDIA', edge: null, hotspot: null, load: 0, clock: null, power: null });
  if (nvidia.p) return nvidia.p;
  if (Date.now() - nvidia.t < 2000) return Promise.resolve(nvidia.d);
  return nvidia.p = new Promise(function (ok) {
    cp.execFile('nvidia-smi', ['--query-gpu=name,temperature.gpu,utilization.gpu,clocks.gr,power.draw', '--format=csv,noheader,nounits'], { timeout: 4000 }, function (e, so) {
      nvidia.p = null; nvidia.t = Date.now(); nvidia.d = e ? null : deNvidia(so);
      if (e) nvidia.no = Date.now() + 60000;   // no está instalado: se vuelve a probar al minuto
      ok(nvidia.d);
    });
  });
}
// Lo mismo que devuelve el servicio de Windows (sensors.ps1).
async function sensores(sys, proc) {
  sys = sys || '/sys'; proc = proc || '/proc';
  var l = chips(sys), fans = [], g = await deLaNvidia(sys) || amd(l), carga = uso(proc);
  l.forEach(function (c) { listar(c.dir).forEach(function (f) { var m = /^(fan\d+)_input$/.exec(f), n = m && num(path.join(c.dir, f)); if (n > 0) fans.push({ name: leer(path.join(c.dir, m[1] + '_label')) || c.nombre, value: Math.round(n), unit: 'RPM' }); }); });
  return { available: true, source: 'Linux', updated: Date.now(),
    cpu: { name: (/^model name\s*:\s*(.+)$/m.exec(leer(path.join(proc, 'cpuinfo'))) || [])[1] || null, temp: redondo(tempCpu(l, sys)), load: redondo(carga), clock: reloj(sys, proc) },
    gpu: g || { name: null, edge: null, hotspot: null, load: null, clock: null, power: null }, fans: fans };
}
// Memoria libre de verdad: la que ocupa la caché de disco también se puede usar.
function memoria(proc) {
  var s = leer(path.join(proc || '/proc', 'meminfo')), t = /^MemTotal:\s+(\d+)/m.exec(s), d = /^MemAvailable:\s+(\d+)/m.exec(s);
  return t && d ? { total: t[1] * 1024, libre: d[1] * 1024 } : { total: os.totalmem(), libre: os.freemem() };
}

// ---------- Otros programas ----------
// Donde deja Discord su canal: la carpeta de la sesión, o la que le toca si vino por Flatpak o Snap.
function canalesDiscord() {
  var r = E.XDG_RUNTIME_DIR || (process.getuid ? '/run/user/' + process.getuid() : ''), l = r ? ['', 'app/com.discordapp.Discord', 'app/com.discordapp.DiscordCanary', 'app/dev.vencord.Vesktop', '.flatpak/com.discordapp.Discord/xdg-run', '.flatpak/dev.vencord.Vesktop/xdg-run', 'snap.discord'].map(function (x) { return path.join(r, x); }) : [];
  return l.concat([E.TMPDIR, '/tmp'].filter(Boolean));
}
function orden(pid) { return leer('/proc/' + pid + '/cmdline').replace(/\0/g, ' ').trim(); }
function ejecutable(pid) { try { return fs.readlinkSync('/proc/' + pid + '/exe').replace(/ \(deleted\)$/, ''); } catch (e) { return ''; } }

module.exports = { orden1: orden1, entornoLimpio: entornoLimpio, corriendo: corriendo, descargas: descargas, datos: datos, idioma: idioma, programa: programa, ayudante: ayudante, puede: puede, lanzar: lanzar, abrir: abrir, firewall: firewall, energia: energia, sensores: sensores, memoria: memoria, deNvidia: deNvidia, canalesDiscord: canalesDiscord, orden: orden, ejecutable: ejecutable };
