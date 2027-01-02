'use strict';
// El atajo de la nota rápida. Lo escucha la app de la PC (app/Dockit.cs), que es la que abre la ventanita: acá se le dice qué
// teclas son, { atajo: { n, mods, tecla } } o { atajo: { n } } para dejar de escuchar, y contesta { atajo: n, bien } según si Windows
// se las dio o ya las tiene otro programa. En Linux puede ser { …, hay: false }: ese escritorio no deja tener atajos propios. Sin el widget de notas en ningún dispositivo no se escucha, y las teclas quedan libres:
// el elegido sigue guardado para cuando vuelva.
var app = require('../../app'), config = require('../../config'), teclas = require('../../teclas'), cuadricula = require('../../../web/nucleo/cuadricula'), TX = require('../../idioma'), plataforma = require('../../plataforma');
var BIT = { alt: 1, ctrl: 2, shift: 4, win: 8 }, ESPERA = 2000;

function puestas(i) { return !!cuadricula.donde(cuadricula.de(i, []), 'notas') || !!cuadricula.dondeCelular(i, 'notas'); }
function elegido(c) { c = c || config.get(); return puestas(c.interfaz) ? c.atajoNota : null; }

function crear() {
  var como = 'sinapp', puesto, n = 0, esperan = {};   // puesto: lo último que se le dijo a la app
  app.alRecibir(function (m) { if (esperan[m.atajo]) esperan[m.atajo](m.bien === true, m.hay !== false); });
  // Resuelve cómo quedó: 'bien', 'ocupado', 'apagado', 'nohay' (Linux) o 'sinapp' (Dockit corre sin su app, o la app no contesta).
  // 'preguntando': en Linux, el escritorio le está preguntando a la persona; la respuesta llega cuando conteste.
  function poner(l) {
    var yo = ++n, o = { n: yo };
    puesto = JSON.stringify(l);
    if (!app.ACTIVA) return Promise.resolve('sinapp');
    if (l) { o.mods = l.slice(0, -1).reduce(function (a, k) { return a | BIT[k]; }, 0); o.tecla = teclas.codigos(l).pop(); }
    return new Promise(function (si) {
      var t = setTimeout(function () { if (plataforma.LINUX && l) { if (yo === n) como = 'preguntando'; si('preguntando'); } else fin('sinapp'); }, ESPERA);
      function fin(r) { clearTimeout(t); delete esperan[yo]; if (yo === n) como = r; si(r); }
      esperan[yo] = function (bien, hay) { fin(!l ? 'apagado' : bien ? 'bien' : hay ? 'ocupado' : 'nohay'); };
      app.decir({ atajo: o });
    });
  }
  function ver() { return { teclas: config.get().atajoNota, estado: config.get().atajoNota || como === 'sinapp' ? como : 'apagado' }; }
  return {
    iniciar: function () {
      poner(elegido());
      config.alCambiar(function (c) { var l = elegido(c); if (JSON.stringify(l) !== puesto) poner(l); });
    },
    // Si lo tenía otro programa, se vuelve a probar: quizás ya se cerró.
    estado: async function () { if (como !== 'bien' && como !== 'preguntando' && app.ACTIVA) await poner(elegido()); return ver(); },
    // Primero se prueba: uno que tiene otro programa no se guarda, y sigue el de antes.
    cambiar: async function (l) {
      var nuevo = l === null ? null : teclas.global(l), r;
      if (l !== null && !nuevo) return { error: 'bad_shortcut', reason: TX.t('Elegí una tecla y al menos dos entre Ctrl, Alt, Shift y Win.') };
      if (await poner(nuevo) === 'ocupado') { await poner(elegido()); return Object.assign({ error: 'busy', reason: TX.t('Windows u otro programa ya usa esas teclas. Probá con otras.') }, ver()); }
      r = config.set({ atajoNota: nuevo });
      if (r.error) { await poner(elegido()); return Object.assign({ error: r.error, reason: TX.t('No se pudo guardar el atajo.') }, ver()); }
      return ver();
    }
  };
}
module.exports = { crear: crear };
