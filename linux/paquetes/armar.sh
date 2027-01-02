#!/bin/bash
# Dockit para Linux: compila y arma los paquetes en linux/paquetes/build, cada uno con su SHA-256:
#   dockit_<v>_amd64.deb · dockit-<v>-1.x86_64.rpm · dockit-<v>-linux-x86_64.tar.xz (en la carpeta del usuario, sin contraseña)
# Uso: armar.sh [deb] [rpm] [tar] (sin nada, los tres). Se corre en Ubuntu 24.04: lo compilado ahí anda en las más nuevas.
# Node y HeadsetControl se bajan una vez a linux/paquetes/bajados, de sus sitios oficiales, con SHA-256 fijo.
# Para las pruebas: DOCKIT_VERSION=x.y.z cambia el número, DOCKIT_SIN_COMPILAR=1 usa lo ya compilado y DOCKIT_SALIDA, la carpeta.
set -euo pipefail
aca=$(cd "$(dirname "$0")" && pwd); raiz=$(cd "$aca/../.." && pwd); cd "$raiz"
dato() { sed -n "s/.*\"$2\": *\"\([^\"]*\)\".*/\1/p" "$1" | head -1; }
nombre=$(dato producto.json nombre); n=${nombre,,}; repo=$(dato producto.json repositorio); v=${DOCKIT_VERSION:-$(dato package.json version)}
[[ $v =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "La versión tiene que ser x.y.z: $v"; exit 1; }
ID=app.dockit.Dockit; bajados=$aca/bajados; salida=${DOCKIT_SALIDA:-$aca/build}; mkdir -p "$bajados" "$salida"
que=("$@"); [ $# -gt 0 ] || que=(deb rpm tar)

# ---------- Lo de terceros ----------
NODE=24.22.1; HC=4.4.0
bajar() { # archivo dirección sha256
  [ -f "$bajados/$1" ] || { echo "- bajando $1"; curl -fsSL --retry 3 -o "$bajados/$1.parte" "$2"; mv "$bajados/$1.parte" "$bajados/$1"; }
  echo "$3  $bajados/$1" | sha256sum -c --quiet || { echo "$1 no es el esperado. Borralo de linux/paquetes/bajados y probá de nuevo."; exit 1; }
}
bajar node-v$NODE-linux-x64.tar.xz https://nodejs.org/dist/v$NODE/node-v$NODE-linux-x64.tar.xz 6c172a9ab6718f7b801fb5a7bd486af2ee5e32758086a04b84fcce2aa77095e6
bajar headsetcontrol-$HC.zip https://github.com/Sapd/HeadsetControl/releases/download/$HC/headsetcontrol-linux-x86_64.zip efce142e4bc88359018f12a0f7cfabc1f2af462483696c06e6bf861a09f43b7a

# ---------- La carpeta del programa ----------
# Sin las rutas de quien compila: si no, el programa lleva adentro el nombre de su carpeta.
export RUSTFLAGS="--remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo --remap-path-prefix=$raiz=/dockit --remap-path-prefix=$HOME=/casa"
[ -n "${DOCKIT_SIN_COMPILAR:-}" ] || (cd linux && cargo build --release --locked)
bin=${CARGO_TARGET_DIR:-$raiz/linux/target}/release
obra=$(mktemp -d); trap 'rm -rf "$obra"' EXIT
app=$obra/app; mkdir -p "$app/auriculares"
# Solo lo versionado, si hay git (en las pruebas se arma desde una copia). Lo que solo usa Windows queda afuera.
partes=(server web producto.json package.json LICENSE TERCEROS.md licencias)
if git rev-parse --git-dir > /dev/null 2>&1; then
  git -c core.quotepath=off ls-files -z "${partes[@]}" | tar c --null -T - | tar x -C "$app"
  [ -z "$(git status --porcelain "${partes[@]}" linux launcher)" ] || echo "ATENCIÓN: hay cambios sin commitear; esto no es para publicar."
else cp -r "${partes[@]}" "$app"; fi
find "$app/server" \( -name '*.cs' -o -name '*.ps1' \) -delete
(cd "$app/licencias" && rm -f HidSharp.txt LibreHardwareMonitor-terceros.txt MPL-2.0.txt PawnIO.txt dotnet.txt dotnet-terceros.txt)
sed -i "s/\"version\": \"[^\"]*\"/\"version\": \"$v\"/" "$app/package.json"
install -m755 -s "$bin/dockit" "$bin/dockit-ayudante" "$app/"
if grep -qF "$HOME/" "$app/dockit" "$app/dockit-ayudante"; then echo "Los programas llevan adentro rutas de $HOME: no es para publicar."; exit 1; fi
tar xJf "$bajados/node-v$NODE-linux-x64.tar.xz" -C "$obra" "node-v$NODE-linux-x64/bin/node"; install -m755 -s "$obra/node-v$NODE-linux-x64/bin/node" "$app/node"
unzip -qo "$bajados/headsetcontrol-$HC.zip" -d "$obra/hc"; install -m755 -s "$(find "$obra/hc" -type f -name headsetcontrol)" "$app/auriculares/headsetcontrol"
"$app/node" "$aca/licencias.js" > "$app/licencias/Rust.txt"
if [ -f launcher/build/dockit-launcher.apk ]; then
  if grep -q '"depurar": *true' launcher/build/dockit-launcher.json; then echo "ATENCIÓN: la APK está compilada con -Depurar; no es para publicar."; fi
  mkdir "$app/apk"; cp launcher/build/dockit-launcher.apk launcher/build/dockit-launcher.json "$app/apk/"
else echo "ATENCIÓN: falta la APK (launcher/compilar.ps1): este paquete no puede instalarla en los dispositivos."; fi
cp "$aca/actualizar.sh" "$app/"
# Los permisos: los nuestros y los que pide HeadsetControl (su lista, con la opción -u).
reglas=$obra/70-dockit.rules; { cat "$aca/70-dockit.rules"; echo "# HeadsetControl"; "$app/auriculares/headsetcontrol" -u | grep -v "^#"; } > "$reglas"
find "$app" -type d -exec chmod 755 {} +; find "$app" -type f -exec chmod 644 {} +
chmod 755 "$app"/{dockit,dockit-ayudante,node,actualizar.sh,auriculares/headsetcontrol}

# ---------- Lo que ve el escritorio ----------
ver=$obra/share; mkdir -p "$ver/applications" "$ver/metainfo" "$ver/icons/hicolor/scalable/apps" "$ver/icons/hicolor/symbolic/apps"
sed "s/@NOMBRE@/$nombre/g; s/@N@/$n/g; s/@ID@/$ID/g" "$aca/dockit.desktop" > "$ver/applications/$ID.desktop"
sed "s/@NOMBRE@/$nombre/g; s/@ID@/$ID/g; s/@V@/$v/g; s#@REPO@#$repo#g; s/@FECHA@/$(date -u +%F)/g" "$aca/metainfo.xml" > "$ver/metainfo/$ID.metainfo.xml"
cp marca/icono.svg "$ver/icons/hicolor/scalable/apps/$ID.svg"; cp marca/bandeja-linux.svg "$ver/icons/hicolor/symbolic/apps/$ID-symbolic.svg"
find "$ver" -type f -exec chmod 644 {} +

# En la PC: el programa en /usr/lib/dockit, la orden «dockit» y los permisos de los receptores USB.
raices() { # carpeta tipo
  mkdir -p "$1/usr/lib/udev/rules.d" "$1/usr/bin" "$1/usr/share"; cp -r "$app" "$1/usr/lib/$n"; cp -r "$ver/." "$1/usr/share/"
  cp "$reglas" "$1/usr/lib/udev/rules.d/"; ln -s "../lib/$n/dockit" "$1/usr/bin/$n"; echo "$2" > "$1/usr/lib/$n/paquete"
  find "$1" -type d -exec chmod 755 {} +
}
listo() { (cd "$salida" && sha256sum "$1" > "$1.sha256"); echo "Listo: $salida/$1 ($(( $(stat -c%s "$salida/$1") / 1048576 )) MB)"; }
RESUMEN="Convierte una tablet o un celular viejo en un tablero de tu PC"
RECARGAR='if [ -d /run/udev ]; then udevadm control --reload || :; udevadm trigger --subsystem-match=hidraw || :; fi'

deb() {
  local d=$obra/deb a=${n}_${v}_amd64.deb; raices "$d" deb; mkdir "$d/DEBIAN"
  cat > "$d/DEBIAN/control" <<F
Package: $n
Version: $v
Architecture: amd64
Maintainer: $nombre <https://github.com/$repo>
Installed-Size: $(du -sk "$d/usr" | cut -f1)
Depends: libc6 (>= 2.39), libgtk-4-1 (>= 4.14), libwebkitgtk-6.0-4, libpulse0, libhidapi-hidraw0, xdg-utils
Recommends: adb, pkexec, xdg-desktop-portal
Section: utils
Priority: optional
Homepage: https://github.com/$repo
Description: $RESUMEN
 Música, mezclador, avisos, estado de la PC, accesos y control remoto, por
 cable USB o por WiFi.
F
  printf '#!/bin/sh\nset -e\nif [ "$1" = configure ]; then %s; fi\n' "$RECARGAR" > "$d/DEBIAN/postinst"; chmod 755 "$d/DEBIAN/postinst"
  dpkg-deb --root-owner-group -Zxz --build "$d" "$salida/$a" > /dev/null; listo "$a"
}
rpm() {
  local d=$obra/rpmraiz a=$n-$v-1.x86_64.rpm; raices "$d" rpm
  cat > "$obra/$n.spec" <<F
Name: $n
Version: $v
Release: 1
Summary: $RESUMEN
License: GPL-3.0-only
URL: https://github.com/$repo
AutoReqProv: no
Requires: libgtk-4.so.1()(64bit), libwebkitgtk-6.0.so.4()(64bit), libpulse.so.0()(64bit), libhidapi-hidraw.so.0()(64bit), xdg-utils
Recommends: android-tools, polkit, xdg-desktop-portal
%global __os_install_post %{nil}
%global _build_id_links none
%description
Música, mezclador, avisos, estado de la PC, accesos y control remoto, por cable USB o por WiFi.
%install
cp -a "$d/." "%{buildroot}/"
%post
$RECARGAR
%files
%defattr(-,root,root,-)
/usr/lib/$n
/usr/bin/$n
/usr/lib/udev/rules.d/70-dockit.rules
/usr/share/applications/$ID.desktop
/usr/share/metainfo/$ID.metainfo.xml
/usr/share/icons/hicolor/scalable/apps/$ID.svg
/usr/share/icons/hicolor/symbolic/apps/$ID-symbolic.svg
F
  rpmbuild -bb --quiet --target x86_64 --define "_topdir $obra/rpmbuild" --define "_binary_payload w19T0.zstdio" "$obra/$n.spec"
  cp "$obra/rpmbuild/RPMS/x86_64/$a" "$salida/"; listo "$a"
}
tar_() {
  local d=$obra/tar/$n a=$n-$v-linux-x86_64.tar.xz; mkdir -p "$d"; cp -r "$app" "$d/programa"; echo tar > "$d/programa/paquete"; cp -r "$ver" "$d/share"
  cp "$reglas" "$d/programa/"; cp "$aca/instalar.sh" "$d/"; cp "$aca/instalar.sh" "$d/programa/"; chmod 755 "$d/instalar.sh" "$d/programa/instalar.sh"
  tar c --owner=0 --group=0 --sort=name -C "$obra/tar" "$n" | xz -9 -T0 > "$salida/$a"; listo "$a"
}
for x in "${que[@]}"; do case $x in deb) deb;; rpm) rpm;; tar) tar_;; *) echo "No existe: $x"; exit 1;; esac; done
