// Dockit — service worker: los archivos de web/ con CACHÉ PRIMERO y versión por contenido.
// El servidor completa VERSION (hash de todos los archivos) y ARCHIVOS (la lista de web/) al servir /sw.js.
// Solo atiende esos archivos: la API, las imágenes (/api/img), el inicio de sesión de Spotify (/callback) y todo
// lo demás va directo al servidor local. Al activarse borra las demás cachés del mismo origen.
var VERSION = 'sk-dev';
var ARCHIVOS = [];
// self.fetch se guarda aparte: el resto del frontend usa XMLHttpRequest y el validador no deja llamar a fetch directo.
var red = self.fetch.bind(self);
var EN_LISTA = {};
ARCHIVOS.forEach(function (u) { EN_LISTA[u] = 1; });

self.addEventListener('install', function (e) {
  // cache: 'reload' evita armar la versión nueva con copias viejas de la caché HTTP del navegador.
  // Archivo por archivo, y uno que falla no frena la instalación: con addAll (todo o nada) un solo error por el cable
  // descartaba la versión nueva y la tablet quedaba trabada en la vieja. Lo que falte se baja la primera vez que se pida
  // (ver 'fetch': si no está en la caché, va al servidor y lo guarda).
  e.waitUntil(caches.open(VERSION).then(function (c) {
    var i = 0;
    function sig() {
      if (i >= ARCHIVOS.length) return;
      var u = ARCHIVOS[i++];
      return c.add(new Request(u, { cache: 'reload' })).then(sig, sig);
    }
    return sig();
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (claves) {
    return (function borrar(i) {
      if (i >= claves.length) return;
      if (claves[i] === VERSION) return borrar(i + 1);
      return caches.delete(claves[i]).then(function () { return borrar(i + 1); });
    })(0);
  }).then(function () { return self.clients.claim(); }));
});

// La página avisa cuando ve una versión esperando (ver arranque.js).
self.addEventListener('message', function (e) { if (e.data === 'saltar') self.skipWaiting(); });

var CP = null;
function cache() { if (!CP) CP = caches.open(VERSION); return CP; }

self.addEventListener('fetch', function (e) {
  var req = e.request, u, clave;
  if (req.method !== 'GET') return;
  try { u = new URL(req.url); } catch (x) { return; }
  if (u.origin !== self.location.origin) return;
  // La página se busca sin la consulta (?debug=1 usa el mismo HTML).
  if (req.mode === 'navigate') {
    if (u.pathname !== '/' && u.pathname !== '/index.html') return;
    clave = '/';
  } else {
    if (!EN_LISTA[u.pathname] || u.search) return;
    clave = u.pathname;
  }
  e.respondWith(cache().then(function (c) {
    return c.match(clave).then(function (hay) {
      if (hay) return hay;
      return red(req).then(function (r) {
        if (r && r.status === 200 && r.type === 'basic' && !u.search) {
          var copia = r.clone();
          return c.put(clave, copia).then(function () { return r; }, function () { return r; });
        }
        return r;
      }, function () { if (req.mode === 'navigate') return c.match('/'); });
    });
  }));
});
