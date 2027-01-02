#!/usr/bin/env python3
# logind de mentira, en su propio bus: imprime la dirección y obedece una orden por línea (dormir, despertar, apagar, bloquear, desbloquear).
# «libre»: el que frenaba la suspensión ya soltó. Lo usa test-app-linux.js.
import os, sys, gi
from gi.repository import Gio, GLib
L1 = 'org.freedesktop.login1'; RUTA = '/org/freedesktop/login1'; SESION = RUTA + '/session/_31'; USUARIO = RUTA + '/user/_1000'
XML = '<node><interface name="org.freedesktop.login1.Manager"><method name="Inhibit"><arg type="s" direction="in"/><arg type="s" direction="in"/><arg type="s" direction="in"/><arg type="s" direction="in"/><arg type="h" direction="out"/></method><method name="GetUser"><arg type="u" direction="in"/><arg type="o" direction="out"/></method></interface></node>'
USU = '<node><interface name="org.freedesktop.login1.User"><property name="Display" type="(so)" access="read"/></interface></node>'
b = Gio.bus_get_sync(Gio.BusType.SESSION)
def decir(s): print(s, flush=True)
def metodo(c, quien, ruta, i, m, args, inv):
    if m == 'GetUser': return inv.return_value(GLib.Variant('(o)', (USUARIO,)))
    r, w = os.pipe(); l = Gio.UnixFDList.new(); l.append(w); os.close(w)
    GLib.io_add_watch(r, GLib.PRIORITY_DEFAULT, GLib.IO_HUP, lambda *a: decir('libre') and False)
    decir('freno ' + args.unpack()[0] + ' ' + args.unpack()[3]); inv.return_value_with_unix_fd_list(GLib.Variant('(h)', (0,)), l)
b.register_object(RUTA, Gio.DBusNodeInfo.new_for_xml(XML).interfaces[0], metodo, None, None)
b.register_object(USUARIO, Gio.DBusNodeInfo.new_for_xml(USU).interfaces[0], None, lambda *a: GLib.Variant('(so)', ('1', SESION)), None)
def emitir(n, v): b.emit_signal(None, RUTA, L1 + '.Manager', n, GLib.Variant('(b)', (v,)))
def traba(v): b.emit_signal(None, SESION, 'org.freedesktop.DBus.Properties', 'PropertiesChanged', GLib.Variant('(sa{sv}as)', (L1 + '.Session', {'LockedHint': GLib.Variant('b', v)}, [])))
QUE = {'dormir': lambda: emitir('PrepareForSleep', True), 'despertar': lambda: emitir('PrepareForSleep', False), 'apagar': lambda: emitir('PrepareForShutdown', True), 'bloquear': lambda: traba(True), 'desbloquear': lambda: traba(False)}
lazo = GLib.MainLoop()
def orden(*a):
    l = sys.stdin.readline()
    if not l: lazo.quit(); return False
    QUE.get(l.strip(), lambda: None)(); return True
GLib.io_add_watch(0, GLib.PRIORITY_DEFAULT, GLib.IO_IN | GLib.IO_HUP, orden)
Gio.bus_own_name_on_connection(b, L1, 0, lambda *a: decir('listo ' + os.environ['DBUS_SESSION_BUS_ADDRESS']), None)
lazo.run()
