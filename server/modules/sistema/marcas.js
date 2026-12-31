'use strict';
// Biblioteca de íconos para los accesos rápidos, en un solo buscador:
//   Simple Icons (marcas, siluetas; CC0 salvo los que indican otra licencia): clave "slug";
//   Tabler Icons (símbolos y algunas marcas, de línea; MIT): clave "tabler:nombre".
// Los datos están en marcas.json.gz y simbolos.json.gz (ver scripts/actualizar-marcas.js) y se leen recién la primera
// vez que hacen falta.
var fs = require('fs'), path = require('path'), zlib = require('zlib');
var M = null;
// Los nombres y etiquetas de Tabler están en inglés: palabras en español → las que hay que buscar.
var ES = {};
('abajo:down|abrir:open|accesibilidad:accessible|aceptar:check|actualizar:refresh,update|adelante:forward|agenda:calendar,address|agregar:plus,add|agua:droplet|ajustes:settings,adjustments|alarma:alarm|alerta:alert|almacenamiento:database,storage|amigos:users,friends|' +
'anotador:notebook,note|apagar:power|aplicaciones:apps|archivo:file|archivos:files,folder|arriba:up|atajo:keyboard,command|atras:back|audio:volume,headphones|auriculares:headphones,headset|auto:car|avion:plane|ayuda:help|banco:bank|bandera:flag|basura:trash|bateria:battery|' +
'bici:bike|billetera:wallet|bloc:notes,notebook|bloquear:lock|bluetooth:bluetooth|bolsa:bag|boton:button|brillo:brightness|brujula:compass|buscar:search|cable:plug|cafe:coffee|calculadora:calculator|calendario:calendar|calor:flame,temperature|cama:bed|camara:camera,video|' +
'camion:truck|campana:bell|cancion:music|candado:lock|captura:screenshot,capture|cara:mood,face|carpeta:folder|carrito:cart|carta:mail,card|casa:home|cerebro:brain|cerrar:x,close|cine:movie|cita:quote|ciudad:city|clave:key,password|clima:cloud,sun|codigo:code|cohete:rocket|' +
'cola:playlist,list|color:color,palette|comida:food,tools-kitchen|compartir:share|compras:shopping|compu:computer,desktop|computadora:computer,desktop|conectar:plug|conexion:network,wifi|configuracion:settings|consola:terminal,device-gamepad|contrasena:password|control:gamepad,controller|' +
'copiar:copy|corazon:heart|correo:mail|cortar:cut,scissors|cronometro:stopwatch,hourglass|cuaderno:notebook|cubo:cube|cumple:cake|dado:dice|datos:database,chart|deporte:ball,sport|derecha:right|descargar:download|descargas:download|deshacer:undo,arrow-back|diamante:diamond|' +
'dibujar:pencil,brush|dibujo:pencil,palette|diccionario:vocabulary,book|dinero:cash,coin,money|disco:disc,vinyl|documento:file,document|dolar:dollar|editar:edit,pencil|enlace:link|entrar:login|enviar:send|equipo:users,desktop|escanear:scan|escoba:broom|escritorio:desktop|' +
'escritura:writing,pencil|escudo:shield|escuela:school|espada:sword|estadistica:chart|estrella:star|estudio:book,school|etiqueta:tag|explorador:folder,compass|factura:receipt,invoice|fantasma:ghost|favorito:star,heart|fecha:calendar|filtro:filter|flecha:arrow|flor:flower|' +
'foco:bulb|foto:photo,camera|fotos:photo|fuego:flame,fire|futbol:football|galeria:photo|gato:cat|gente:users|gimnasio:barbell|globo:world,balloon|grabar:record|grafico:chart|gota:droplet|guardar:save,floppy|guitarra:guitar|herramienta:tool|herramientas:tools|historial:history|' +
'hoja:leaf,file|hora:clock|hospital:hospital|huella:fingerprint|idea:bulb|idioma:language|imagen:photo,image|impresora:printer|imprimir:printer|informacion:info|inicio:home|internet:world,wifi|izquierda:left|juego:gamepad,game|juegos:gamepad,game|lampara:lamp|lapiz:pencil|' +
'lento:snail|letra:letter,typography|libro:book|limpiar:broom,clear|lista:list|llamada:phone|llave:key|lluvia:rain|lugar:map,pin|luna:moon|lupa:search,zoom|luz:bulb,lamp|mago:wand|mail:mail|maleta:luggage,briefcase|mando:gamepad,controller|manzana:apple|mapa:map|maquina:robot,machine|' +
'mas:plus|mascara:mask|medico:stethoscope,medical|memoria:cpu,stack|menos:minus|mensaje:message|mensajes:message|mesa:table|microfono:microphone|mochila:backpack|modelo:cube|moneda:coin|monitor:screen,monitor|montana:mountain|moto:motorbike|mouse:mouse|mudo:mute,off|mujer:woman|mundo:world|' +
'musica:music|navegador:browser,world|navidad:christmas|nieve:snow|noche:moon|nota:note|notas:notes|noticias:news|notificacion:bell,notification|nube:cloud|numero:number|ocultar:eye-off|ojo:eye|ordenar:sort|pagina:browser,page|pago:credit-card,cash|pala:shovel|palabra:text,letter|' +
'pantalla:screen,desktop|papelera:trash|paraguas:umbrella|parlante:speaker|partitura:music|pausa:pause|peligro:alert,danger|pelicula:movie|pelota:ball|perfil:user|perro:dog|persona:user|pesas:barbell|pez:fish|piano:piano|pieza:puzzle|pincel:brush|pintar:paint,brush|pizza:pizza|' +
'planta:plant|play:play|portapapeles:clipboard|precio:tag,price|presentacion:presentation|privado:lock,spy|proceso:activity,cpu|programa:app,window|programar:code|prohibido:ban,forbid|proyecto:briefcase,folder|puerta:door|rayo:bolt|raton:mouse|rayos:bolt|rebobinar:rewind|red:network|' +
'regalo:gift|registro:file-text,list|regla:ruler|reiniciar:reload,refresh,restart|reloj:clock,watch|rendimiento:gauge,dashboard|repetir:repeat|reproducir:play|retroceder:back,rewind|reunion:users,presentation|robot:robot|rompecabezas:puzzle|ropa:shirt|rueda:wheel,settings|ruta:route|salir:logout|' +
'salud:heartbeat,health|seguridad:shield,security|servidor:server|silencio:mute,volume-off|silla:armchair,chair|sobre:mail|sol:sun|sonido:volume,sound|subir:upload|subtitulos:subtitles,badge-cc|suspender:moon,zzz|tabla:table|tablet:tablet|tarea:checklist,task|tareas:checklist,task|tarjeta:card|' +
'taza:cup,mug|teclado:keyboard|telefono:phone|tele:tv|television:tv|temperatura:temperature|temporizador:hourglass,timer|termometro:thermometer,temperature|texto:text|tienda:store,shopping|tierra:planet,world|tijera:scissors|tilde:check|tormenta:storm|trabajo:briefcase|traducir:language|tren:train|' +
'triste:sad|trofeo:trophy|ubicacion:pin,location|usuario:user|usuarios:users|varita:wand|velocidad:gauge,speed|ventana:window|ventilador:propeller,fan|ver:eye|viaje:plane,luggage|video:video|vino:glass,wine|volumen:volume|voz:microphone|zapatilla:shoe|zapato:shoe|' +
'calavera:skull|arma:gun,sword|pistola:gun|objetivo:target|mira:target,crosshair|corona:crown|castillo:castle|mate:cup,leaf|cerveza:beer|helado:ice-cream|bomba:bomb|huevo:egg|feliz:happy|sonrisa:smile|bebe:baby|arbol:tree|hongo:mushroom|mariposa:butterfly|insecto:bug|error:bug,alert|' +
'disquete:floppy|usb:usb|chip:cpu|procesador:cpu|placa:cpu|grabadora:microphone,record|transmitir:broadcast,cast|directo:live,broadcast|antena:antenna|satelite:satellite|radio:radio|podcast:microphone|ecualizador:adjustments,equalizer|mezclador:adjustments|cinta:tape|planilla:table,spreadsheet')
  .split('|').forEach(function (x) { var p = x.split(':'); ES[p[0]] = p[1].split(','); });
var ES_CLAVES = Object.keys(ES), VACIAS = { de: 1, del: 1, la: 1, el: 1, los: 1, las: 1, para: 1, un: 1, una: 1, y: 1, con: 1, mi: 1 };

function plano(s) { return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
function norm(s) { return plano(s).replace(/[^a-z0-9+]/g, ''); }
function leer(f, campo) { try { return JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, f))).toString('utf8'))[campo]; } catch (e) { return []; } }
function datos() {
  if (M) return M;
  var por = {}, nombre = {}, marcas, simbolos;
  marcas = leer('marcas.json.gz', 'marcas').map(function (x) {
    return { slug: x[0], titulo: x[1], color: x[2], d: x[3], claves: [norm(x[1]), norm(x[0])].concat(x[4].map(norm)) };
  });
  simbolos = leer('simbolos.json.gz', 'simbolos').map(function (x) {
    var marca = x[0].indexOf('brand-') === 0, n = marca ? x[0].slice(6) : x[0], t = n.replace(/-/g, ' ');
    return { slug: 'tabler:' + x[0], titulo: t.charAt(0).toUpperCase() + t.slice(1), color: null, trazos: x[1], nombre: n, marca: marca, tags: x[2] };
  });
  marcas.concat(simbolos).forEach(function (m) { por['$' + m.slug] = m; });
  // El título manda sobre los otros nombres de otra marca, y Simple Icons sobre las marcas de Tabler.
  marcas.forEach(function (m) { if (m.claves[0] && !nombre['$' + m.claves[0]]) nombre['$' + m.claves[0]] = m; });
  marcas.forEach(function (m) { m.claves.forEach(function (k) { if (k && !nombre['$' + k]) nombre['$' + k] = m; }); });
  simbolos.forEach(function (m) { var k = norm(m.nombre); if (m.marca && !nombre['$' + k]) nombre['$' + k] = m; });
  simbolos.forEach(function (m) { var k = m.marca && /^adobe-/.test(m.nombre) && norm(m.nombre.slice(6)); if (k && !nombre['$' + k]) nombre['$' + k] = m; });   // Photoshop, sin «Adobe»
  M = { marcas: marcas, simbolos: simbolos, por: por, nombre: nombre };
  return M;
}
function get(slug) { return datos().por['$' + slug] || null; }
// La marca que se llama igual que el acceso (sin contar mayúsculas, tildes ni espacios), o null. Si no hay, se prueba sin la versión, el
// año ni lo que le agregan los instaladores: «Photoshop 2026», «EA Updater». entero: solo con el nombre completo.
var SOBRA = /^(v?\d+([._]\d+)*|x64|x86|(64|32)-?bits?|updater|launcher|beta|preview)$/;
function porNombre(n, entero) {
  var N = datos().nombre, m = N['$' + norm(n)], p;
  if (m || entero) return m || null;
  p = plano(n).split(/[\s()[\]]+/).filter(function (x) { return x && !SOBRA.test(x); }).join('');
  return (p && N['$' + norm(p)]) || null;
}

// Qué tan bien un símbolo cumple una palabra: 0 es ese, 1 empieza con ella, 2 la tiene como etiqueta, 3 la contiene, 9 nada.
function puntos(m, p) {
  if (m.nombre === p) return 0;
  if (m.nombre.indexOf(p + '-') === 0) return 1;
  if (('-' + m.nombre + '-').indexOf('-' + p + '-') >= 0 || m.tags.indexOf(p) >= 0) return 2;
  return p.length > 2 && m.nombre.indexOf(p) >= 0 ? 3 : 9;
}
// Marcas y símbolos juntos, del parecido más exacto al menos (los tachados, "-off", un poco después). Todas las palabras tienen que coincidir.
function buscar(q, max) {
  var D = datos(), k = norm(q), total = D.marcas.length + D.simbolos.length, l = [], palabras;
  if (!k) return { total: total, marcas: [] };
  palabras = plano(q).split(/[^a-z0-9+]+/).filter(function (p) { return p && !VACIAS[p]; }).map(function (p) {
    var a = [[p, 0]];
    ES_CLAVES.forEach(function (e) {
      if (e === p || e + 's' === p || e + 'es' === p) ES[e].forEach(function (x, i) { a.push([x, i * 0.1]); });
      else if (p.length > 2 && e.indexOf(p) === 0) ES[e].forEach(function (x) { a.push([x, 0.5]); });   // a medio escribir
    });
    return a;
  });
  D.marcas.forEach(function (m, n) {
    var mejor = 9;
    m.claves.forEach(function (c) { var i = c.indexOf(k); if (i >= 0) mejor = Math.min(mejor, c === k ? -1 : i === 0 ? 0.9 : 2.9); });
    if (mejor < 9) l.push({ m: m, p: mejor, n: n });
  });
  if (palabras.length) D.simbolos.forEach(function (m, n) {
    var suma = 0;
    palabras.forEach(function (a) { var mejor = 99; a.forEach(function (x) { var v = puntos(m, x[0]); if (v < 9) mejor = Math.min(mejor, v + x[1]); }); suma += mejor; });
    if (suma < 99) l.push({ m: m, p: suma / palabras.length + (/-off$/.test(m.nombre) ? 0.6 : 0), n: n });
  });
  l.sort(function (a, b) { return a.p - b.p || a.n - b.n; });
  return { total: total, marcas: l.slice(0, max).map(function (x) { return { slug: x.m.slug, titulo: x.m.titulo }; }) };
}
// Ícono blanco. El margen lo deja del tamaño de los demás íconos de los accesos.
function svg(slug) {
  var m = get(slug);
  if (!m) return null;
  return Buffer.from(m.trazos ?
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 28 28" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + m.trazos.map(function (d) { return '<path d="' + d + '"/>'; }).join('') + '</svg>' :
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1.5 -1.5 27 27" fill="#fff"><path d="' + m.d + '"/></svg>');
}
module.exports = { get: get, porNombre: porNombre, buscar: buscar, svg: svg };
