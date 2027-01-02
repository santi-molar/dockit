'use strict';
// Dockit por WiFi (solo con la APK). Apagado de fábrica: se activa en la página de la PC (/pc).
//
// La APK abre una conexión TLS (certificado propio, ver certificado.js) y manda una línea antes de nada:
//   DOCKIT1 vincular              vinculación con el código de 6 números (srp.js); sigue en líneas JSON
//   DOCKIT1 <token> <llave>       celular ya vinculado: la PC contesta OK o NO, y después va HTTP común
// La llave cambia cada vez que se abre la APK y tiene que venir también en la cookie sk_llave: así, otra app o página
// del celular que encuentre el puerto local de la APK no puede usar Dockit.
// Del token se guarda solo el hash. Un celular quitado se desconecta en el momento.
// Por el mismo puerto se descarga la APK, sin cifrar (entrega.js): el primer byte dice si es TLS.
// La APK encuentra la PC preguntando por UDP a toda la red (mismo número de puerto).
var TX = require('../../idioma');
var tls = require('tls'), http = require('http'), dgram = require('dgram'), net = require('net'), crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path');
var H = require('../../http'), launcher = require('../../launcher'), entrega = require('./entrega'), json = H.json, certificado = require('./certificado'), srp = require('./srp'), permisos = require('./permisos'), cables = require('../sistema/cable');
var plataforma = require('../../plataforma');

var CODIGO_MS = 120000, INTENTOS = 5, MAX_DISPOSITIVOS = 10, ESPERA_MS = 8000, MAX_SUELTAS = 40, MAX_POR_IP = 8;   // sueltas: conexiones que todavía no se presentaron
var HOST_APK = /^127\.0\.0\.1:\d{2,5}$/;

function sha(s) { return crypto.createHash('sha256').update(s).digest('hex'); }
function local(ip) {
  ip = String(ip || '').replace(/^::ffff:/, '');
  return /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
}
function limpio(s) { return String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40); }

function crear(ctx) {
  var PUERTO = parseInt(process.env.DOCKIT_WIFI_PORT, 10) || 3443, ESCUCHA = process.env.DOCKIT_WIFI_HOST || '0.0.0.0';
  var archivo = path.join(ctx.cfg.DATOS, 'wifi.json'), cfg = leer(), cert = null;
  var srv = null, srvTls = null, srvHttp = null, crudas = new Set(), apk = entrega.crear(ctx.log), appDe = {}, udp = null, error = null, codigo = null, sueltas = new Set(), abiertas = {};   // crudas: todavía no mandaron nada; abiertas: id → Set de conexiones; appDe: id → versión de la app
  function textoError() { return error ? TX.t.apply(null, error) : ''; }   // error: [texto, dato], se traduce al mostrarlo

  // ---------- datos ----------
  function leer() {
    var o = null;
    try { o = JSON.parse(fs.readFileSync(archivo, 'utf8')); } catch (e) { /* primera vez */ }
    return {
      activo: !!(o && o.activo === true),
      dispositivos: (o && Array.isArray(o.dispositivos) ? o.dispositivos : []).filter(function (d) { return d && /^[0-9a-f]{64}$/.test(d.hash) && /^[0-9a-f]{12}$/.test(d.id); })
        .slice(0, MAX_DISPOSITIVOS).map(function (d) { return { id: d.id, nombre: limpio(d.nombre) || TX.t('Dispositivo'), hash: d.hash, visto: +d.visto || 0, notificaciones: d.notificaciones === true, energia: d.energia === true, control: d.control === true, claude: d.claude === true, formato: cables.vale(d.formato) ? d.formato : 'auto' }; })
    };
  }
  function guardar() {
    var tmp = archivo + '.tmp';
    try { fs.mkdirSync(path.dirname(archivo), { recursive: true }); fs.writeFileSync(tmp, JSON.stringify(cfg), { mode: 0o600 }); fs.renameSync(tmp, archivo); return true; }
    catch (e) { ctx.log('WiFi: no se pudo guardar', e.message); return false; }
  }
  function buscar(id) { return cfg.dispositivos.filter(function (d) { return d.id === id; })[0] || null; }
  function cortar(id) { (abiertas[id] || []).forEach(function (s) { s.destroy(); }); delete abiertas[id]; }
  function vigente() { if (codigo && (Date.now() > codigo.hasta || codigo.intentos >= INTENTOS)) codigo.vencido = true; return codigo && !codigo.vencido ? codigo : null; }

  // ---------- conexiones ----------
  // Recién llegada: TLS empieza con 0x16; cualquier otra cosa va a la descarga de la app.
  function llegada(s) {
    var ip = s.remoteAddress, iguales = 0, plazo;
    s.on('error', function () { /* se cortó */ });
    crudas.forEach(function (x) { if (x.ipDockit === ip) iguales++; });
    if (!srvTls || !local(ip) || iguales >= MAX_POR_IP || crudas.size >= MAX_SUELTAS) return s.destroy();
    s.ipDockit = ip;
    s.setKeepAlive(true, 20000);   // un celular que se fue sin avisar no queda como conectado
    crudas.add(s);
    plazo = setTimeout(function () { s.destroy(); }, ESPERA_MS);
    s.on('close', function () { clearTimeout(plazo); crudas.delete(s); });
    s.once('data', function (b) {
      clearTimeout(plazo);
      crudas.delete(s);
      if (!srvTls) return s.destroy();   // se apagó en el medio
      s.pause();
      s.unshift(b);
      if (b[0] === 0x16) return srvTls.emit('connection', s);   // en pausa: TLS lee lo pendiente por su cuenta
      apk.recibir(s);
      s.resume();
    });
  }
  // Lee una línea y deja en la conexión lo que vino después.
  function linea(s, cb) {
    var b = Buffer.alloc(0);
    function dato(c) {
      var i;
      b = Buffer.concat([b, c]);
      i = b.indexOf(10);
      if (i < 0 && b.length <= 4096) return;
      s.removeListener('data', dato);
      s.pause();
      if (i < 0 || i > 4096) return s.destroy();
      if (i + 1 < b.length) s.unshift(b.subarray(i + 1));
      // Lo que llega de la red nunca puede tirar el servidor.
      try { cb(b.subarray(0, i).toString('utf8').trim()); } catch (e) { ctx.log('WiFi: mensaje inválido'); s.destroy(); }
    }
    s.on('data', dato);
    s.resume();
  }
  // Última respuesta. linea() deja la conexión en pausa: sin resume() no se entera de que el celular cortó.
  function despedir(s, txt) { s.end(txt + '\n'); s.resume(); }
  function conexion(s) {
    var ip = s.remoteAddress, iguales = 0;
    s.on('error', function () { /* se cortó */ });
    sueltas.forEach(function (x) { if (x.ipDockit === ip) iguales++; });
    if (!srvHttp || !local(ip) || iguales >= MAX_POR_IP || sueltas.size >= MAX_SUELTAS) return s.destroy();
    s.ipDockit = ip;
    sueltas.add(s);
    s.on('close', function () { sueltas.delete(s); });
    var plazo = setTimeout(function () { s.destroy(); }, ESPERA_MS);
    s.on('close', function () { clearTimeout(plazo); });
    s.setNoDelay(true);
    linea(s, function (l) {
      var m = /^DOCKIT1 ([0-9a-f]{64}) ([0-9a-f]{32})$/.exec(l), h, d;
      if (!srvHttp) return s.destroy();   // se apagó en el medio
      if (l === 'DOCKIT1 vincular') return vincular(s);
      if (!m) return s.destroy();
      h = sha(m[1]);
      d = cfg.dispositivos.filter(function (x) { return crypto.timingSafeEqual(Buffer.from(x.hash, 'hex'), Buffer.from(h, 'hex')); })[0];
      if (!d) return despedir(s, 'NO');
      clearTimeout(plazo);
      sueltas.delete(s);
      s.dockit = { d: d, llave: m[2] };
      (abiertas[d.id] = abiertas[d.id] || new Set()).add(s);
      s.on('close', function () { if (abiertas[d.id]) abiertas[d.id].delete(s); ausente(d); });
      presente(d);
      if (Date.now() - d.visto > 3600000) { d.visto = Date.now(); guardar(); } else d.visto = Date.now();
      s.write('OK\n');
      srvHttp.emit('connection', s);
      s.resume();   // linea() la dejó en pausa
    });
  }
  // Al registro, para poder ver después si un celular se desconecta: cuando pasa 30 s sin conexiones y cuando vuelve.
  var faltan = {};
  function ausente(d) {
    if (!srvTls || faltan[d.id] || !buscar(d.id) || (abiertas[d.id] && abiertas[d.id].size)) return;
    faltan[d.id] = { t: setTimeout(function () { faltan[d.id].dicho = true; ctx.log('WiFi: se desconectó', d.nombre); }, 30000) };
    faltan[d.id].t.unref();
  }
  function presente(d) {
    var f = faltan[d.id];
    if (!f) return;
    clearTimeout(f.t); delete faltan[d.id];
    if (f.dicho) ctx.log('WiFi: volvió', d.nombre);
  }
  function vincular(s) {
    var c = vigente();
    function fin(o) { despedir(s, JSON.stringify(o)); }
    if (!c) return fin({ error: 'sin_codigo' });
    linea(s, function (l) {
      var o = null, p, nombre;
      try { o = JSON.parse(l); } catch (e) { /* inválido */ }
      if (!o || typeof o.A !== 'string' || (o.nombre != null && typeof o.nombre !== 'string')) return s.destroy();
      if (vigente() !== c) return fin({ error: 'sin_codigo' });
      nombre = limpio(o.nombre) || TX.t('Dispositivo');
      p = srp.servidor(c.codigo, cert.huella, o.A);
      if (!p) return s.destroy();
      c.intentos++;   // se cuenta al responder: cortar sin contestar también gasta un intento
      s.write(JSON.stringify({ s: p.s, B: p.B }) + '\n');
      linea(s, function (l2) {
        var m1 = null, m2, token, d;
        try { m1 = JSON.parse(l2).M1; } catch (e) { /* inválido */ }
        m2 = codigo === c && !c.usado && typeof m1 === 'string' ? p.verificar(m1) : null;
        if (!m2) return fin({ error: vigente() ? 'codigo_mal' : 'sin_codigo' });
        if (cfg.dispositivos.length >= MAX_DISPOSITIVOS) return fin({ error: 'lleno' });
        c.usado = c.vencido = true;
        token = crypto.randomBytes(32).toString('hex');
        d = { id: crypto.randomBytes(6).toString('hex'), nombre: nombre, hash: sha(token), visto: Date.now(), notificaciones: false, energia: false, control: false, claude: false, formato: 'auto' };
        cfg.dispositivos.push(d);
        if (!guardar()) { cfg.dispositivos.pop(); return fin({ error: 'no_guardo' }); }
        c.listo = nombre; c.id = d.id;
        ctx.log('WiFi: se vinculó', nombre);
        fin({ M2: m2, token: token, pc: os.hostname() });
      });
    });
  }

  // Antes de atender un pedido que llegó por WiFi. Devuelve el motivo si no se puede.
  ctx.wifi = {
    negar: function (req, ruta) {
      var w = req.socket.dockit, o = req.headers.origin;
      if (!HOST_APK.test(req.headers.host || '') || (o && o !== 'http://' + req.headers.host)) return 'Origen no permitido';
      if ((';' + String(req.headers.cookie || '').replace(/\s/g, '') + ';').indexOf(';sk_llave=' + w.llave + ';') < 0) return 'Falta la llave de la app';
      if (launcher.deAgente(req.headers['user-agent'])) appDe[w.d.id] = launcher.deAgente(req.headers['user-agent']);
      return permisos.negar(req.method, ruta, w.d);
    },
    formato: function (req) { return req.socket.dockit.d.formato; }   // tablet, celular o automático
  };

  function encender() {
    if (srvTls) return;
    error = null;
    try { cert = cert || certificado.cargar(ctx.cfg.DATOS); } catch (e) { error = ['No se pudo crear el certificado: {0}', e.message]; return; }
    srvHttp = http.createServer(ctx.atender);
    srvHttp.on('upgrade', ctx.subir);
    srvHttp.keepAliveTimeout = 60000;   // por WiFi reconectar cuesta más que por cable
    srvTls = tls.createServer({ key: cert.key, cert: cert.cert, minVersion: 'TLSv1.2', handshakeTimeout: ESPERA_MS }, conexion);
    srvTls.on('tlsClientError', function () { /* no era la APK */ });
    srv = net.createServer(llegada);
    srv.on('error', function (e) { error = e.code === 'EADDRINUSE' ? ['El puerto {0} ya está en uso.', PUERTO] : [e.message]; ctx.log('WiFi:', textoError()); apagar(true); });
    srv.listen(PUERTO, ESCUCHA, function () { ctx.log('Dockit por WiFi en el puerto ' + PUERTO); });
    udp = dgram.createSocket('udp4');
    udp.on('error', function (e) { ctx.log('WiFi: sin búsqueda automática:', e.message); try { udp.close(); } catch (x) { /* ya cerrado */ } });
    udp.on('message', function (m, r) {
      if (m.toString() !== 'DOCKIT1?' || !r.port || !local(r.address)) return;
      var b = Buffer.from(JSON.stringify({ dockit: 1, nombre: os.hostname(), puerto: PUERTO, huella: cert.huella }));
      try { udp.send(b, r.port, r.address, function () { /* sin respuesta */ }); } catch (e) { /* dirección inválida */ }
    });
    udp.bind(PUERTO, ESCUCHA);
  }
  function apagar(conError) {
    var t = srv, u = udp;
    Object.keys(faltan).forEach(function (k) { clearTimeout(faltan[k].t); }); faltan = {};
    srv = srvTls = srvHttp = udp = null; codigo = null;
    apk.apagar();
    if (!conError) error = null;
    Object.keys(abiertas).forEach(cortar);
    [sueltas, crudas].forEach(function (l) { l.forEach(function (s) { s.destroy(); }); });
    if (t) try { t.close(); } catch (e) { /* ya cerrado */ }
    if (u) try { u.close(); } catch (e) { /* ya cerrado */ }
  }

  // ---------- página de la PC ----------
  function direcciones() {
    var r = [], n = os.networkInterfaces();
    Object.keys(n).forEach(function (k) { if (!/vEthernet|VirtualBox|VMware|WSL|Loopback/i.test(k)) n[k].forEach(function (x) { if (x.family === 'IPv4' && !x.internal && local(x.address) && !/^169\.254\./.test(x.address)) r.push(x.address); }); });
    // La de una red de casa primero: es la que va en el QR.
    return r.sort(function (a, b) { return !/^192\.168\./.test(a) - !/^192\.168\./.test(b); });
  }
  function estado(res) {
    var c = vigente(), a = launcher.app(), listo = codigo && codigo.listo;
    json(res, 200, {
      activo: cfg.activo, error: textoError(), pc: os.hostname(), puerto: PUERTO, direcciones: cfg.activo ? direcciones() : [], firewall: cfg.activo && plataforma.LINUX ? plataforma.linux.firewall(PUERTO) : null,
      codigo: c ? { codigo: c.codigo, resta: Math.ceil((c.hasta - Date.now()) / 1000) } : null, vinculado: listo || null, vinculadoId: listo ? codigo.id : null, agotado: !!(codigo && !listo && codigo.vencido && codigo.intentos >= INTENTOS),
      app: a ? { version: a.version, resta: apk.resta() } : null,
      dispositivos: cfg.dispositivos.map(function (d) { return { id: d.id, vieja: !!(a && appDe[d.id] && appDe[d.id] < a.codigo), nombre: d.nombre, visto: d.visto, conectado: !!(abiertas[d.id] && abiertas[d.id].size), notificaciones: d.notificaciones, energia: d.energia, control: d.control, claude: d.claude, formato: d.formato }; })
    });
  }
  async function cambiar(req, res) {
    var b = await H.leerJson(req, 1024);
    if (!b || typeof b.activo !== 'boolean') return json(res, 400, { error: 'bad_json' });
    cfg.activo = b.activo;
    if (!b.activo) apagar();   // se apaga aunque no se pueda guardar
    if (!guardar()) {
      if (b.activo) cfg.activo = !!srvTls;
      return json(res, 500, { error: 'save_failed', reason: b.activo ? TX.t('No se pudo guardar: el WiFi sigue como estaba') : TX.t('El WiFi se apagó, pero no se pudo guardar: al reiniciar Dockit vuelve a prenderse') });
    }
    if (b.activo) encender();
    estado(res);
  }
  function nuevoCodigo(req, res) {
    if (!srvTls) return json(res, 409, { error: 'apagado', reason: textoError() || TX.t('Primero activá el WiFi') });
    if (cfg.dispositivos.length >= MAX_DISPOSITIVOS) return json(res, 409, { error: 'lleno', reason: TX.t('Ya hay {0} dispositivos vinculados: quitá uno', MAX_DISPOSITIVOS) });
    codigo = { codigo: String(crypto.randomInt(1000000)).padStart(6, '0'), hasta: Date.now() + CODIGO_MS, intentos: 0 };
    estado(res);
  }
  // «Instalar la app» abierto o cerrado en /pc.
  function abrirApk(req, res) {
    if (!srvTls) return json(res, 409, { error: 'apagado', reason: textoError() || TX.t('Primero activá el WiFi') });
    if (!launcher.app()) return json(res, 404, { error: 'sin_app', reason: TX.t('Falta la app de Android en esta instalación') });
    apk.abrir();
    estado(res);
  }
  async function editar(req, res) {
    var b = await H.leerJson(req, 1024), d = b && buscar(b.id);
    if (!d) return json(res, 404, { error: 'not_found', reason: TX.t('Ese dispositivo ya no está vinculado') });
    if (b.quitar === true) { cfg.dispositivos.splice(cfg.dispositivos.indexOf(d), 1); cortar(d.id); }
    else {
      if (typeof b.notificaciones === 'boolean') d.notificaciones = b.notificaciones;
      if (typeof b.energia === 'boolean') d.energia = b.energia;
      if (typeof b.control === 'boolean') { d.control = b.control; if (!d.control) ctx.control.soltar(d.id); }
      if (typeof b.claude === 'boolean') d.claude = b.claude;
      if (cables.vale(b.formato)) d.formato = b.formato;
      if (limpio(b.nombre)) d.nombre = limpio(b.nombre);
    }
    if (!guardar()) return json(res, 500, { error: 'save_failed', reason: b.quitar ? TX.t('Se desconectó, pero no se pudo guardar: al reiniciar Dockit vuelve a aparecer') : TX.t('No se pudo guardar el cambio') });
    estado(res);
  }
  return {
    rutas: {
      'GET /api/wifi': function (req, res) { estado(res); },
      'POST /api/wifi': cambiar,
      'POST /api/wifi/codigo': nuevoCodigo,
      'DELETE /api/wifi/codigo': function (req, res) { codigo = null; estado(res); },
      'POST /api/wifi/apk': abrirApk,
      'DELETE /api/wifi/apk': function (req, res) { apk.cerrar(); estado(res); },
      'POST /api/wifi/dispositivo': editar
    },
    alIniciar: function () { if (cfg.activo) encender(); },
    cerrar: function () { apagar(); }
  };
}
module.exports = { crear: crear };
