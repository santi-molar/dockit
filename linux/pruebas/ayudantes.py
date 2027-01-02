#!/usr/bin/env python3
# Los ayudantes de música, avisos y mezclador contra D-Bus y PulseAudio de verdad, en una sesión aparte: no toca la del usuario.
#   dbus-run-session -- python3 linux/pruebas/ayudantes.py <programa dockit>
# Necesita python3-dbus, python3-gi, pulseaudio y pulseaudio-utils.
import base64, json, os, subprocess, sys, tempfile, threading, time
import dbus, dbus.service
from dbus.mainloop.glib import DBusGMainLoop
from gi.repository import GLib

EXE = sys.argv[1]
tmp = tempfile.mkdtemp(prefix='dockit-ay-')
ok = mal = 0
def t(n, c, d=''):
    global ok, mal
    if c: ok += 1; print('  OK   ' + n)
    else: mal += 1; print('  FALLA ' + n + ': ' + str(d))

class Ayudante:
    def __init__(self, nombre, env=None):
        self.p = subprocess.Popen([EXE, 'ayudante', nombre], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env={**os.environ, **(env or {})})
        self.n = 0; assert json.loads(self.p.stdout.readline())['ready']
    def pedir(self, op, **a):
        self.n += 1; self.p.stdin.write(json.dumps({'id': self.n, 'op': op, **a}) + '\n'); self.p.stdin.flush()
        r = json.loads(self.p.stdout.readline()); assert r['id'] == self.n; return r
    def fin(self): self.p.stdin.close(); return self.p.wait(5)

DBusGMainLoop(set_as_default=True)
MP = 'org.mpris.MediaPlayer2'; llamadas = []
class Reproductor(dbus.service.Object):
    def __init__(self, nombre, base, pl):
        self.con = dbus.SessionBus(private=True); self.nombre = dbus.service.BusName(MP + '.' + nombre, self.con)
        super().__init__(self.con, '/org/mpris/MediaPlayer2'); self.d = {MP: base, MP + '.Player': pl}; self.n = nombre
    @dbus.service.method('org.freedesktop.DBus.Properties', in_signature='s', out_signature='a{sv}')
    def GetAll(self, i): return self.d[i]
    @dbus.service.method(MP + '.Player')
    def PlayPause(self): llamadas.append((self.n, 'pp'))
    @dbus.service.method(MP + '.Player')
    def Next(self): llamadas.append((self.n, 'sig'))
    @dbus.service.method(MP + '.Player', in_signature='ox')
    def SetPosition(self, o, x): llamadas.append((self.n, 'pos', str(o), int(x)))
    @dbus.service.method(MP + '.Player', in_signature='x')
    def Seek(self, x): llamadas.append((self.n, 'seek', int(x)))
def pl(estado, titulo, **mas):
    m = {'xesam:title': titulo, 'xesam:artist': dbus.Array(['Ana', 'Beto'], 's'), 'mpris:length': dbus.Int64(200000000)}; m.update(mas)
    return {'PlaybackStatus': estado, 'Position': dbus.Int64(61000000), 'CanPlay': True, 'CanPause': True, 'CanGoNext': True, 'CanGoPrevious': False, 'CanSeek': True, 'Metadata': dbus.Dictionary(m, 'sv')}

def musica():
    png = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
    f = os.path.join(tmp, 'tapa ñ.png'); open(f, 'wb').write(png)
    a = Ayudante('medios')
    t('sin nada abierto', a.pedir('estado')['hay'] is False)
    ff = Reproductor('firefox.instance_1_23', {'Identity': 'Mozilla Firefox', 'DesktopEntry': 'firefox'}, pl('Playing', 'Un video', **{'mpris:artUrl': 'file://' + f.replace(' ', '%20').replace('ñ', '%C3%B1'), 'mpris:trackid': dbus.ObjectPath('/x/1')}))
    r = a.pedir('estado')
    t('lo que suena', r['hay'] and r['nombre'] == 'Mozilla Firefox' and r['app'] == 'firefox' and r['titulo'] == 'Un video' and r['artista'] == 'Ana, Beto' and r['pos'] == 61000 and r['dur'] == 200000 and r['sonando'] and r['tapa'], r)
    t('qué controles tiene', r['puede'] == {'pp': True, 'sig': True, 'ant': False, 'pos': True}, r['puede'])
    r = a.pedir('tapa'); t('la tapa de un archivo', r['ok'] and r['tipo'] == 'image/png' and base64.b64decode(r['b64']) == png, r)
    sp = Reproductor('spotify', {'Identity': 'Spotify', 'DesktopEntry': 'spotify'}, pl('Playing', 'Un tema', **{'mpris:artUrl': 'https://open.spotify.com/image/abc', 'mpris:trackid': '/com/spotify/track/9', 'mpris:length': dbus.UInt64(180000000)}))
    r = a.pedir('estado'); t('Spotify sonando manda', r['app'] == 'spotify' and r['dur'] == 180000, r)
    r = a.pedir('tapa'); t('la tapa de Spotify, por su dirección', r.get('url') == 'https://i.scdn.co/image/abc', r)
    a.pedir('accion', a='next'); a.pedir('accion', a='seek', pos=5000); r = a.pedir('accion', a='toggle')
    t('los controles van a esa app', r['hecho'] and llamadas == [('spotify', 'sig'), ('spotify', 'pos', '/com/spotify/track/9', 5000000), ('spotify', 'pp')], llamadas)
    sp.d[MP + '.Player']['PlaybackStatus'] = 'Paused'
    t('Spotify en pausa: lo que suene', a.pedir('estado')['app'] == 'firefox')
    ff.d[MP + '.Player']['PlaybackStatus'] = 'Paused'
    r = a.pedir('estado'); t('todo en pausa: lo último que sonó', r['app'] == 'firefox' and r['sonando'] is False, r)
    del ff.d[MP + '.Player']['Metadata']['mpris:trackid']; llamadas.clear(); a.pedir('accion', a='seek', pos=60000)
    t('sin identificador de pista, se mueve por diferencia', llamadas == [('firefox.instance_1_23', 'seek', -1000000)], llamadas)

    r = a.pedir('notif'); t('avisos: acceso', r['acceso'] == 'Allowed' and r['lista'] == [], r)
    bus = dbus.SessionBus(private=True)
    def avisar(app, tit, txt, pistas):
        m = dbus.lowlevel.MethodCallMessage('org.freedesktop.Notifications', '/org/freedesktop/Notifications', 'org.freedesktop.Notifications', 'Notify')
        m.set_auto_start(False); m.append(app, 0, '', tit, txt, [], pistas, -1, signature='susssasa{sv}i'); bus.send_message(m)
    avisar('Chat', 'Ana', 'Hola <b>vos</b> &amp; todos', dbus.Dictionary({'desktop-entry': 'org.x.Chat'}, 'sv'))
    avisar('Chat', 'Ana', 'Hola <b>vos</b> &amp; todos', dbus.Dictionary({}, 'sv'))
    avisar('gnome-settings', 'Volumen', '', dbus.Dictionary({'x-canonical-private-synchronous': 'v'}, 'sv'))
    g = dbus.lowlevel.MethodCallMessage('org.gtk.Notifications', '/org/gtk/Notifications', 'org.gtk.Notifications', 'AddNotification')
    g.set_auto_start(False); g.append('org.x.Correo', 'n1', dbus.Dictionary({'title': 'Mail nuevo', 'body': 'De Beto'}, 'sv'), signature='ssa{sv}'); bus.send_message(g); bus.flush()
    time.sleep(.5); r = a.pedir('notif')['lista']
    t('avisos: sin repetidos, sin marcas y sin los carteles de volumen', [(x['app'], x['titulo'], x['texto'], x['aumid']) for x in r] == [('Chat', 'Ana', 'Hola vos & todos', 'org.x.Chat'), ('Correo', 'Mail nuevo', 'De Beto', 'org.x.Correo')], r)
    t('al cerrarse la entrada, termina', a.fin() == 0)

def sonido():
    d = os.path.join(tmp, 'pulse'); os.makedirs(d, 0o700); s = 'unix:' + d + '/s'; env = {'PULSE_SERVER': s, 'PULSE_RUNTIME_PATH': d, 'PULSE_COOKIE': d + '/cookie'}
    pa = subprocess.Popen(['pulseaudio', '-n', '--daemonize=no', '--use-pid-file=no', '--exit-idle-time=-1', '--disable-shm', '--log-level=error', '-L', 'module-native-protocol-unix auth-anonymous=1 socket=' + d + '/s',
        '-L', 'module-null-sink sink_name=parlantes sink_properties=device.description=Parlantes', '-L', 'module-null-sink sink_name=auris.usb sink_properties=device.description=Auriculares'], env={**os.environ, 'PULSE_RUNTIME_PATH': d, 'HOME': tmp})
    e2 = {**os.environ, **env}
    def pactl(*a): return subprocess.run(['pactl', *a], env=e2, capture_output=True, text=True).stdout
    for _ in range(40):
        if 'parlantes' in pactl('list', 'short', 'sinks'): break
        time.sleep(.1)
    pactl('set-default-sink', 'parlantes'); cat = []
    for n, k in (('Mi juego', 'juego'), ('Mi juego', 'juego'), ('Mozilla', 'firefox')):
        cat.append(subprocess.Popen(['pacat', '--playback', '--property=application.name=' + n, '--property=application.process.binary=' + k, '/dev/zero'], env=e2, stderr=subprocess.DEVNULL))
    time.sleep(.8)
    try:
        a = Ayudante('audio', env); r = a.pedir('list'); s1 = {x['key']: x for x in r['sessions']}
        t('mezclador: general y apps agrupadas', r['master'] == {'volume': 100, 'muted': False} and set(s1) == {'juego', 'firefox'} and s1['juego']['count'] == 2 and s1['firefox']['name'] == 'Firefox' and s1['juego']['active'], r)
        t('mezclador: cambia el volumen de una app', a.pedir('volume', key='juego', volume=35)['ok'] and [x['volume'] for x in a.pedir('list')['sessions'] if x['key'] == 'juego'] == [35])
        t('mezclador: silencia', a.pedir('mute', key='firefox', mute=True)['ok'] and [x['muted'] for x in a.pedir('list')['sessions'] if x['key'] == 'firefox'] == [True])
        a.pedir('volume', key='master', volume=0); a.pedir('mute', key='master', mute=True); r = a.pedir('list')['master']; a.pedir('volume', key='master', volume=62); a.pedir('mute', key='master', mute=False)
        t('mezclador: el general, también desde cero', r == {'volume': 0, 'muted': True} and a.pedir('list')['master'] == {'volume': 62, 'muted': False} and '62%' in pactl('get-sink-volume', 'parlantes'), r)
        t('mezclador: una app que ya no está', a.pedir('volume', key='nada', volume=5).get('code') == 'not_found')
        r = a.pedir('devices'); t('salidas', r['default'] == 'parlantes' and [(x['name'], x['default']) for x in r['devices']] == [('Parlantes', True), ('Auriculares', False)], r)
        r = a.pedir('setdefault', key='auris.usb'); en = [l.split('\t')[1] for l in pactl('list', 'short', 'sink-inputs').splitlines()]; idx = [l.split('\t')[0] for l in pactl('list', 'short', 'sinks').splitlines() if 'auris' in l]
        t('salidas: cambia, y lo que suena se pasa', r['ok'] and pactl('get-default-sink').strip() == 'auris.usb' and set(en) == set(idx), (r, en, idx))
        t('salidas: una que no está', a.pedir('setdefault', key='otra').get('code') == 'not_found')
        pa.terminate(); pa.wait(5); r = a.pedir('list'); t('sin sonido, contesta el error y sigue', r['ok'] is False and a.pedir('list')['ok'] is False, r)
        a.fin()
    finally:
        for c in cat: c.kill()
        if pa.poll() is None: pa.kill()

lazo = GLib.MainLoop()
def todo():
    global mal
    try: musica(); sonido()
    except Exception as e: mal += 1; import traceback; traceback.print_exc()
    lazo.quit()
threading.Thread(target=todo, daemon=True).start(); GLib.timeout_add_seconds(60, lazo.quit); lazo.run()
print('%d OK, %d fallas' % (ok, mal)); sys.stdout.flush(); os._exit(1 if mal or not ok else 0)
