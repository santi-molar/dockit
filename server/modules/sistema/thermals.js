'use strict';
// Puente con el servicio local de sensores (loopback) y normalización de sus lecturas.
// Fuente por defecto: el ayudante de sensors/sensors.ps1. Con DOCKIT_THERMALS_SOURCE=lhm se conserva
// el modo de respaldo que lee el servidor web de LibreHardwareMonitor.
// Módulo aislado: si el servicio no está iniciado, no tiene permisos o falla, solo esta sección queda sin datos.
var TX = require('../../idioma'), plataforma = require('../../plataforma');
var DEFAULT_HELPER_URL = 'http://127.0.0.1:8086/thermals';
var DEFAULT_LHM_URL = 'http://127.0.0.1:8085/data.json';
var TIMEOUT = 2500, TTL = 1000;
var HELPER_HINT = 'Iniciá el servicio de sensores: ejecutá sensors\\sensors.ps1 como administrador.';
var INSTALAR_HINT = 'Instalá el servicio de temperaturas en la página de la PC, en Conexiones. Si ya está, reiniciá la PC.';
var LHM_HINT = 'Modo de respaldo: abrí LibreHardwareMonitor como administrador y activá Options → Remote Web Server.';
var inflight = null, cache = null, config = require('../../config');

function source() { return String(process.env.DOCKIT_THERMALS_SOURCE || '').toLowerCase() === 'lhm' ? 'lhm' : 'helper'; }
function envName() { return source() === 'lhm' ? 'DOCKIT_THERMALS_URL' : 'DOCKIT_THERMALS_HELPER_URL'; }
function hint() { return source() === 'lhm' ? LHM_HINT : process.env.DOCKIT_APP === '1' ? INSTALAR_HINT : HELPER_HINT; }
function url() { return source() === 'lhm' ? (process.env.DOCKIT_THERMALS_URL || DEFAULT_LHM_URL) : (process.env.DOCKIT_THERMALS_HELPER_URL || DEFAULT_HELPER_URL); }
function disabled() { return !config.get().temperaturas; }   // se apaga desde la página de la PC
function loopback(u) {
  try { var x = new URL(u); return x.protocol === 'http:' && (x.hostname === '127.0.0.1' || x.hostname === 'localhost'); }
  catch (e) { return false; }
}
function where() {
  try { return new URL(url()).host; }
  catch (e) { return source() === 'lhm' ? '127.0.0.1:8085' : '127.0.0.1:8086'; }
}
// En Linux se leen directo, salvo que se pida otra fuente (también las pruebas).
function enLinux() { return plataforma.LINUX && source() === 'helper' && !process.env.DOCKIT_THERMALS_HELPER_URL; }
function supported() { return !disabled() && loopback(url()); }
function reason() {
  if (disabled()) return TX.t('Las temperaturas están desactivadas en la PC.');
  return TX.t('La dirección del servicio de sensores debe apuntar a 127.0.0.1 o localhost ({0}).', envName());
}
function fail(msg, hint) { msg = TX.t(msg); hint = hint && TX.t(hint); var e = new Error(msg); e.reason = msg; if (hint) e.hint = hint; return e; }

// Acepta coma o punto decimal y descarta unidades: "45,0 °C" -> 45. Devuelve número y unidad tal como la informa LHM.
function parseVal(src) {
  var str = String(src == null ? '' : src), m = /-?\d[\d.,]*/.exec(str), t, n, unit;
  if (!m) return { n: null, unit: '' };
  t = m[0];
  if (t.indexOf(',') >= 0 && t.indexOf('.') >= 0) {
    if (t.lastIndexOf(',') > t.lastIndexOf('.')) t = t.replace(/\./g, '').replace(',', '.');
    else t = t.replace(/,/g, '');
  } else t = t.replace(',', '.');
  n = parseFloat(t);
  unit = str.slice(m.index + m[0].length).replace(/^\s+/, '').replace(/\s+$/, '');
  return { n: isFinite(n) ? n : null, unit: unit };
}
function ghz(s) {
  var u = s.unit.toLowerCase();
  if (u.indexOf('ghz') >= 0) return s.n;
  if (u.indexOf('mhz') >= 0) return s.n / 1000;
  return s.n >= 100 ? s.n / 1000 : s.n;
}
function round0(v) { return v == null || !isFinite(v) ? null : Math.round(v); }
function round1(v) { return v == null || !isFinite(v) ? null : Math.round(v * 10) / 10; }

// Tipo de sensor: en LHM 0.9.x los nodos hoja traen "Type" (Temperature, Load, Clock, Power, Fan)
// y su ImageURL es images/transparent.png, por eso no alcanza con mirar el icono.
var TYPES = { temperature: 'temperature', load: 'load', clock: 'clock', power: 'power', fan: 'fan' };
function typeOf(node) {
  var t = TYPES[String(node.Type || '').toLowerCase()];
  if (t) return t;
  var m = /(temperature|load|clock|power|fan)/.exec(String(node.ImageURL || '').toLowerCase());
  return m ? m[1] : null;
}
// Hardware por HardwareId (/intelcpu/0, /gpu-amd/0, /motherboard, /lpc/...) o por icono (cpu.png, ati.png, ...).
function kindOf(node) {
  var id = String(node.HardwareId || '').toLowerCase(), img = String(node.ImageURL || '').toLowerCase();
  if (/\/intelcpu|\/amdcpu|\/cpu$/.test(id) || /cpu\.png$/.test(img)) return 'cpu';
  if (/\/gpu|ati\.png$|nvidia\.png$|gpu\.png$/.test(id + ' ' + img)) return 'gpu';
  if (/\/motherboard|\/lpc/.test(id) || /(mainboard|motherboard|superio)\.png$/.test(img)) return 'board';
  return null;
}
// Recorre el árbol Children de LHM: el hardware se reconoce por HardwareId y el sensor por Type.
function scan(node, hw, list, names) {
  if (!node || typeof node !== 'object') return;
  var k = kindOf(node), kind = k || hw, type = typeOf(node);
  if (k && node.Text) {
    if (k === 'cpu' && !names.cpu) names.cpu = String(node.Text);
    else if (k === 'gpu' && !names.gpu) names.gpu = String(node.Text);
  }
  if (type && node.Text != null && node.Value != null) {
    var v = parseVal(node.Value);
    if (v.n !== null) list.push({ hw: kind, type: type, name: String(node.Text), n: v.n, unit: v.unit });
  }
  if (node.Children && node.Children.length) for (var i = 0; i < node.Children.length; i++) scan(node.Children[i], kind, list, names);
}
function pick(list, hw, type, name) {
  for (var i = 0; i < list.length; i++) if (list[i].hw === hw && list[i].type === type && list[i].name === name) return list[i];
  return null;
}
function val(s, dec) { return s ? (dec ? round1(s.n) : round0(s.n)) : null; }

function normalize(root) {
  var list = [], names = { cpu: null, gpu: null }, cpuT, cpuLoad, cores, clock, edge, hot, gload, gclock, power, fans, i, total = 0;
  scan(root, null, list, names);

  cpuT = pick(list, 'cpu', 'temperature', 'CPU Package') || pick(list, 'cpu', 'temperature', 'Core (Tctl/Tdie)');
  cpuLoad = pick(list, 'cpu', 'load', 'CPU Total');
  cores = [];
  for (i = 0; i < list.length; i++) if (list[i].hw === 'cpu' && list[i].type === 'clock' && /^CPU Core #\d+/.test(list[i].name)) cores.push(list[i]);
  for (i = 0; i < cores.length; i++) total += ghz(cores[i]);
  clock = cores.length ? total / cores.length : null;

  edge = pick(list, 'gpu', 'temperature', 'GPU Core');
  hot = pick(list, 'gpu', 'temperature', 'GPU Hot Spot') || pick(list, 'gpu', 'temperature', 'GPU Hotspot');
  gload = pick(list, 'gpu', 'load', 'GPU Core');
  gclock = pick(list, 'gpu', 'clock', 'GPU Core');
  power = pick(list, 'gpu', 'power', 'GPU Package') || pick(list, 'gpu', 'power', 'GPU Core');

  fans = [];
  for (i = 0; i < list.length; i++) if (list[i].type === 'fan') fans.push({ name: list[i].name, value: round1(list[i].n), unit: list[i].unit });

  return {
    available: true,
    source: 'LibreHardwareMonitor',
    updated: Date.now(),
    cpu: { name: names.cpu, temp: val(cpuT), load: val(cpuLoad), clock: round1(clock) },
    gpu: { name: names.gpu, edge: val(edge), hotspot: val(hot), load: val(gload), clock: gclock ? round1(ghz(gclock)) : null, power: val(power) },
    fans: fans
  };
}

// El ayudante ya devuelve el esquema normalizado; solo se valida su forma antes de entregarlo.
function validHelper(j) {
  return !!j && typeof j === 'object' && j.available === true &&
    !!j.cpu && typeof j.cpu === 'object' && !!j.gpu && typeof j.gpu === 'object' && Array.isArray(j.fans);
}

// Devuelve la lectura normalizada. Una sola petición en vuelo y resultado cacheado 1 s.
function read() {
  if (!supported()) return Promise.reject(fail(reason(), disabled() ? '' : TX.t('Configurá {0} con una dirección local, por ejemplo {1}.', envName(), source() === 'lhm' ? DEFAULT_LHM_URL : DEFAULT_HELPER_URL)));
  if (enLinux()) return plataforma.linux.sensores();
  if (cache && cache.url === url() && Date.now() - cache.t < TTL) return Promise.resolve(cache.d);
  if (inflight) return inflight;
  var mode = source(), target = url();
  var p = new Promise(function (ok, no) {
    fetch(target, { signal: AbortSignal.timeout(TIMEOUT), redirect: 'error' }).then(function (r) {
      return r.text().then(function (txt) {
        var j = null;
        try { j = JSON.parse(txt); } catch (e) { j = null; }
        if (!r.ok) throw fail((j && typeof j.reason === 'string' && j.reason) || TX.t('El servicio de sensores respondió estado {0}.', r.status), (j && typeof j.hint === 'string' && j.hint) || hint());
        return j;
      });
    }).then(function (j) {
      var d;
      if (mode === 'lhm') {
        if (!j || typeof j !== 'object' || !Array.isArray(j.Children)) throw fail('LibreHardwareMonitor devolvió una respuesta inválida.', LHM_HINT);
        d = normalize(j);
      } else {
        if (!validHelper(j)) throw fail('El servicio de sensores devolvió una respuesta inválida.', hint());
        d = j;
      }
      cache = { t: Date.now(), d: d, url: target };
      ok(d);
    }).catch(function (e) {
      if (e && e.reason) { no(e); return; }
      no(fail(TX.t(mode === 'lhm' ? 'LibreHardwareMonitor no responde en {0}' : 'El servicio de sensores no responde en {0}', where()), hint()));
    });
  });
  inflight = p;
  p.then(function () { if (inflight === p) inflight = null; }, function () { if (inflight === p) inflight = null; });
  return p;
}

module.exports = { read: read, supported: supported, reason: reason };
