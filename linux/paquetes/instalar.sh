#!/bin/sh
# Instala Dockit para tu usuario, sin contraseña: ./instalar.sh · Para sacarlo: ~/.local/lib/dockit/instalar.sh --quitar
# Installs Dockit for your user, no password needed: ./instalar.sh · To remove it: ~/.local/lib/dockit/instalar.sh --quitar
set -eu
aca=$(cd "$(dirname "$0")" && pwd); id=app.dockit.Dockit; modo=${1:-}
prog=${HOME:?}/.local/lib/dockit; orden=${HOME:?}/.local/bin/dockit; share=${XDG_DATA_HOME:-$HOME/.local/share}
case "${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}" in es*) es=1;; *) es=;; esac
di() { if [ "$es" ]; then echo "$1"; else echo "$2"; fi; }
menu() { update-desktop-database -q "$share/applications" 2> /dev/null || :; gtk-update-icon-cache -qtf "$share/icons/hicolor" 2> /dev/null || :; }

if [ "$modo" = --quitar ]; then
  if [ -x "$prog/dockit" ]; then "$prog/dockit" --salir 2> /dev/null || :; fi
  if [ "$(readlink "$orden" || :)" = "$prog/dockit" ]; then rm -f "${HOME:?}/.local/bin/dockit"; fi
  rm -f "${share:?}/applications/$id.desktop" "${share:?}/metainfo/$id.metainfo.xml" "${share:?}/icons/hicolor/scalable/apps/$id.svg" "${share:?}/icons/hicolor/symbolic/apps/$id-symbolic.svg"
  rm -f "${XDG_CONFIG_HOME:-${HOME:?}/.config}/autostart/$id.desktop"
  rm -rf "${HOME:?}/.local/lib/dockit"
  menu
  di "Listo. Tus datos siguen en $share/dockit: borrá esa carpeta si no los querés." "Done. Your data is still in $share/dockit: delete that folder if you don’t want it."
  exit 0
fi

[ "$(uname -m)" = x86_64 ] || { di "Dockit necesita una PC de 64 bits (x86-64)." "Dockit needs a 64-bit PC (x86-64)."; exit 1; }
falta=$(ldd "$aca/programa/dockit" "$aca/programa/dockit-ayudante" 2>&1 | sed -n 's/^[[:space:]]*\([^ ]*\) => not found.*/\1/p; s/.*\(GLIBC_[0-9.]*\).*not found.*/\1/p' | sort -u | tr '\n' ' ')
if [ "$falta" ]; then
  di "Faltan bibliotecas del sistema: $falta" "Some system libraries are missing: $falta"
  di "Instalá WebKitGTK 6.0 y GTK 4 con el gestor de paquetes (Debian y Ubuntu: libwebkitgtk-6.0-4; Fedora: webkitgtk6.0; Arch: webkitgtk-6.0) y probá de nuevo." "Install WebKitGTK 6.0 and GTK 4 with your package manager (Debian and Ubuntu: libwebkitgtk-6.0-4; Fedora: webkitgtk6.0; Arch: webkitgtk-6.0) and try again."
  exit 1
fi
mkdir -p "$HOME/.local/lib" "$HOME/.local/bin" "$share"
# Se copia al lado y recién entonces reemplaza: si algo falla, queda el de antes.
rm -rf "${HOME:?}/.local/lib/dockit.nuevo" "${HOME:?}/.local/lib/dockit.viejo"
cp -r "$aca/programa" "$prog.nuevo"
if [ -d "$prog" ]; then mv "$prog" "$prog.viejo"; fi
mv "$prog.nuevo" "$prog"
rm -rf "${HOME:?}/.local/lib/dockit.viejo"
ln -sf "$prog/dockit" "$orden"
cp -r "$aca/share/." "$share/"
# Con la ruta entera: ~/.local/bin no siempre está en el PATH del escritorio.
sed -i "s#^Exec=dockit#Exec=\"$prog/dockit\"#" "$share/applications/$id.desktop"
menu
if [ "$modo" = --actualizar ]; then exit 0; fi
di "Listo. Abrí Dockit desde tus aplicaciones, o con: $prog/dockit" "Done. Open Dockit from your apps, or with: $prog/dockit"
command -v adb > /dev/null || di "Para conectar por cable USB hace falta adb (paquete adb o android-tools)." "To connect over USB you need adb (package adb or android-tools)."
di "Para ver la batería de auriculares y mouse con receptor USB:" "To see the battery of headsets and mice with a USB receiver:"
echo "  sudo cp $prog/70-dockit.rules /etc/udev/rules.d/ && sudo udevadm control --reload && sudo udevadm trigger"
