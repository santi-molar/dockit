'use strict';
// Actualizaciones: mira la última versión publicada en GitHub Releases (repositorio de producto.json), avisa, y cuando
// lo piden desde /pc baja el instalador, lo verifica y le dice a la app que lo abra. Solo con Dockit instalado.
// GitHub informa el SHA-256 de cada archivo (digest): sin ese dato, o si no coincide, no se instala.
var TX = require('../../idioma'), app = require('../../app'), PAQ = require('./paquete'), ARCHIVO = PAQ.ARCHIVO;
var fs = require('fs'), path = require('path'), crypto = require('crypto');
var DIA = 24 * 3600 * 1000, TOPE = 400 * 1024 * 1024;

function partes(v) { var m = /^v?(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/.exec(String(v || '')); return m && [+m[1], +m[2], +m[3]]; }
// ¿a es más nueva que b? Lo que no es x.y.z nunca es más nuevo.
function masNueva(a, b) {
  var x = partes(a), y = partes(b), i;
  if (!x || !y) return false;
  for (i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}
// La respuesta de GitHub → { version, archivo, url, tam, sha, notas }, o null si no es más nueva o no trae un instalador válido.
// paquete: en Linux, cómo se instaló (paquete.js). Con uno que actualiza el sistema, solo { version, manual, notas }.
function elegir(r, actual, nombre, descargas, paquete) {
  var v = r && masNueva(r.tag_name, actual) && partes(r.tag_name).join('.'), archivo, a;
  if (!v || !Array.isArray(r.assets)) return null;
  // AUR sale del .deb: si la versión no lo trae (salió solo para Windows), no hay nada que avisar.
  if (paquete && !ARCHIVO[paquete] && !r.assets.some(function (x) { return x && x.name === ARCHIVO.deb(nombre.toLowerCase(), v); })) return null;
  if (paquete && !ARCHIVO[paquete]) return { version: v, manual: true, tam: 0, notas: require('./novedades').notas(r.body) };
  archivo = paquete ? ARCHIVO[paquete](nombre.toLowerCase(), v) : nombre + '-Setup-' + v + '.exe';
  a = r.assets.filter(function (x) { return x && x.name === archivo; })[0];
  if (!a || typeof a.browser_download_url !== 'string' || a.browser_download_url.indexOf(descargas) !== 0) return null;
  if (!/^sha256:[0-9a-f]{64}$/i.test(a.digest || '') || !(a.size > 0 && a.size <= TOPE)) return null;
  return { version: v, archivo: archivo, url: a.browser_download_url, tam: a.size, sha: a.digest.slice(7).toLowerCase(), notas: require('./novedades').notas(r.body) };
}

// La beta de Linux: entre las publicadas, también las preliminares, la más nueva que le sirva a este paquete (o null). Cada una pasa por elegir():
// una que salió solo para Windows no cuenta, y no tapa a las demás.
function elegirEntre(l, actual, nombre, descargas, paquete) {
  return (Array.isArray(l) ? l : []).reduce(function (mejor, r) {
    var x = r && !r.draft ? elegir(r, actual, nombre, descargas, paquete) : null;
    return x && (!mejor || masNueva(x.version, mejor.version)) ? x : mejor;
  }, null);
}

function crear(ctx, activa, decir, paquete) {
  var beta = !!paquete && PAQ.BETA;
  var E = process.env, P = ctx.cfg.PRODUCTO, dir = path.join(ctx.cfg.DATOS, 'actualizacion'), INTENTO = path.join(ctx.cfg.DATOS, 'actualizacion-intento');
  var API = E.DOCKIT_GITHUB_BASE || 'https://api.github.com', DESCARGAS = (E.DOCKIT_GITHUB_BASE || 'https://github.com') + '/' + P.repositorio + '/releases/download/';
  var fase = 'nada', nueva = null, bajado = 0, error = '', ultima = 0, buscando = null, tInstalar = 0, orden = '';

  // fase: nada (todavía no se buscó) | buscando | aldia | hay | bajando | instalando. error: el motivo de la última falla.
  function estado() { return { fase: fase, nueva: nueva ? nueva.version : null, manual: !!(nueva && nueva.manual), notas: nueva && nueva.notas, tam: nueva ? nueva.tam : 0, avance: nueva && fase === 'bajando' ? Math.floor(bajado / nueva.tam * 100) : 0, error: error && TX.t(error, orden) }; }

  // manual: la pidió el usuario. Si falla la de todos los días, queda solo en el registro.
  function buscar(manual) {
    if (buscando) return buscando;
    if (fase === 'bajando' || fase === 'instalando') return Promise.resolve();
    fase = 'buscando';
    if (manual) error = '';
    buscando = fetch(API + '/repos/' + P.repositorio + (beta ? '/releases?per_page=30' : '/releases/latest'), { headers: { 'User-Agent': P.nombre, Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(10000) }).then(function (r) {
      if (r.status === 404) return null;   // todavía no hay ninguna publicada
      if (r.status === 403 || r.status === 429) throw Object.assign(new Error('GitHub respondió ' + r.status + ' (límite de consultas)'), { motivo: 'GitHub no acepta más consultas por ahora. Probá en una hora.' });
      if (!r.ok) throw new Error('GitHub respondió ' + r.status);
      return r.json();
    }).then(function (r) {
      var antes = nueva && nueva.version;
      ultima = Date.now();
      nueva = (beta ? elegirEntre : elegir)(r, ctx.version, P.nombre, DESCARGAS, paquete);
      if (!nueva && !beta && r && masNueva(r.tag_name, ctx.version)) ctx.log('Actualizaciones: la versión ' + r.tag_name + ' no trae un instalador válido; se ignora.');
      fase = nueva ? 'hay' : 'aldia';
      if (nueva && nueva.version !== antes) decir(nueva.manual ? { nueva: nueva.version, manual: true } : { nueva: nueva.version });
    }).catch(function (e) {
      ctx.log('Actualizaciones: ' + e.message);
      if (manual) error = e.motivo || 'No se pudo buscar actualizaciones: revisá la conexión a internet de la PC.';
      fase = nueva ? 'hay' : 'nada';
    }).then(function () { buscando = null; });
    return buscando;
  }

  // Baja a un .parte y lo renombra recién cuando el tamaño y el SHA-256 son los publicados.
  async function bajar(n) {
    var parte = path.join(dir, n.archivo + '.parte'), listo = path.join(dir, n.archivo), h = crypto.createHash('sha256'), f, r, trozo;
    limpiar();
    fs.mkdirSync(dir, { recursive: true });
    r = await fetch(n.url, { headers: { 'User-Agent': P.nombre }, signal: AbortSignal.timeout(30 * 60 * 1000) });
    if (!r.ok) throw new Error('la descarga respondió ' + r.status);
    f = await fs.promises.open(parte, 'w');
    try {
      for await (trozo of r.body) {
        bajado += trozo.length;
        if (bajado > n.tam) throw new Error('la descarga es más grande que lo publicado');
        h.update(trozo);
        await f.write(trozo);
      }
    } finally { await f.close(); }
    if (bajado !== n.tam || h.digest('hex') !== n.sha) throw new Error('el instalador bajado no coincide con el publicado');
    fs.renameSync(parte, listo);
  }
  function instalar() {
    if (fase !== 'hay' || !nueva || nueva.manual) return false;
    fase = 'bajando'; error = ''; bajado = 0;
    bajar(nueva).then(function () {
      fs.writeFileSync(INTENTO, nueva.version);
      fase = 'instalando';
      ctx.log('Actualizaciones: instalando ' + nueva.version);
      decir({ instalar: nueva.version });
      // El instalador cierra Dockit en segundos. Si seguimos acá, no arrancó.
      // En Linux lo cuenta la app: el sistema puede estar esperando la contraseña.
      if (paquete) return;
      tInstalar = setTimeout(function () { fase = 'hay'; error = 'No se pudo abrir el instalador. Probá de nuevo.'; }, 90000);
      tInstalar.unref();
    }).catch(function (e) {
      ctx.log('Actualizaciones: ' + e.message);
      limpiar();
      fase = 'hay'; error = 'No se pudo bajar la actualización. Probá de nuevo.';
    });
    return true;
  }
  // Solo en Linux: { instalacion: 'cancelada' | 'fallo' | 'sinpermiso' }. Con sinpermiso (el escritorio no tiene con qué pedir la contraseña), lo bajado queda y se dice cómo instalarlo. Si salió bien no llega nada: Dockit ya se cerró.
  if (paquete) app.alRecibir(function (m) {
    if (!m.instalacion || fase !== 'instalando') return;
    try { fs.unlinkSync(INTENTO); } catch (e) { /* ya no está */ }
    fase = 'hay'; error = m.instalacion === 'cancelada' ? '' : m.instalacion === 'sinpermiso' ? 'El sistema no pudo pedir la contraseña. Instalala desde una terminal: {0}' : 'La última actualización no se pudo instalar. Probá de nuevo.';
    orden = 'sudo ' + (paquete === 'rpm' ? 'rpm -U' : 'apt install') + ' "' + path.join(dir, nueva.archivo) + '"';
  });
  function limpiar() { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* el instalador todavía está abierto: la próxima */ } }

  // Si la última instalación no llegó a cambiar la versión, se dice: el instalador corre en silencio.
  function revisarIntento() {
    var v;
    try { v = fs.readFileSync(INTENTO, 'utf8'); fs.unlinkSync(INTENTO); } catch (e) { return; }
    if (!masNueva(v, ctx.version)) return;
    ctx.log('Actualizaciones: la ' + v + ' no se pudo instalar (actualizacion.log dice por qué).');
    error = 'La última actualización no se pudo instalar. Probá de nuevo.';
  }

  // Al minuto de arrancar y después una vez por día. Se mira cada hora porque los relojes largos no cuentan la suspensión.
  function vigilar() {
    if (!activa) return;
    revisarIntento();
    setTimeout(function () { if (fase !== 'bajando' && fase !== 'instalando') limpiar(); solo(); }, parseInt(E.DOCKIT_GITHUB_ESPERA, 10) || 60000).unref();
    setInterval(solo, DIA / 24).unref();
    ctx.config.alCambiar(solo);   // al sacar la pausa, si ya tocaba
  }
  // La de todos los días. En pausa (/pc › General) no se consulta nada; buscar a mano sigue andando.
  function solo() { if (ctx.config.get().actualizaciones && Date.now() - ultima > DIA) buscar(); }
  return { estado: estado, buscar: buscar, instalar: instalar, vigilar: vigilar };
}

module.exports = { crear: crear, masNueva: masNueva, elegir: elegir, elegirEntre: elegirEntre };
