#!/bin/sh
# Instala la versión que ya bajó y comprobó el servidor (server/modules/instalacion), y vuelve a abrir Dockit. Lo llama la app.
# Uso: actualizar.sh <carpeta> <versión> <1: con la ventana abierta>. Termina con 2 si la persona canceló el pedido de contraseña, y con 3 si no hubo cómo pedirla.
aca=$(dirname "$(readlink -f "$0")"); dir=$1; v=$2; ventana=$3
registro=$(dirname "$dir")/actualizacion.log
hay() { command -v "$1" > /dev/null; }
pedir() { # la contraseña la pide el sistema
  hay pkexec || exit 3
  pkexec "$@" > "$registro" 2>&1; r=$?
  [ $r = 126 ] && exit 2
  [ $r = 127 ] && exit 3
  return $r
}
case "$(cat "$aca/paquete")" in
  deb) pedir apt-get install -y "$dir/dockit_${v}_amd64.deb" || exit 1;;
  rpm) f=$dir/dockit-$v-1.x86_64.rpm
    if hay dnf; then pedir dnf install -y "$f"; elif hay zypper; then pedir zypper --non-interactive install --allow-unsigned-rpm "$f"; else pedir rpm -U "$f"; fi || exit 1;;
  tar) mkdir -p "$dir/abierto" && tar xJf "$dir/dockit-$v-linux-x86_64.tar.xz" -C "$dir/abierto" && sh "$dir/abierto/dockit/instalar.sh" --actualizar > "$registro" 2>&1 || exit 1;; # la carpeta la limpia el servidor
  *) exit 1;;
esac
"$aca/dockit" --salir; sleep 1
if [ "$ventana" = 1 ]; then set -- --general; else set -- --bandeja; fi
setsid "$aca/dockit" "$@" > /dev/null 2>&1 < /dev/null &
exit 0
