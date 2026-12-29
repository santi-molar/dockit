// Lo que solo existe dentro de Dockit Launcher (la APK, Etapa 15; GUIA-ESTILO.md §11), por window.DockitAndroid:
//   - brillo bajo durante la suspensión;
//   - apps de la tablet: un diálogo para abrirlas, que sale de la barra lateral o manteniendo presionado el reloj. Solo con Dockit como
//     pantalla de inicio: si no, para eso está la de siempre.
// En el navegador (sin la APK) no hace nada.
(function () {
  'use strict';
  var SK = window.SK;
  var BRILLO_SUSPENSION = 0.05;   // la hora gigante sigue legible de noche

  function puente() { return window.DockitAndroid || null; }

  SK.nombreApps = SK.movil ? SK.t('Apps del celular') : SK.t('Apps de la tablet');
  SK.tablet = {
    hay: function () { var p = puente(); return !!(p && p.apps && p.abrir && p.esInicio && p.esInicio()); },
    apps: abrirApps
  };

  SK.on('suspension', function (on) {
    var p = puente();
    if (p && p.brillo) try { p.brillo(on ? BRILLO_SUSPENSION : -1); } catch (e) { /* APK vieja */ }
  });

  // Diálogo con las apps de la tablet (lista de la APK: nombre e ícono). Tocar una la abre y cierra el diálogo.
  function abrirApps(alCerrar) {
    var p = puente(), grilla = SK.el('div', 'apps-tablet'), d;
    if (!SK.tablet.hay()) return;
    grilla.appendChild(SK.texto('p', 'apps-tablet-nota', SK.t('Buscando apps…')));
    d = SK.dialogo({ titulo: SK.nombreApps, ancho: 760, cuerpo: grilla, clase: 'dialogo-apps-tablet', alCerrar: alCerrar });
    // La lista se arma en la APK (íconos incluidos): se pide después de que se vea el diálogo.
    setTimeout(function () {
      var l = [];
      try { l = JSON.parse(p.apps()) || []; } catch (e) { l = []; }
      grilla.textContent = '';
      if (!l.length) { grilla.appendChild(SK.texto('p', 'apps-tablet-nota', SK.t('No se encontraron apps.'))); return; }
      l.forEach(function (a) {
        var b = SK.el('button', 'btn app-tablet'), img = SK.el('img');
        img.alt = '';
        img.src = a.icono;
        b.appendChild(img);
        b.appendChild(SK.texto('span', 'app-tablet-nombre', a.nombre));
        b.setAttribute('aria-label', SK.t('Abrir {0}', a.nombre));
        b.addEventListener('click', function () {
          var ok = false;
          try { ok = p.abrir(a.paquete); } catch (e) { ok = false; }
          if (ok) d.cerrar(); else SK.toast(SK.t('No se pudo abrir {0}', a.nombre));
        });
        grilla.appendChild(b);
      });
      d.centrar();
    }, 60);
  }
})();
