// Barra inferior (GUIA-ESTILO.md §3): anterior / reproducir / siguiente, mini reproductor y volumen (el del equipo de
// Spotify, o el general de Windows en el modo básico: nucleo/reproductor.js).
// Tocar el mini reproductor abre la Letra; Spotify se abre desde su acceso en Inicio (la barra no lo abre). Se pinta solo cuando algo cambia (el reproductor avisa).
(function () {
  'use strict';
  var SK = window.SK;

  SK.barraInferior = function (raiz) {
    var R = SK.rep, barra = SK.el('div', 'barra-inf'), ctl = SK.el('div', 'barra-ctl');
    var ant, pp, sig, mini, portada, titulo, artista, avance, vol, C = {};
    barra.setAttribute('role', 'region');
    barra.setAttribute('aria-label', SK.t('Reproductor'));

    function boton(clase, icono, tam, etiqueta, accion) {
      var b = SK.el('button', 'btn ' + clase, SK.icono(icono, tam));
      b.setAttribute('aria-label', etiqueta);
      b.addEventListener('click', accion);
      return b;
    }
    ant = boton('plano', 'anterior', 28, SK.t('Anterior'), function () { R.anterior(); });
    pp = boton('fab', 'reproducir', 28, SK.t('Reproducir'), function () { R.alternar(); });
    sig = boton('plano', 'siguiente', 28, SK.t('Siguiente'), function () { R.siguiente(); });
    ctl.appendChild(ant);
    ctl.appendChild(pp);
    ctl.appendChild(sig);

    mini = SK.el('button', 'btn mini');
    portada = SK.el('img', 'mini-portada');
    portada.alt = '';
    // Sin portada (o si no carga): queda el cuadrado de color, sin el ícono de imagen rota.
    portada.addEventListener('error', function () { portada.classList.add('sin-img'); tenir(null); });
    portada.addEventListener('load', function () { portada.classList.remove('sin-img'); tenir(portada); });
    mini.appendChild(portada);
    var textos = mini.appendChild(SK.el('span', 'mini-textos'));
    titulo = textos.appendChild(SK.el('span', 'mini-titulo recorte'));
    artista = textos.appendChild(SK.el('span', 'mini-artista recorte'));
    mini.appendChild(SK.el('span', 'mini-nota', SK.icono('corchea', 24)));
    avance = mini.appendChild(SK.el('span', 'mini-pista')).appendChild(SK.el('span', 'mini-avance'));
    mini.addEventListener('click', function () { SK.ir('letra'); });

    vol = SK.deslizador({ vertical: false, etiqueta: SK.t('Volumen'), icono: SK.icono('volumen', 22), alCambiar: function (v, final) {
      R.ponerVolumen(v, final);   // el reproductor ignora el eco del valor viejo mientras tanto
      C.vol = v;
    } });
    vol.activar(false);   // hasta saber si hay sesión y equipo

    barra.appendChild(ctl);
    barra.appendChild(mini);
    barra.appendChild(vol.el);
    raiz.appendChild(barra);

    // Tinte de la tarjeta según la portada: un muestreo de 16 × 16 por canción.
    // Del color promedio se toma el tono; la luminosidad y la saturación son las del frame 01 (tarjeta 15 %,
    // artista 70 %, pista 26 %), así el contraste no depende de la portada. Colores sólidos, sin transparencias.
    var LIENZO = null;
    function tenir(img) {
      var x, d, r = 0, g = 0, b = 0, n = 0, i, hsl, s;
      if (!img) { ['--mini', '--mini-text', '--mini-pista'].forEach(function (k) { mini.style.removeProperty(k); }); return; }
      try {
        if (!LIENZO) { LIENZO = document.createElement('canvas'); LIENZO.width = LIENZO.height = 16; }
        x = LIENZO.getContext('2d');
        x.clearRect(0, 0, 16, 16);
        x.drawImage(img, 0, 0, 16, 16);
        d = x.getImageData(0, 0, 16, 16).data;
      } catch (e) { tenir(null); return; }   // portada no legible: el color fijo del frame
      for (i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
      if (!n) return;
      hsl = SK.aHsl(r / n, g / n, b / n);
      s = Math.min(hsl[1], 0.7) * 0.45;   // 0 en portadas grises; como mucho 31 % (el frame usa 11 %)
      mini.style.setProperty('--mini', SK.hsl(hsl[0], s, 0.151));
      mini.style.setProperty('--mini-text', SK.hsl(hsl[0], s * 1.2, 0.696));
      mini.style.setProperty('--mini-pista', SK.hsl(hsl[0], s * 0.9, 0.263));
    }

    function cambio(k, v) { if (C[k] === v) return false; C[k] = v; return true; }
    SK.on('reproductor', function (d) {
      var it = d && d.item, sonando = !!(d && d.is_playing), vacio = R.vacio(), x, v;
      x = it ? it.name : d ? '—' : vacio[0];
      if (cambio('ti', x)) titulo.textContent = x;
      x = it ? SK.artistas(it) || it.app || '' : d ? '' : vacio[1];
      if (cambio('ar', x)) artista.textContent = x;
      x = it ? SK.imagen(it, 64) : '';
      if (cambio('img', x)) { if (x) portada.src = x; else { portada.removeAttribute('src'); portada.classList.add('sin-img'); tenir(null); } }
      x = (it ? it.name + ', ' + SK.artistas(it) : titulo.textContent) + '. ' + SK.t('Abrir la letra');
      if (cambio('mini', x)) mini.setAttribute('aria-label', x);
      if (cambio('pp', sonando)) {
        pp.innerHTML = SK.icono(sonando ? 'pausa' : 'reproducir', 28);
        pp.setAttribute('aria-label', sonando ? SK.t('Pausar') : SK.t('Reproducir'));
      }
      v = R.volumen();
      if (cambio('vol', v)) { vol.activar(v !== null); vol.poner(v === null ? 0 : v); }
    });
    SK.on('avance', function (p) {
      var it = R.d && R.d.item, du = it ? it.duration_ms : 0, w = du ? Math.round(Math.max(0, Math.min(1, p / du)) * 1000) / 10 : 0, antes = C.av;
      if (!cambio('av', w)) return;
      // El avance de cada segundo va directo; solo se animan los saltos (ver SK.onda).
      avance.style.transition = antes === undefined || Math.abs(w - antes) < SK.SALTO * 100 ? 'none' : 'transform var(--motion-normal) var(--ease-estandar)';
      avance.style.transform = 'translateX(' + (w - 100) + '%)';
    });
  };
})();
