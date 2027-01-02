'use strict';
// Configuración base: nombre del producto (producto.json), puerto y carpetas.
// Se carga ANTES que cualquier módulo: algunos leen process.env al requerirse.
// .env es solo para desarrollo; quien instala Dockit configura todo desde la página de la PC.
// Con el mismo nombre, el entorno real gana al .env.
var fs = require('fs'), os = require('os'), path = require('path'), plataforma = require('./plataforma');

var RAIZ = path.join(__dirname, '..');
var PRODUCTO = JSON.parse(fs.readFileSync(path.join(RAIZ, 'producto.json'), 'utf8'));

function cargarEnv(archivo) {
  var txt;
  try { txt = fs.readFileSync(archivo, 'utf8'); } catch (e) { return; }
  txt.replace(/^﻿/, '').split(/\r?\n/).forEach(function (l) {
    var m = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l);
    if (!m || /^\s*#/.test(l)) return;
    if (process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  });
}

// DOCKIT_SIN_ENV=1 (pruebas): ignora el .env, para medir los valores por defecto.
if (process.env.DOCKIT_SIN_ENV !== '1') cargarEnv(path.join(RAIZ, '.env'));

var E = process.env;
var PUERTO = parseInt(E.DOCKIT_PORT, 10) || 3000; // el del dispositivo por USB (adb reverse tcp:3000); otro con DOCKIT_PORT
// Datos del usuario (tokens, ajustes, accesos a apps): fuera de la carpeta de instalación, así las actualizaciones no los tocan.
var DATOS = E.DOCKIT_DATA_DIR || (plataforma.LINUX ? plataforma.linux.datos(PRODUCTO.carpetaDatos) : E.APPDATA ? path.join(E.APPDATA, PRODUCTO.carpetaDatos) : path.join(os.homedir(), '.' + PRODUCTO.carpetaDatos.toLowerCase()));

module.exports = {
  PRODUCTO: PRODUCTO,
  RAIZ: RAIZ,
  WEB: path.join(RAIZ, 'web'),
  APPS: path.join(DATOS, 'apps'),
  HOST: '127.0.0.1',
  PUERTO: PUERTO,
  DATOS: DATOS
};
