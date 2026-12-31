// Íconos de interfaz (GUIA-ESTILO.md §4): SVG de línea, trazo 1,9, puntas redondeadas, en una grilla de 24.
// Los trazos están copiados de los frames; "pausa" y "repetir" no figuran en ellos y siguen el mismo estilo.
// Los íconos de apps (accesos, mezclador) no van acá: son imágenes o la tabla proceso → SVG de la Etapa 6.
(function () {
  'use strict';
  var SK = window.SK;
  var LINEA = 'fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"';
  var LLENO = 'fill="currentColor"';
  var PARLANTE = '<path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/>';
  var CORAZON = 'M12 20.5s-7.5-4.6-9.5-9.3C1.2 8 3.4 4.5 7 4.5c2 0 3.6 1.1 5 2.8 1.4-1.7 3-2.8 5-2.8 3.6 0 5.8 3.5 4.5 6.7-2 4.7-9.5 9.3-9.5 9.3z';

  var I = {
    // Discord
    microfono: [LINEA, '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'],
    auriculares: [LINEA, '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4.5" height="6.5" rx="2"/><rect x="16.5" y="14" width="4.5" height="6.5" rx="2"/>'],
    'microfono-no': [LINEA, '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M4 3l16 18"/>'],
    'auriculares-no': [LINEA, '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4.5" height="6.5" rx="2"/><rect x="16.5" y="14" width="4.5" height="6.5" rx="2"/><path d="M3 3l18 18"/>'],
    // Barra lateral
    inicio: [LINEA, '<path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z"/>'],
    mezclador: [LINEA, '<path d="M6 4v16M12 4v16M18 4v16"/><rect x="3.8" y="13" width="4.4" height="3" rx="1.5" fill="currentColor"/><rect x="9.8" y="7" width="4.4" height="3" rx="1.5" fill="currentColor"/><rect x="15.8" y="11" width="4.4" height="3" rx="1.5" fill="currentColor"/>'],
    ajustes: [LINEA, '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>'],

    // Reproductor
    anterior: [LLENO, '<rect x="5" y="5" width="2.6" height="14" rx="1.3"/><path d="M19 5.8v12.4a1 1 0 0 1-1.5.9L9 12.9a1 1 0 0 1 0-1.8l8.5-6.2a1 1 0 0 1 1.5.9z"/>'],
    reproducir: [LLENO, '<path d="M8 5.2v13.6a1 1 0 0 0 1.5.9l10.6-6.8a1 1 0 0 0 0-1.8L9.5 4.3A1 1 0 0 0 8 5.2z"/>'],
    pausa: [LLENO, '<rect x="6" y="5" width="4.2" height="14" rx="1.4"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.4"/>'],
    siguiente: [LLENO, '<rect x="16.4" y="5" width="2.6" height="14" rx="1.3"/><path d="M5 5.8v12.4a1 1 0 0 0 1.5.9l8.5-6.2a1 1 0 0 0 0-1.8L6.5 4.9A1 1 0 0 0 5 5.8z"/>'],
    aleatorio: [LINEA, '<path d="M3 7h3c5 0 6 10 11 10h4M3 17h3c1.5 0 2.6-.8 3.5-2M14.5 9C15.4 7.8 16.5 7 18 7h3"/><path d="M19 4l3 3-3 3M19 14l3 3-3 3"/>'],
    repetir: [LINEA, '<path d="M17 3l3 3-3 3"/><path d="M4 12v-1.5A4.5 4.5 0 0 1 8.5 6H20"/><path d="M7 21l-3-3 3-3"/><path d="M20 12v1.5a4.5 4.5 0 0 1-4.5 4.5H4"/>'],
    'me-gusta': [LLENO, '<path d="' + CORAZON + '"/>'],
    'me-gusta-no': [LINEA, '<path d="' + CORAZON + '"/>'],
    corchea: ['', '<circle cx="8" cy="18" r="2.6" fill="currentColor"/><path d="M10.6 18V4.5c.9 3.2 6.2 3.2 6.2 8.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>'],
    musica: [LINEA, '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>'],
    cola: [LINEA, '<path d="M4 6h16M4 12h16M4 18h9"/>'],
    letra: [LINEA, '<path d="M4 7h16M4 12h10M4 17h13"/>'],

    // Volumen
    volumen: ['', PARLANTE + '<path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>'],
    silenciado: ['', PARLANTE + '<path d="M16.5 9.5l5 5M21.5 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>'],
    salida: [LINEA, '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>'],
    tablet: [LINEA, '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M11 18h2"/>'],
    altavoz: [LINEA, '<rect x="6" y="3" width="12" height="18" rx="3"/><circle cx="12" cy="14" r="3"/><path d="M12 7.5h.01"/>'],
    // Barras quietas del equipo o la canción que suena (frames 15 y 17): no se animan.
    sonando: [LLENO, '<rect x="4" y="9" width="3.2" height="11" rx="1.6"/><rect x="10.4" y="4" width="3.2" height="16" rx="1.6"/><rect x="16.8" y="12" width="3.2" height="8" rx="1.6"/>'],
    // Accesos de acciones de Windows y atajos de teclado (se dibujan en blanco sobre el color del acceso).
    captura: [LINEA, '<path d="M4 8.5V5.5A1.5 1.5 0 0 1 5.5 4h3M15.5 4h3A1.5 1.5 0 0 1 20 5.5v3M20 15.5v3a1.5 1.5 0 0 1-1.5 1.5h-3M8.5 20h-3A1.5 1.5 0 0 1 4 18.5v-3"/><circle cx="12" cy="12" r="3"/>'],
    candado: [LINEA, '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2"/>'],
    escritorio: [LINEA, '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 16h18M6.5 18h.01M9.5 18h.01"/>'],
    tareas: [LINEA, '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M6.5 12.5h2.5l2-4 2 7 1.8-3h2.7"/>'],
    temporizador: [LINEA, '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 1.5M9.5 2.8h5"/>'],
    claude: [LINEA, '<path d="M6 7h12v8H6zM3 10h3M18 10h3M8.5 15v3M15.5 15v3M9.5 10v1.5M14.5 10v1.5"/>'],
    reiniciar: [LINEA, '<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4v4.5h4.5"/>'],
    carpeta: [LINEA, '<path d="M3 7.5A2 2 0 0 1 5 5.5h4l2 2.5h8a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'],
    descargas: [LINEA, '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>'],
    luna: [LINEA, '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'],
    teclado: [LINEA, '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14h8"/>'],
    celular: [LINEA, '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>'],

    // Página de la PC: widgets de Inicio y secciones
    'flecha-izquierda': [LINEA, '<path d="M15 5l-7 7 7 7"/>'],
    'flecha-derecha': [LINEA, '<path d="M9 5l7 7-7 7"/>'],
    'flecha-abajo': [LINEA, '<path d="M5 9l7 7 7-7"/>'],
    'flecha-arriba': [LINEA, '<path d="M5 15l7-7 7 7"/>'],
    directos: [LINEA, '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>'],
    accesos: [LINEA, '<path d="M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z"/>'],
    nube: [LINEA, '<path d="M7 18h10a4 4 0 0 0 .6-7.9A6 6 0 0 0 6.2 11.1 3.5 3.5 0 0 0 7 18z"/>'],
    enlace: [LINEA, '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'],

    // Generales
    apagar: ['fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"', '<path d="M12 3.5v8"/><path d="M7 6.5a7.5 7.5 0 1 0 10 0"/>'],
    sinPc: [LINEA, '<path d="M7.5 4H19a2 2 0 0 1 2 2v9M17 17H5a2 2 0 0 1-2-2V5.5M12 17v3M8.5 20h7M3 3l18 18"/>'],
    atajos: [LINEA, '<rect x="4" y="4" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"/>'],
    mouse: [LINEA, '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 7v3"/>'],
    apps: [LLENO, '<circle cx="6" cy="6" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="6" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="18" cy="12" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="12" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>'],
    cerrar: ['fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"', '<path d="M6 6l12 12M18 6L6 18"/>'],
    tilde: ['fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"', '<path d="M5 12.5l4.5 4.5L19 7.5"/>'],
    estrella: [LLENO, '<path d="M12 3.2l2.6 5.5 6 .8-4.4 4.1 1.1 6L12 16.7l-5.3 2.9 1.1-6L3.4 9.5l6-.8z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>'],
    'estrella-vacia': [LINEA, '<path d="M12 3.2l2.6 5.5 6 .8-4.4 4.1 1.1 6L12 16.7l-5.3 2.9 1.1-6L3.4 9.5l6-.8z"/>'],
    nota: [LINEA, '<path d="M5 4h14a1 1 0 0 1 1 1v9l-6 6H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z"/><path d="M20 14h-5a1 1 0 0 0-1 1v5"/>'],
    texto: [LINEA, '<path d="M5 7V5h14v2M12 5v14M9.5 19h5"/>'],
    tareas: [LINEA, '<path d="M4 6.5l1.5 1.5L8.5 5M4 16.5l1.5 1.5 3-3M12 7h8M12 17h8"/>'],
    imagen: [LINEA, '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="8.5" cy="10" r="1.4"/><path d="M4 17l5-4 3.5 2.5L16 11.5l4.5 4"/>'],
    lapiz: [LINEA, '<path d="M4 20l1-4.5L16 4.5a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19z"/><path d="M14 6.5l3.5 3.5"/>'],
    atras: [LINEA, '<path d="M9 7L4.5 11.5 9 16"/><path d="M5 11.5h9a5 5 0 0 1 0 10h-2"/>'],
    papelera: [LINEA, '<path d="M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7"/>'],
    agregar: [LINEA, '<path d="M12 5v14M5 12h14"/>'],
    buscar: ['fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"', '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'],
    volver: [LINEA, '<path d="M15 5l-7 7 7 7"/>'],
    abajo: ['fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"', '<path d="M6 9l6 6 6-6"/>'],
    arriba: ['fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"', '<path d="M6 15l6-6 6 6"/>'],
    quitar: [LINEA, '<path d="M5 12h14"/>'],
    derecha: ['fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"', '<path d="M9 6l6 6-6 6"/>'],
    mas: [LLENO, '<circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/>'],
    campana: [LINEA, '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4"/>'],
    // Batería de los dispositivos (screens/inicio/bateria.js)
    bateria: [LINEA, '<rect x="3" y="8" width="16" height="9" rx="2.5"/><path d="M21.5 11v3"/>'],
    rayo: [LINEA, '<path d="M13 3 6 13.5h5L10.5 21 18 10.5h-5.5z" fill="currentColor"/>'],
    buds: [LINEA, '<path d="M9.5 4A4 4 0 1 0 7 11.2V18a1.7 1.7 0 0 0 3.4 0V7.5M14.5 4A4 4 0 1 1 17 11.2V18a1.7 1.7 0 0 1-3.4 0V7.5"/>'],
    joystick: [LINEA, '<path d="M7.5 7h9a5 5 0 0 1 4.9 4.2l.6 3.9a2.6 2.6 0 0 1-4.7 1.9L15.5 15h-7l-1.8 2a2.6 2.6 0 0 1-4.7-1.9l.6-3.9A5 5 0 0 1 7.5 7zM8 9.5v3M6.5 11h3M16 11h.01"/>'],
    termometro: [LINEA, '<path d="M14 14.5V5a2.5 2.5 0 0 0-5 0v9.5a4.5 4.5 0 1 0 5 0zM11.5 9v8M17 6h3M17 10h2"/>'],
    paleta: [LINEA, '<path d="M12 3a9 9 0 0 0 0 18c1.1 0 1.6-.9 1.2-1.8-.5-1-.1-2.2 1.2-2.2H17a4 4 0 0 0 4-4c0-5.5-4-10-9-10z"/><circle cx="7.5" cy="11" r="1.2" fill="currentColor"/><circle cx="10" cy="7" r="1.2" fill="currentColor"/><circle cx="15" cy="7.5" r="1.2" fill="currentColor"/>'],
    spotify: [LINEA, '<circle cx="12" cy="12" r="9"/><path d="M7.5 9.5c3-1 6.5-.7 9 .8M8 12.6c2.5-.7 5.2-.4 7.3.8M8.6 15.5c1.9-.5 3.9-.3 5.6.6"/>']
  };

  // SK.icono('volumen', 22) → '<svg …>'. grosor cambia el trazo (p. ej. la tilde de los chips va en 2,6).
  SK.icono = function (nombre, tam, grosor) {
    var d = I[nombre], at;
    if (!d) return '';
    tam = tam || 24;
    at = d[0];
    if (grosor) at = at.replace(/stroke-width="[^"]*"/, 'stroke-width="' + grosor + '"');
    return '<svg width="' + tam + '" height="' + tam + '" viewBox="0 0 24 24" ' + at + ' aria-hidden="true">' + d[1] + '</svg>';
  };
  SK.iconos = function () { return Object.keys(I); };
})();
