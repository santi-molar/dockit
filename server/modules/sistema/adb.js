'use strict';
// Dispositivos por cable USB, con adb: hace y rehace el túnel del puerto, y apaga y prende la pantalla con la PC.
// También instala la app (Dockit Launcher) en el dispositivo, si se pide en /pc, y la actualiza sola si ya la tiene (actualizarSola).
var fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
var TX = require('../../idioma'), launcher = require('../../launcher'), plataforma = require('../../plataforma'), cables = require('./cable'), id = cables.id;

// Las pruebas usan un simulador (DOCKIT_ADB_HELPER, un .js) en lugar de adb.
var SIMULADO = process.env.DOCKIT_ADB_HELPER || '';

// adb: el que viene con Dockit, el del PATH o el del SDK de Android.
function buscar() {
  var l = [path.join(__dirname, '..', '..', '..', 'adb')].concat(String(process.env.PATH || '').split(path.delimiter), plataforma.LINUX ? path.join(os.homedir(), 'Android', 'Sdk', 'platform-tools') : path.join(process.env.LOCALAPPDATA || '', 'Android\\Sdk\\platform-tools')), i, f;
  if (SIMULADO) return process.execPath;
  for (i = 0; i < l.length; i++) {
    f = l[i].replace(/^"|"$/g, '');
    if (!f) continue;
    f = path.join(f, plataforma.LINUX ? 'adb' : 'adb.exe');
    try { if (fs.statSync(f).isFile()) return f; } catch (e) { /* siguiente */ }
  }
  return null;
}
// cb(error, salida, salida de error)
function correr(adb, args, ms, cb) {
  try { cp.execFile(adb, SIMULADO ? [SIMULADO].concat(args) : args, { windowsHide: true, timeout: ms }, function (e, so, se) { cb(e, String(so || ''), String(se || '')); }); }
  catch (e) { cb(e, '', ''); }
}
// Salida de "adb devices -l" → [{ serie, estado, nombre }]. estado: 'device' (lista), 'unauthorized' (falta aceptar la
// depuración USB en el dispositivo), 'offline'… El nombre sale del modelo y falta si no está autorizado.
function leerLista(salida) {
  return String(salida || '').split(/\r?\n/).slice(1).map(function (x) {
    var m = /^(\S+)\s+(device|unauthorized|offline|authorizing|connecting|recovery|sideload|no permissions)\b(.*)$/.exec(x.trim()), n, v, o;
    if (!m) return null;
    n = /\bmodel:(\S+)/.exec(m[3]);
    v = /\btransport_id:(\d+)/.exec(m[3]);
    o = { serie: m[1], estado: m[2], nombre: n ? n[1].replace(/_/g, ' ').slice(0, 40) : '' };
    if (v) o.via = v[1];   // el número de esta conexión: al volver a enchufarlo es otro
    return o;
  }).filter(Boolean);
}
function lista(x) { return x.estado === 'device'; }

// La pantalla de los dispositivos por cable se apaga cuando se bloquea, se suspende o se apaga la PC, y se prende al volver.
// Tablet: siempre. Celular: se apaga solo si está mostrando la app, y se prende solo si lo apagó Dockit. Decide el
// dispositivo, en un solo pedido: mientras la PC se suspende no hay tiempo para más.
// Lo apagado queda anotado en `archivo`: después de apagar la PC, lo prende el servidor siguiente.
var SI_TABLET = 'case $(getprop ro.build.characteristics) in *tablet*) ';
var APAGAR = SI_TABLET + 'input keyevent 223; echo hecho;; *) dumpsys window | grep mCurrentFocus | grep -q ' + launcher.ID + '/ && input keyevent 223 && echo hecho;; esac';
var PRENDER = 'input keyevent 224; echo hecho', PRENDER_TABLET = SI_TABLET + PRENDER + ';; esac';
function pantallas(adb, archivo, log, antes) {
  var turno = 0, prender = false, esperan = null, dormidos = [];   // turno: el último pedido deja sin efecto a los anteriores
  try { dormidos = JSON.parse(fs.readFileSync(archivo, 'utf8')).filter(function (x) { return typeof x === 'string'; }); } catch (e) { /* ninguno */ }
  function anotar(l) {
    dormidos = l;
    try { if (l.length) fs.writeFileSync(archivo, JSON.stringify(l)); else fs.rmSync(archivo, { force: true }); } catch (e) { /* queda en memoria */ }
  }
  // fn(serie, listo) con cada dispositivo listo, a la vez. fin(cuántos) cuando terminaron todos.
  function cada(fn, fin) {
    correr(adb, ['devices'], 3000, function (e, so) {
      var l = e ? [] : leerLista(so).filter(lista), n = l.length;
      if (!n) return fin();
      l.forEach(function (d) { fn(d.serie, function () { if (--n === 0) fin(); }); });
    });
  }
  function pedir(serie, orden, cb) { correr(adb, ['-s', serie, 'shell', orden], 5000, function (e, so) { cb(!e && /hecho/.test(so), !e); }); }
  // Llama a listo cuando terminó o a los 3 s, lo que pase antes.
  function dormir(listo) {
    var t, n = 0;
    turno++; prender = false;
    if (esperan) return esperan.push(listo);   // bloquear y suspender llegan casi juntos
    esperan = [listo];
    function fin() { var l = esperan; if (!t) return; clearTimeout(t); t = null; esperan = null; if (n) log('Pantallas apagadas: ' + n); l.forEach(function (f) { f(); }); }
    t = setTimeout(fin, 3000);
    cada(function (serie, sigue) {
      pedir(serie, APAGAR, function (hecho) { if (hecho) { n++; if (dormidos.indexOf(serie) < 0) anotar(dormidos.concat(serie)); if (prender) pedir(serie, PRENDER, function () { }); } sigue(); });   // se apagó tarde: ya había que prenderla
    }, fin);
  }
  // Al volver de la suspensión el USB tarda: prueba cada 2 s, hasta 30 s o hasta prender lo que se apagó (o, si no hay
  // nada anotado, hasta que conteste alguno). Sin `todas`, solo lo que apagó Dockit.
  function despertar(todas) {
    if (!todas && !dormidos.length) return;
    prender = true;
    var mio = ++turno, limite = Date.now() + 30000, prendidos = [], vistos = [];
    function probar() {
      if (mio !== turno) return;
      antes();
      cada(function (serie, sigue) {
        if (vistos.indexOf(serie) >= 0 || mio !== turno) return sigue();
        if (!todas && dormidos.indexOf(serie) < 0) return sigue();
        pedir(serie, dormidos.indexOf(serie) >= 0 ? PRENDER : PRENDER_TABLET, function (hecho, anduvo) { if (anduvo) vistos.push(serie); if (hecho) prendidos.push(serie); sigue(); });
      }, function () {
        if (mio !== turno) return;
        if (Date.now() < limite && !(vistos.length && dormidos.every(function (x) { return prendidos.indexOf(x) >= 0; }))) return setTimeout(probar, 2000).unref();
        anotar([]);
        if (prendidos.length) log('Pantallas prendidas: ' + prendidos.length);
      });
    }
    if (esperan) esperan.push(probar); else probar();
  }
  return { dormir: dormir, despertar: despertar };
}

// Motivo de adb install → texto para /pc.
var MOTIVOS = [
  [/UPDATE_INCOMPATIBLE|SIGNATURES/, 'Ya tiene una app con el mismo nombre y otra firma: desinstalala del dispositivo y probá de nuevo.'],
  [/VERSION_DOWNGRADE/, 'Ya tiene una versión más nueva.'],
  [/OLDER_SDK/, 'Dockit necesita Android 5 o más nuevo.'],
  [/INSUFFICIENT_STORAGE/, 'No hay lugar en el dispositivo.'],
  [/USER_RESTRICTED|ABORTED|VERIFICATION/, 'El dispositivo no lo permitió: fijate si pregunta algo en la pantalla. En los Xiaomi hay que activar «Instalar vía USB» en las opciones de desarrollador.']
];
function motivo(s) { var m = MOTIVOS.filter(function (x) { return x[0].test(s); })[0]; return m ? m[1] : 'No se pudo instalar: desenchufá el cable, volvé a enchufarlo y probá de nuevo.'; }

// adb reverse se pierde si se desenchufa o se reinicia la tablet. Al arrancar y cada 10 s: si hay una conectada y le
// falta el túnel del puerto, se vuelve a hacer. El que tiene elegido tablet o celular va a su puerto propio (cable.js); si no se
// puede, al de siempre. Solo con el puerto de la tablet (3000) y sin DOCKIT_ADB=0: las pruebas
// y los servidores de desarrollo no lo tocan. estado(): { adb: si está en la PC, lista: [{ id, nombre, estado, tunel, fallo, app… }] }.
// dormir(listo) y despertar(todas): las pantallas; sin adb no hacen nada.
// ocupada(): si alguien está usando el control remoto o el pomodoro, que actualizar la app cortaría.
function vigilar(puerto, log, archivo, cable, ocupada) {
  var adb = buscar(), activo = !!adb && (plataforma.WIN || plataforma.LINUX) && (puerto === 3000 || !!SIMULADO) && process.env.DOCKIT_ADB !== '0';
  var apps = {}, mirado = 0;   // apps: serie → { codigo (0: no está), at, instalando, error }
  var enPropio = {}, otraVez = false, revisado = false;   // enPropio: serie → si su túnel va a su puerto
  var ARCHIVO_SOLA = path.join(path.dirname(archivo), 'app-sola.json'), PANTALLA = launcher.ID + '/app.dockit.launcher.Principal';
  var SOLA_MS = SIMULADO && +process.env.DOCKIT_SOLA_MS || 60000;   // las pruebas no esperan un minuto
  var ocupado = false, falla = '', fallaPropio = '', avisado = 0, vistos = [], t, tunel = 'tcp:' + puerto;
  function revisar() {
    if (ocupado) return;
    ocupado = true;
    correr(adb, ['devices', '-l'], 5000, function (e, so) {
      var l = e ? [] : leerLista(so), n = l.length;
      function listo() { if (--n > 0) return; vistos = l; ocupado = false; revisado = true; if (otraVez) { otraVez = false; setTimeout(revisar, 0); } Object.keys(apps).forEach(function (s) { if (!apps[s].instalando && !l.some(function (d) { return d.serie === s; })) delete apps[s]; }); }
      if (!n) return listo();
      l.forEach(function (d) {
        var antes = vistos.filter(function (x) { return x.serie === d.serie && x.via && x.via === d.via && x.tunel; })[0];
        d.tunel = false;
        if (!lista(d)) return listo();
        verApp(d.serie);
        actualizarSola(d);
        // El túnel dura lo que dura la conexión: si es la misma y va a donde tiene que ir (al puerto propio o al de siempre), se vuelve
        // a preguntar una vez por minuto, y no abrir adb de más.
        if (antes && !!enPropio[d.serie] === (cable.formato(d.serie) !== 'auto') && Date.now() - antes.probado < 55000) { d.tunel = true; d.probado = antes.probado; return listo(); }
        d.probado = Date.now();
        correr(adb, ['-s', d.serie, 'reverse', '--list'], 5000, function (e2, r) {
          var hay = !e2 && (new RegExp('(?:^|\\s)' + tunel + ' (tcp:\\d+)(?:\\s|$)').exec(r) || [])[1];
          cable.puerto(d.serie, function (propio) {
            if (!propio) return alDeSiempre(d, hay, listo);
            if (hay === 'tcp:' + propio) { d.tunel = enPropio[d.serie] = true; return listo(); }
            correr(adb, ['-s', d.serie, 'reverse', tunel, 'tcp:' + propio], 5000, function (e3) {
              var m = e3 ? 'El túnel al puerto propio falló (' + d.serie + '): ' + e3.message : '';
              if (!e3) { d.tunel = enPropio[d.serie] = true; cable.cambio(); return listo(); }
              if (m !== fallaPropio) log(m);
              fallaPropio = m;
              alDeSiempre(d, hay, listo);
            });
          });
        });
      });
    });
  }
  function alDeSiempre(d, hay, listo) {
    function hecho() { d.tunel = true; delete enPropio[d.serie]; cable.soltar(d.serie); listo(); }
    if (hay === tunel) return hecho();
    correr(adb, ['-s', d.serie, 'reverse', tunel, tunel], 5000, function (e3) {
      var m = e3 ? 'adb reverse falló (' + d.serie + '): ' + e3.message : '';
      d.tunel = !e3; d.fallo = !!e3;
      // Sin repetir en el registro cada 10 s: el mismo error una vez, el éxito como mucho cada 5 min.
      if (!e3 && Date.now() - avisado > 300000) { avisado = Date.now(); log('adb reverse ' + tunel + ' hecho (' + d.serie + ')'); }
      else if (e3 && m !== falla) log(m);
      falla = m;
      if (e3) return listo();
      if (hay) cable.cambio();
      hecho();
    });
  }
  // Tablet, celular o automático, en /pc. Devuelve el motivo si no se puede.
  function elegir(cual, formato) {
    var d = activo && vistos.filter(function (x) { return lista(x) && id(x.serie) === cual; })[0];
    if (!d) return TX.t('Ese dispositivo ya no está conectado');
    if (!cable.elegir(d.serie, formato)) return TX.t('No se pudo guardar el cambio');
    if (ocupado) otraVez = true; else revisar();
    return null;
  }
  // Formato para quien hace un pedido por cable. Por el 3000 no se sabe quién es: el que no tiene nada elegido tiene que olvidarse
  // de lo que tuviera guardado. Salvo que uno con algo elegido esté entrando por ahí (recién elegido, recién arrancado o si falló su puerto): no se dice nada.
  function formato(s) {
    return cable.deConexion(s) || ((activo && !revisado && cable.hay()) || vistos.some(function (d) { return lista(d) && !enPropio[d.serie] && cable.formato(d.serie) !== 'auto'; }) ? '' : 'auto');
  }
  // Qué versión de la app tiene: al enchufarlo y, con /pc abierto, cada 15 s (se puede instalar por otro lado).
  function verApp(serie, listo) {
    var a = apps[serie] = apps[serie] || { codigo: null, at: 0, desde: Date.now(), error: probada(serie).error || null };
    if (!listo && (a.instalando || (a.at && (Date.now() - mirado > 20000 || Date.now() - a.at < 15000)))) return;
    a.at = Date.now();
    correr(adb, ['-s', serie, 'shell', 'dumpsys package ' + launcher.ID + ' | grep versionCode; echo listo'], 8000, function (e, so) {
      var m = /versionCode=(\d+)/.exec(so);
      if (!e && /listo/.test(so)) a.codigo = m ? +m[1] : 0;
      if (a.error && launcher.app() && a.codigo >= launcher.app().codigo) a.error = null;   // se instaló por otro lado
      if (listo) listo();
    });
  }
  // Instala la app o la actualiza, y la abre. Devuelve el motivo si no puede empezar; cómo terminó se ve en estado().
  function instalar(cual) {
    var d = activo && vistos.filter(function (x) { return lista(x) && id(x.serie) === cual; })[0], app = launcher.app(), a = d && apps[d.serie];
    if (!app) return TX.t('Falta la app de Android en esta instalación');
    if (!a) return TX.t('Ese dispositivo ya no está conectado');
    if (a.instalando || a.codigo >= app.codigo) return null;   // ya está
    poner(d, a, app, ['am', 'start', '-n', PANTALLA]);
    return null;
  }
  // abrir: la orden para abrirla al terminar, o null.
  function poner(d, a, app, abrir, cb) {
    a.instalando = true; a.error = null;
    correr(adb, ['-s', d.serie, 'install', '-r', app.archivo], 180000, function (e, so, se) {
      if (e || !/Success/.test(so)) { a.error = motivo(so + se); log('No se pudo instalar la app: ' + (so + se + (e ? ' ' + e.message : '')).trim().slice(-300)); a.instalando = false; if (cb) cb(a.error); return; }
      log('App instalada en ' + (d.nombre || 'el dispositivo'));
      verApp(d.serie, function () { a.instalando = false; });
      if (abrir) correr(adb, ['-s', d.serie, 'shell'].concat(abrir), 8000, function () { /* si no se abre, se abre a mano */ });
      if (cb) cb('');
    });
  }

  // ---------- Actualizar la app sola ----------
  // Solo si el dispositivo ya la tiene y es más vieja que la que viene con Dockit, y una sola vez por versión: si falla, o si el
  // dispositivo pide confirmar y nadie lo hace, queda el botón de /pc con el motivo. Se anota antes de empezar, para no insistir
  // aunque se corte la luz. Espera a que lleve un rato conectado (la página tiene que poder decir si está ocupada), a que nadie use el
  // control remoto ni el pomodoro, y a que la pantalla esté prendida: no la prende nunca. La vuelve a abrir solo si se estaba viendo.
  var solas = leerSolas(), mudando = false;   // solas: id → { codigo, error }
  function leerSolas() {
    var o = null, r = {};
    try { o = JSON.parse(fs.readFileSync(ARCHIVO_SOLA, 'utf8')); } catch (e) { /* ninguna */ }
    if (o && typeof o === 'object') Object.keys(o).slice(0, 50).forEach(function (k) { var x = o[k]; if (/^[0-9a-f]{12}$/.test(k) && x && x.codigo > 0) r[k] = { codigo: x.codigo, error: typeof x.error === 'string' ? x.error : '' }; });
    return r;
  }
  function anotarSola(serie, codigo, error) {
    solas[id(serie)] = { codigo: codigo, error: error };
    try { fs.writeFileSync(ARCHIVO_SOLA + '.tmp', JSON.stringify(solas)); fs.renameSync(ARCHIVO_SOLA + '.tmp', ARCHIVO_SOLA); return true; } catch (e) { log('No se pudo anotar la actualización de la app:', e.message); return false; }
  }
  // Lo que pasó con la versión que viene ahora, o {} si no se probó.
  function probada(serie) { var s = solas[id(serie)], app = launcher.app(); return s && app && s.codigo === app.codigo ? s : {}; }
  function actualizarSola(d) {
    var a = apps[d.serie], app = launcher.app(), ahora = Date.now();
    function toca() { return !a.instalando && !ocupada() && apps[d.serie] === a; }
    if (!app || !a || !a.codigo || a.codigo >= app.codigo || mudando || probada(d.serie).codigo || ahora - a.desde < SOLA_MS || ahora - (a.mirada || 0) < SOLA_MS || !toca()) return;
    a.mirada = ahora; mudando = true;
    correr(adb, ['-s', d.serie, 'shell', 'dumpsys power | grep mWakefulness=; dumpsys window | grep mCurrentFocus; echo listo'], 8000, function (e, so) {
      var viendo = so.indexOf(launcher.ID + '/') >= 0;
      if (e || !/mWakefulness=Awake/.test(so) || !toca() || !anotarSola(d.serie, app.codigo, '')) { mudando = false; return; }
      log('Actualizando la app en ' + (d.nombre || 'el dispositivo') + ' a la ' + app.version);
      poner(d, a, app, viendo ? ['dumpsys power | grep -q mWakefulness=Awake && am start -n ' + PANTALLA] : null, function (error) { mudando = false; if (error) anotarSola(d.serie, app.codigo, error); });
    });
  }
  if (activo) {
    revisar();
    t = setInterval(revisar, 10000);
    if (t.unref) t.unref();
  }
  // app: null (no se sabe), 'falta', 'vieja' o 'bien'.
  function estado(mirando) {
    var app = launcher.app();
    if (mirando) mirado = Date.now();
    return { adb: !!adb, lista: vistos.map(function (d) {
      var a = apps[d.serie] || {};
      return { id: id(d.serie), nombre: d.nombre, estado: d.estado, formato: cable.formato(d.serie), tunel: d.tunel, fallo: !!d.fallo, instalando: !!a.instalando, error: a.error ? TX.t(a.error) : '',
        app: !app || a.codigo == null ? null : !a.codigo ? 'falta' : a.codigo < app.codigo ? 'vieja' : 'bien' };
    }) };
  }
  var p = activo ? pantallas(adb, archivo, log, revisar) : { dormir: function (listo) { listo(); }, despertar: function () { } };
  return { estado: estado, instalar: instalar, elegir: elegir, formato: formato, dormir: p.dormir, despertar: p.despertar };
}

module.exports = { vigilar: vigilar, leerLista: leerLista };
