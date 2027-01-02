// Los textos de /pc que nombran a Windows, como van en Linux. La página se abre siempre en la PC: alcanza con mirar en qué sistema corre.
(function () {
  'use strict';
  if (!/Linux/.test(navigator.userAgent) || /Android/.test(navigator.userAgent)) return;
  window.SK.beta = true;   // «· beta» junto a la versión, en General. Se saca en la 1.0.
  window.SK.enLinux = {
    es: {
      'Windows': 'Sistema',
      'Acción de Windows': 'Acción del sistema',
      'Se aprieta en la ventana que esté al frente en la PC. Si Windows se queda con la combinación (pasa con la tecla Win), apretá solo la tecla y marcá el resto con los botones.': 'Se aprieta en la ventana que esté al frente en la PC. Si el sistema se queda con la combinación (pasa con la tecla Super), apretá solo la tecla y marcá el resto con los botones.',
      'Iniciar con Windows': 'Iniciar con la PC',
      'Automático (Windows)': 'Automático (el de la PC)',
      'Todavía no hay dispositivos vinculados. Si Windows pregunta por el acceso a la red, permitilo.': 'Todavía no hay dispositivos vinculados.',
      'Cuánto se ve de las notificaciones de Windows en los dispositivos. A los celulares, además, hay que darles permiso en Dispositivos.': 'Cuánto se ve de las notificaciones de la PC en los dispositivos. A los celulares, además, hay que darles permiso en Dispositivos.',
      'Spotify, Discord y Windows': 'Spotify, Discord y la PC',
      'Lo que tus dispositivos pueden ver y manejar de Windows.': 'Lo que tus dispositivos pueden ver y manejar de la PC.',
      'Una tecla y al menos dos entre Ctrl, Alt, Shift y Win, para no pisar los atajos de otros programas.': 'Una tecla y al menos dos entre Ctrl, Alt, Shift y Super, para no pisar los atajos de otros programas.',
      'Ningún programa coincide. Con Examinar… podés elegir cualquier .exe.': 'Ningún programa coincide. Con Examinar… podés elegir cualquier otro.'
    },
    en: {
      'Windows': 'System',
      'Acción de Windows': 'System action',
      'Se aprieta en la ventana que esté al frente en la PC. Si Windows se queda con la combinación (pasa con la tecla Win), apretá solo la tecla y marcá el resto con los botones.': 'It’s pressed in whichever window is in front on the PC. If the system takes the combination (it happens with the Super key), press just the key and mark the rest with the buttons.',
      'Iniciar con Windows': 'Start with the PC',
      'Automático (Windows)': 'Automatic (same as the PC)',
      'Todavía no hay dispositivos vinculados. Si Windows pregunta por el acceso a la red, permitilo.': 'No devices paired yet.',
      'Cuánto se ve de las notificaciones de Windows en los dispositivos. A los celulares, además, hay que darles permiso en Dispositivos.': 'How much of each PC notification is shown on the devices. Phones also need permission, in Devices.',
      'Spotify, Discord y Windows': 'Spotify, Discord and the PC',
      'Lo que tus dispositivos pueden ver y manejar de Windows.': 'What your devices can see and control on the PC.',
      'Una tecla y al menos dos entre Ctrl, Alt, Shift y Win, para no pisar los atajos de otros programas.': 'One key plus at least two of Ctrl, Alt, Shift and Super, so it doesn’t override other programs’ shortcuts.',
      'Ningún programa coincide. Con Examinar… podés elegir cualquier .exe.': 'No programs match. Use Browse… to choose any other one.'
    }
  };
})();
