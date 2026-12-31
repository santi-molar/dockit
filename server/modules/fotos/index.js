'use strict';
// Las imágenes del widget de fotos, en la carpeta fotos de los datos. Cuáles van, en qué orden y cómo, está en la configuración
// (config.js, interfaz.fotos). Por WiFi solo se leen (wifi/permisos.js).
var path = require('path'), TX = require('../../idioma'), H = require('../../http'), config = require('../../config'), imagenes = require('../../imagenes');

function crear(ctx) {
  var A = imagenes.crear(path.join(ctx.cfg.DATOS, 'fotos'), path.join(ctx.cfg.DATOS, 'config.json'), 86400000);   // un día: en /pc se puede deshacer mientras siga abierta
  config.alCambiar(A.programar);
  return { rutas: {
    'GET /api/fotos/imagen': A.servir,
    'POST /api/fotos/imagen': async function (req, res) {
      var img = await A.recibir(req, 3145728);
      if (!img) return H.json(res, 400, { error: 'bad_photo', reason: TX.t('No se pudo guardar la foto.') });
      H.json(res, 200, { img: img });
    }
  } };
}
module.exports = { crear: crear };
