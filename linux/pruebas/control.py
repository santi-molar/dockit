#!/usr/bin/env python3
# Prueba el control remoto de verdad, en una pantalla aparte: nunca en la de quien la corre.
#   xvfb-run -a dbus-run-session python3 control.py <dockit-ayudante>                      por X11
#   con WLR_BACKENDS=headless, dentro de sway (ver pruebas/control-sway.sh)                por los protocolos de wlroots
# Con DOCKIT_CONTROL_AQUI=1 usa la sesión en la que está (GNOME o KDE, por el portal): mueve el mouse y escribe en su propia ventana.
import os, subprocess, sys, threading, gi
gi.require_version('Gtk', '4.0')
from gi.repository import Gtk, Gdk, GLib
if not Gtk.init_check(): sys.exit('sin pantalla')
P = sys.argv[1]; DATOS = sys.argv[2] if len(sys.argv) > 2 else '/tmp'
mal = 0; visto = dict(mov=0, izq=0, der=0, rueda=0.0, teclas=[]); lazo = GLib.MainLoop()
def t(n, c, d=''):
    global mal; mal += not c; print(('  OK    ' if c else '  FALLA ') + n + ('' if c else ': ' + str(d)), flush=True)
v = Gtk.Window(title='Prueba de control', default_width=900, default_height=600); campo = Gtk.TextView(); v.set_child(campo); buf = campo.get_buffer()
m = Gtk.EventControllerMotion(); m.connect('motion', lambda *a: visto.__setitem__('mov', visto['mov'] + 1)); v.add_controller(m)
g = Gtk.GestureClick(button=0); g.set_propagation_phase(Gtk.PropagationPhase.CAPTURE); g.connect('pressed', lambda g, *a: visto.__setitem__('izq' if g.get_current_button() == 1 else 'der', 1)); v.add_controller(g)
s = Gtk.EventControllerScroll(flags=Gtk.EventControllerScrollFlags.VERTICAL); s.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
s.connect('scroll', lambda c, x, y: visto.__setitem__('rueda', visto['rueda'] + y) or True); v.add_controller(s)
k = Gtk.EventControllerKey(); k.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
k.connect('key-pressed', lambda c, tecla, cod, mods: visto['teclas'].append((Gdk.keyval_name(tecla), int(mods & (Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.ALT_MASK | Gdk.ModifierType.SHIFT_MASK)))) or False); v.add_controller(k)
def espera(ms): GLib.timeout_add(ms, lambda: paso.quit()); paso = GLib.MainLoop(); paso.run()
def escrito(): return buf.get_text(buf.get_start_iter(), buf.get_end_iter(), True)
def hasta(f, ms=2500):
    for _ in range(ms // 50):
        if f(): return True
        espera(50)
    return f()
v.maximize(); v.present(); campo.grab_focus(); espera(1500)
h = subprocess.Popen([P, 'ayudante', 'control', DATOS], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1); dicho = []
threading.Thread(target=lambda: [dicho.append(l.strip()) for l in h.stdout], daemon=True).start()
t('listo', hasta(lambda: 'listo' in dicho, 60000 if os.environ.get('DOCKIT_CONTROL_AQUI') else 5000), dicho); espera(300)
def di(l): h.stdin.write(l + '\n')
def u(s): di('u ' + s.encode('utf-16-be').hex())
di('m 9000 -9000'); di('m -600 200')   # no por la izquierda: esa esquina abre la vista general de GNOME
for i in range(12): di('m 10 8'); espera(15)
t('mueve', hasta(lambda: visto['mov'] >= 3), visto)
di('b i 1'); di('b i 0'); t('clic izquierdo', hasta(lambda: visto['izq'])); espera(200)
di('r -120'); espera(200); visto['rueda'] = 0   # GTK en X11 se come a veces el primer paso al entrar en la ventana
for x in (-120, -60, -60): di('r %d' % x)
t('rueda, hacia abajo', hasta(lambda: visto['rueda'] >= 1.5), visto)
v.present(); campo.grab_focus()
u('Hola, Ñandú 3 @#%'); t('escribe', hasta(lambda: escrito() == 'Hola, Ñandú 3 @#%'), repr(escrito())); buf.set_text('')
clip = v.get_display().get_clipboard(); clip.set('lo de antes'); espera(300)
u('a¿€日😀z'); t('y lo que el teclado no tiene', hasta(lambda: escrito() == 'a¿€日😀z', 4000), repr(escrito())); buf.set_text('')
r = []; clip.read_text_async(None, lambda c, x: r.append(c.read_text_finish(x))); hasta(lambda: r); t('sin perder lo que había en el portapapeles', r == ['lo de antes'], r)
visto['teclas'].clear(); di('t 17 16 75'); t('teclas juntas: Ctrl + Shift + K', hasta(lambda: any(a.lower() == 'k' and b == 5 for a, b in visto['teclas'])), visto['teclas'])
di('t 120'); t('una tecla sola: F9', hasta(lambda: ('F9', 0) in visto['teclas']), visto['teclas'])
di('u 0061'); t('no quedó ningún modificador apretado', hasta(lambda: escrito() == 'a'), repr(escrito()))
di('b d 1'); di('b d 0'); t('clic derecho', hasta(lambda: visto['der']))
di('disparate'); di('t 999'); di('m a b'); di('u zz')
h.stdin.close(); t('al cerrarle la entrada termina', hasta(lambda: h.poll() == 0, 3000), h.poll())
print('%d fallas' % mal); os._exit(1 if mal else 0)
