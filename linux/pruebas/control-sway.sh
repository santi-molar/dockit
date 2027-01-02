#!/bin/sh
# control.py dentro de un Sway sin pantalla: control-sway.sh <dockit-ayudante>. Necesita sway.
aca=$(cd "$(dirname "$0")" && pwd); d=$(mktemp -d); export XDG_RUNTIME_DIR="$d" WLR_BACKENDS=headless WLR_LIBINPUT_NO_DEVICES=1 WLR_RENDERER=pixman GSK_RENDERER=cairo; unset DISPLAY WAYLAND_DISPLAY; chmod 700 "$d"
printf 'output HEADLESS-1 resolution 1280x800\nexec sh -c "GDK_BACKEND=wayland XDG_SESSION_TYPE=wayland python3 %s/control.py %s > %s/salida 2>&1; echo \$? > %s/codigo; swaymsg exit"\n' "$aca" "$1" "$d" "$d" > "$d/config"
timeout 50 dbus-run-session -- sway -c "$d/config" > "$d/sway" 2>&1
cat "$d/salida"; exit "$(cat "$d/codigo" 2> /dev/null || echo 1)"
