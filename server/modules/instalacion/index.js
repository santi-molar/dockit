'use strict';
// Lo que depende de tener Dockit instalado en la PC: actualizaciones, inicio con Windows y servicio de temperaturas.
// Lo que hay que ejecutar (instaladores) lo abre la app, por el canal de app.js. Ninguna ruta se habilita por WiFi.
var fs = require('fs'), path = require('path');
var H = require('../../http'), TX = require('../../idioma'), app = require('../../app'), plataforma = require('../../plataforma');

function crear(ctx) {
  var E = process.env, RAIZ = ctx.cfg.RAIZ, EXE = app.ACTIVA && E.DOCKIT_APP_EXE || '';
  // Instalado: está el desinstalador. Desde el código (npm start, app\build) no se busca ni se instala nada.
  var PAQUETE = plataforma.LINUX ? require('./paquete').leer(RAIZ) : null, INSTALADO = app.ACTIVA && (plataforma.LINUX ? !!PAQUETE : fs.existsSync(path.join(RAIZ, 'unins000.exe')));
  // La versión de los sensores (armar.ps1) está en el paquete y, si se instalaron bien, en Archivos de programa.
  var SENSORES = path.join(RAIZ, 'sensores', 'version.txt'), PUESTOS = path.join(E.ProgramW6432 || E.ProgramFiles || 'C:\\Program Files', ctx.cfg.PRODUCTO.nombre + ' Sensores', 'version.txt');
  var act = require('./actualizaciones').crear(ctx, INSTALADO, app.decir, PAQUETE), inicio = INSTALADO && EXE ? require(plataforma.LINUX ? './inicio-linux' : './inicio').crear(ctx.cfg.PRODUCTO.nombre, EXE) : null;

  function leer(f) { try { return fs.readFileSync(f, 'utf8').trim(); } catch (e) { return ''; } }
  // null (no hay nada que hacer), 'instalar' o 'actualizar'.
  function sensores() { var trae = INSTALADO && leer(SENSORES), hay = trae && leer(PUESTOS); return !trae || hay === trae ? null : hay ? 'actualizar' : 'instalar'; }
  // novedades: las versiones que falta contar. inicio: null si no se maneja desde acá.
  async function estado() {
    return {
      version: ctx.version, novedades: ctx.novedades.pendientes(), actualizaciones: INSTALADO ? act.estado() : null, inicio: inicio ? await inicio.leer() : null,
      sensores: sensores()
    };
  }
  async function responder(res) { H.json(res, 200, await estado()); }
  function soloInstalado(res) { if (INSTALADO) return true; H.json(res, 409, { error: 'not_installed' }); return false; }

  return {
    alIniciar: act.vigilar,
    rutas: {
      'GET /api/instalacion': function (req, res) { return responder(res); },
      'POST /api/instalacion/vistas': function (req, res) { ctx.novedades.anotar(); return responder(res); },
      'POST /api/instalacion/buscar': async function (req, res) { if (!soloInstalado(res)) return; await act.buscar(true); await responder(res); },
      'POST /api/instalacion/actualizar': async function (req, res) {
        if (!soloInstalado(res)) return;
        if (!act.instalar()) return H.json(res, 409, { error: 'no_update' });
        await responder(res);
      },
      'POST /api/instalacion/inicio': async function (req, res) {
        var b = await H.leerJson(req, 256);
        if (!inicio) return H.json(res, 409, { error: 'not_installed' });
        if (!b || typeof b.activo !== 'boolean') return H.json(res, 400, { error: 'bad_value' });
        if (!(await inicio.poner(b.activo))) return H.json(res, 500, { error: 'save_failed', reason: TX.t('Windows no dejó cambiar el inicio automático.') });
        await responder(res);
      },
      'POST /api/instalacion/sensores': function (req, res) {
        if (!soloInstalado(res)) return;
        app.decir({ sensores: true });
        return responder(res);
      }
    }
  };
}
module.exports = { crear: crear };
