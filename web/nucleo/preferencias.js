// Cómo se ve Dockit: tema de color, estilo del reloj, tamaño de la letra, avisos, suspensión, lugares de Inicio, tiempos del pomodoro, fotos y playlists de su widget. Se elige en la PC (/pc,
// Personalización y General) y es lo mismo para todos los dispositivos (server/config.js, interfaz).
// Acá se guarda la última copia (localStorage sk.interfaz) y se aplica en el <head>, para dibujar bien desde el primer
// cuadro. Cada respuesta de la PC trae la marca de lo que tiene (X-Interfaz, nucleo/api.js): si es otra, se vuelve a pedir.
(function () {
  'use strict';
  var SK = window.SK = window.SK || {}, raiz = document.documentElement, I = null, pidiendo = 0;
  try { I = JSON.parse(localStorage.getItem('sk.interfaz')); } catch (e) { /* sin almacenamiento */ }
  I = I || {};

  // Los colores están en styles/temas.css. El de fábrica (dockit) es el de tokens.css: no lleva data-tema.
  function tema() { if (!I.tema || I.tema === 'dockit') raiz.removeAttribute('data-tema'); else raiz.setAttribute('data-tema', I.tema); }
  tema();

  function estilo(k) { return /^(gordo|pildora|galleta)$/.test(k) ? k : 'clasico'; }

  SK.interfaz = function () { return I; };
  SK.pref = {
    letra: function () { return I.letra === 'grande' ? 'grande' : 'normal'; },
    reloj: function () { return estilo(I.reloj); },
    relojClima: function () { return I.relojClima !== false; },
    relojSus: function () { return estilo(I.reloj === 'ninguno' ? I.relojSus : I.reloj); },   // el de la suspensión es el de Inicio
    avisos: function () { return I.avisos === 'from' || I.avisos === 'off' ? I.avisos : 'txt'; },   // con texto, solo remitente, apagados
    suspension: function () { return typeof I.suspension === 'number' ? I.suspension : 30; },   // minutos; 0, nunca
    ocultas: function () { return SK.lugares.opciones(I, SK.movil); },   // las barras que no se ven en Inicio
    discord: function () { var a = I.discordAbre; if (a && typeof a === 'object') a = a[SK.movil ? 'celular' : 'tablet']; return a !== false; }   // si se abre en Inicio al tocar su acceso
  };
  SK.interfazPC = function (v) {
    if (!v || v === I.v || pidiendo) return;
    pidiendo = 1;
    SK.lx('GET', '/api/interfaz', null, function (s, d) {
      var antes = I;
      pidiendo = 0;
      if (s !== 200 || !d) return;   // se reintenta con la próxima respuesta
      I = d;
      try { localStorage.setItem('sk.interfaz', JSON.stringify(d)); } catch (e) { /* dura hasta recargar */ }
      tema();
      [['tema', 'tema'], ['mate', 'mate'], ['reloj', 'reloj'], ['relojClima', 'reloj'], ['discordAbre', 'widgets'], ['discord', 'widgets'], ['letra', 'letra'], ['avisos', 'avisos'], ['suspension', 'suspension'], ['inicio', 'widgets'], ['lugares', 'widgets'], ['directos', 'widgets'], ['celular', 'widgets'], ['ocultar', 'widgets'], ['pomodoro', 'pomodoro'], ['fotos', 'fotos'], ['playlists', 'playlists']].forEach(function (x) {
        if (JSON.stringify(antes[x[0]]) !== JSON.stringify(d[x[0]])) SK.emit('preferencias', x[1]);
      });
    });
  };
})();
