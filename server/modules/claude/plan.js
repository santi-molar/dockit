'use strict';
// Lo que queda del plan (Pro, Max y Ultra), para el widget de Uso: el ciclo de 5 horas y la semana. Se prende en /pc › Conexiones.
// Se lo pregunta al programa de Claude Code, abierto sin pantalla y con un pedido de control (get_usage): no manda mensajes ni gasta, no lee
// la configuración del usuario (tampoco sus ganchos) ni guarda una conversación. Tarda unos 2 s. No está documentado: si falla, queda lo
// último que contestó, y al día se descarta.
// Pregunta como mucho cada 5 minutos, y solo si alguien mira el widget. Guarda los porcentajes y las horas de renovación, nada más.
var fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), plataforma = require('../../plataforma');
var CADA = 5 * 60000, VIEJO = 15 * 60000, DESCARTE = 24 * 3600000, LIMITE = 30000;
var ARGS = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--setting-sources', '', '--strict-mcp-config', '--no-session-persistence', '--tools', ''];

// Lo que contesta get_usage → { cinco, siete } (horas y días), cada uno { usado: 0 a 100, vuelve: ms o 0 } o null; null si no hay ninguno.
function entender(r) {
  var l = r && r.rate_limits_available !== false && r.rate_limits, o;
  function uno(x) {
    var v;
    if (!x || typeof x.utilization !== 'number' || !isFinite(x.utilization)) return null;
    v = typeof x.resets_at === 'number' ? x.resets_at * 1000 : Date.parse(x.resets_at);
    return { usado: Math.max(0, Math.min(100, x.utilization)), vuelve: v > 0 ? v : 0 };
  }
  if (!l) return null;
  o = { cinco: uno(l.five_hour), siete: uno(l.seven_day) };
  return o.cinco || o.siete ? o : null;
}
// Lo que se manda al dispositivo. hace y en, en segundos (su reloj puede estar corrido); dia, el de la semana en que vuelve.
function resumir(d, ahora) {
  if (!d || !(d.en > 0) || Math.abs(ahora - d.en) > DESCARTE) return null;
  function uno(x) {
    if (!x) return null;
    if (x.vuelve && x.vuelve <= ahora) return { queda: 100, renovado: true };
    return { queda: x.usado >= 100 ? 0 : Math.max(1, Math.round(100 - x.usado)), en: x.vuelve ? Math.round((x.vuelve - ahora) / 1000) : null, dia: x.vuelve ? new Date(x.vuelve).getDay() : null };
  }
  return { hace: Math.max(0, Math.round((ahora - d.en) / 1000)), viejo: ahora - d.en > VIEJO, cinco: uno(d.cinco), siete: uno(d.siete) };
}
// El programa: donde lo deja su instalador, en el PATH (también el de npm) o el de un chat abierto, que puede ser el de la app de escritorio.
// DOCKIT_CLAUDE_EXE es para las pruebas; con DOCKIT_CLAUDE_DIR nunca se usa el de verdad.
function buscar(pids) {
  var win = process.platform === 'win32', n = win ? 'claude.exe' : 'claude', l, i;
  if (process.env.DOCKIT_CLAUDE_EXE || process.env.DOCKIT_CLAUDE_DIR) return Promise.resolve(process.env.DOCKIT_CLAUDE_EXE || null);
  l = [path.join(os.homedir(), '.local', 'bin', n)];
  (process.env.PATH || '').split(path.delimiter).forEach(function (p) { if (path.isAbsolute(p)) l.push(path.join(p, n), path.join(p, 'node_modules', '@anthropic-ai', 'claude-code', 'bin', n)); });
  for (i = 0; i < l.length; i++) { try { if (fs.statSync(l[i]).isFile()) return Promise.resolve(l[i]); } catch (e) { /* ahí no está */ } }
  if (plataforma.LINUX) return Promise.resolve(pids.map(plataforma.linux.ejecutable).filter(function (x) { return /(^|\/)claude(\/|$)/.test(x); })[0] || null);
  if (!win || !pids.length) return Promise.resolve(null);
  return new Promise(function (ok) {
    cp.execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '(Get-Process -Id ' + pids.map(Number).join(',') + ' -ErrorAction SilentlyContinue).Path'], { windowsHide: true, timeout: 10000 }, function (e, out) {
      ok(String(out || '').split(/\r?\n/).filter(function (x) { return /\\claude\.exe$/i.test(x); })[0] || null);
    });
  });
}
// Lo pregunta y devuelve la respuesta entera; falla si no contesta. alAbrir recibe el proceso.
function preguntar(exe, carpeta, alAbrir) {
  return new Promise(function (ok, mal) {
    var env = Object.assign({}, process.env), resto = '', js = /\.js$/.test(exe), p, t;
    // Dockit puede haberse abierto desde Claude Code: lo suyo no va, salvo dónde está su configuración.
    Object.keys(env).forEach(function (k) { if (/^CLAUDE/i.test(k) && k !== 'CLAUDE_CONFIG_DIR') delete env[k]; });
    p = cp.spawn(js ? process.execPath : exe, (js ? [exe] : []).concat(ARGS), { cwd: carpeta, env: env, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    alAbrir(p);
    t = setTimeout(function () { p.kill(); mal(new Error('tardó demasiado')); }, LIMITE);
    function pedir(id, tipo) { p.stdin.write(JSON.stringify({ type: 'control_request', request_id: id, request: { subtype: tipo } }) + '\n'); }
    p.stdin.on('error', function () { /* se cerró antes */ });
    p.on('error', function (e) { clearTimeout(t); mal(e); });
    p.on('close', function () { clearTimeout(t); mal(new Error('no contestó')); });   // si ya había contestado, no cuenta
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', function (d) {
      var l = (resto + d).split('\n');
      resto = l.pop();
      l.forEach(function (x) {
        try { x = JSON.parse(x); } catch (e) { return; }
        x = x && x.type === 'control_response' && x.response;
        if (!x) return;
        if (x.subtype !== 'success') { p.stdin.end(); return mal(new Error('no lo permite')); }
        if (x.request_id === 'inicio') return pedir('uso', 'get_usage');
        p.stdin.end();
        ok(x.response);
      });
    });
    pedir('inicio', 'initialize');
  });
}

// o: { datos, log, pids: los de los chats abiertos }.
function crear(o) {
  var archivo = path.join(o.datos, 'claude-plan.json'), D, corre = null, ult = 0, proceso = null, dicho = false, vez = 0;
  function cargar() { if (D === undefined) { try { D = JSON.parse(fs.readFileSync(archivo, 'utf8')); } catch (e) { D = null; } } return D; }
  function guardar() { try { if (D) fs.writeFileSync(archivo, JSON.stringify(D)); else fs.rmSync(archivo, { force: true }); } catch (e) { /* queda en memoria */ } }
  async function consultar() {
    var n = vez, r, exe = await buscar(o.pids());
    if (!exe) throw new Error('no se encontró el programa');
    if (n !== vez) return;
    r = await preguntar(exe, o.datos, function (p) { proceso = p; p.on('close', function () { if (proceso === p) proceso = null; }); });
    if (n !== vez) return;   // se apagó mientras contestaba
    // Sin plan no hay nada que mostrar; si contesta otra cosa, queda lo que había.
    if (r && r.rate_limits_available === false) D = null;
    else { r = entender(r); if (!r) throw new Error('contestó sin los límites'); D = Object.assign({ en: Date.now() }, r); }
    dicho = false;
    guardar();
  }
  return {
    // Lo que hay, y si pasó el tiempo, pregunta sin esperar. pide: la primera respuesta está en camino.
    ver: function (ahora) {
      var r, n = vez;
      cargar();
      if (!corre && ahora - ult >= CADA) {
        ult = ahora;
        corre = consultar().catch(function (e) { if (n !== vez) return; if (!dicho) o.log('Claude, lo que queda del plan: ' + e.message); dicho = true; }).then(function () { corre = null; });
      }
      r = resumir(D, ahora) || (corre ? { pide: true } : null);
      if (r) r.pregunta = !!corre;   // para volver a mirar enseguida
      return r;
    },
    alDia: function () { return corre || Promise.resolve(); },
    es: function (pid) { return !!proceso && proceso.pid === pid; },
    // Al apagarlo no queda nada; al prenderlo, pregunta enseguida.
    olvidar: function () { vez++; ult = 0; D = null; guardar(); if (proceso) proceso.kill(); },
    cerrar: function () { vez++; if (proceso) proceso.kill(); }
  };
}
module.exports = { crear: crear, entender: entender, resumir: resumir, CADA: CADA };
