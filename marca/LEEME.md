# Marca de Dockit

Logo «Encastre». Lo arma `node scripts/marca.js`, que deja los SVG de esta carpeta y todos los íconos.

- **Nombre:** «Dockit» en los textos; «dockit», en minúsculas, solo en el logo.
- **Símbolo:** pieza grande `#34D399`, pieza chica `#A9F2D3` (`simbolo.svg`).
- **Ícono:** el símbolo sobre `#181818`, con esquinas de 120 cada 512 (`icono.svg`). Hasta 32 px, con menos margen (`icono-chico.svg`).
- **Bandeja de Windows:** solo el símbolo, sin fondo: pieza grande `#FFFFFF`, pieza chica `#A3A3A3` (`bandeja.svg`). Con la barra de tareas clara, donde el blanco no se ve, va el ícono chico con su fondo. En los dos queda un margen de cada lado, en píxeles enteros: 1 en 16 y 20 px; 2 en 24, 28 y 32; 3 en 40 y 48; 4 en 64. Lo pone `app/compilar.ps1`, no el SVG.
- **Logo con el nombre:** Outfit 600, espaciado de -2 px cada 84. Símbolo de 76 y separación de 20 para una letra de 84 (`logo.png`).
- Se usa la versión de un color. La del degradé mínimo (`#4FE3B0` a `#1FBF87`) queda afuera: la interfaz no lleva degradados.
- La interfaz usa estos verdes como acento: `#34D399` con `#06281C` encima, y `#A9F2D3` sobre `#0F4A37` (`web/styles/tokens.css`).
