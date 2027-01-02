'use strict';
// Puente entre el servidor (audio/index.js) y el ayudante de Windows (mixer.ps1).
// Operaciones del ayudante: list, volume, mute, devices y setdefault. Va en un proceso
// aparte, que se abre al precalentar el servidor (una vez) o al usarlo, y se cierra a los 10 min sin uso: ocupa unos 70 MB. Si falla o se cuelga, Spotify y el resto de Dockit siguen igual.
var TX = require('../../idioma');
var cp = require('child_process'), path = require('path'), readline = require('readline'), config = require('../../config'), plataforma = require('../../plataforma');

var SCRIPT = path.join(__dirname, 'mixer.ps1');
var HELPER = process.env.DOCKIT_MIXER_HELPER || ''; // solo para pruebas: reemplaza a PowerShell por un simulador
var SIN_USO = HELPER && +process.env.DOCKIT_MIXER_IDLE || 10 * 60 * 1000;
var child = null, ready = false, pending = {}, seq = 0, errTail = '', idle = null, lastExit = 0, tibio = false;

// Se apaga desde la página de la PC (config.mezclador); el ayudante abierto se cierra al apagarlo.
function supported() { return config.get().mezclador && (plataforma.WIN || !!HELPER || (plataforma.LINUX && !!plataforma.linux.programa())); }
function reason() { return !config.get().mezclador ? TX.t('El mezclador está desactivado en la PC.') : TX.t('El mezclador no está disponible en esta PC.'); }
config.alCambiar(function (c) { if (!c.mezclador) stop(); });
function fail(code, detail) { var e = new Error(detail || code); e.code = code; return e; }

// Un cierre pedido (apagarlo desde la PC, inactividad) no cuenta como caída: el próximo pedido abre otro enseguida, sin esperar a que este termine.
function stop() {
  var c = child;
  clearTimeout(idle); idle = null;
  child = null; ready = false; lastExit = 0;
  if (c) { try { c.kill(); } catch (e) { /* ya terminó */ } }
  dropAll(fail('helper_failed', TX.t('El ayudante del mezclador se cerró')));
}
// Cuenta desde la última respuesta, así uno colgado también se cierra. Si justo hay un pedido, lo espera.
function contar() {
  clearTimeout(idle);
  idle = setTimeout(function () { if (Object.keys(pending).length) idle = setTimeout(stop, 25000); else stop(); }, SIN_USO);
}
function dropAll(err) { var k; for (k in pending) { clearTimeout(pending[k].t); pending[k].no(err); } pending = {}; }

function start() {
  ready = false; errTail = '';
  var c = HELPER ? cp.spawn(process.execPath, [HELPER], { stdio: ['pipe', 'pipe', 'pipe'] })
    : plataforma.LINUX ? cp.spawn(plataforma.linux.programa(), ['ayudante', 'audio'], { stdio: ['pipe', 'pipe', 'pipe'] })
    : cp.spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  child = c; contar();
  readline.createInterface({ input: c.stdout }).on('line', function (l) {
    var m; if (child !== c) return;
    try { m = JSON.parse(l); } catch (e) { return; }
    contar();
    if (m.ready) { ready = true; return; }
    var p = pending[m.id]; if (!p) return;
    clearTimeout(p.t); delete pending[m.id]; p.ok(traducir(m));
  });
  c.stderr.on('data', function (d) { if (child === c) errTail = (errTail + d).slice(-400); });
  c.stdin.on('error', function () { /* el proceso terminó: se informa en 'exit' */ });
  c.on('error', function (e) { if (child === c) { child = null; lastExit = Date.now(); errTail = e.message; dropAll(fail('helper_failed', TX.t('No se pudo iniciar PowerShell: {0}', e.message))); } });
  c.on('exit', function () {
    if (child !== c) return;
    child = null; ready = false; lastExit = Date.now();
    dropAll(fail('helper_failed', errTail.replace(/\s+/g, ' ').trim() || TX.t('El ayudante del mezclador se cerró')));
  });
}

// El ayudante escribe en español: sus textos pasan al idioma elegido.
function traducir(m) {
  if (m.error) m.error = TX.deAyudante(m.error);
  if (Array.isArray(m.warnings)) m.warnings = m.warnings.map(TX.deAyudante);
  (m.sessions || []).concat(m.devices || []).forEach(function (x) { x.name = TX.deAyudante(x.name); if (x.note) x.note = TX.deAyudante(x.note); });
  return m;
}

// op: 'list' | 'volume' | 'mute' | 'devices' | 'setdefault'. Devuelve la respuesta del ayudante (objeto) o rechaza con code.
function request(op, args) {
  return new Promise(function (ok, no) {
    if (!supported()) return no(fail('unsupported', reason()));
    if (!child) {
      if (Date.now() - lastExit < 2000) return no(fail('helper_failed', TX.t('El mezclador se está reiniciando, probá de nuevo.')));
      start();
    }
    var id = ++seq, first = !ready;
    var limit = parseInt(process.env.DOCKIT_MIXER_TIMEOUT, 10) || (first ? 20000 : 5000);
    var t = setTimeout(function () { delete pending[id]; no(fail('timeout', TX.t('El mezclador no respondió a tiempo'))); }, limit);
    pending[id] = { ok: ok, no: no, t: t };
    var msg = JSON.stringify({ id: id, op: op, key: args && args.key, volume: args && args.volume, mute: args && args.mute })
      .replace(/[\u007f-\uffff]/g, function (c) { return '\\u' + ('0000' + c.charCodeAt(0).toString(16)).slice(-4); });
    try { child.stdin.write(msg + '\n'); } catch (e) { clearTimeout(t); delete pending[id]; no(fail('helper_failed', e.message)); }
  });
}

// Precalentado (calentar() del servidor), una sola vez: la primera apertura es la más lenta. Si falla, queda en silencio.
function warm() {
  if (tibio || !supported()) return;
  tibio = true;
  request('list').catch(function (e) { if (e.code === 'timeout') stop(); });
}

process.on('exit', stop);
module.exports = { request: request, warm: warm, supported: supported, reason: reason };
