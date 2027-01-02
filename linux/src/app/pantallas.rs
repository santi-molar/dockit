// Las pantallas de los dispositivos se apagan cuando la PC se bloquea, se suspende o se apaga, y se prenden al volver. Lo hace el servidor
// (modules/sistema/adb.js); si está en /pc que no, no hace nada. Acá se escucha a logind, que espera a que se conteste antes de suspender.
use crate::casa::app;
use gtk::prelude::*;
use gtk::{gio, glib};
use serde_json::json;
use std::cell::{Cell, RefCell};
use std::os::fd::OwnedFd;
use std::rc::Rc;
use std::time::Duration;

const L1: &str = "org.freedesktop.login1";
const RUTA: &str = "/org/freedesktop/login1";
const GESTOR: &str = "org.freedesktop.login1.Manager";

pub struct Pantallas {
    sistema: gio::DBusConnection,
    sesion: Option<gio::DBusConnection>,
    freno: RefCell<Option<OwnedFd>>, // mientras no se suelta, la PC espera (hasta 5 s) para suspenderse o apagarse
    bloqueada: Cell<bool>,
    dormida: Cell<bool>,
    turno: Cell<u32>, // cuántas veces se fue o volvió
    oyentes: RefCell<Vec<gio::SignalSubscription>>,
}

impl Pantallas {
    pub fn vigilar() -> Option<Rc<Pantallas>> {
        let sistema = gio::bus_get_sync(gio::BusType::System, gio::Cancellable::NONE).ok()?;
        let p = Rc::new(Pantallas { sistema, sesion: gio::bus_get_sync(gio::BusType::Session, gio::Cancellable::NONE).ok(), freno: Default::default(), bloqueada: Cell::new(false), dormida: Cell::new(false), turno: Cell::new(0), oyentes: Default::default() });
        p.frenar();
        let mut l = Vec::new();
        for s in ["PrepareForSleep", "PrepareForShutdown"] {
            let q = Rc::downgrade(&p);
            l.push(p.sistema.subscribe_to_signal(Some(L1), Some(GESTOR), Some(s), Some(RUTA), None, gio::DBusSignalFlags::NONE, move |m| {
                if let (Some(p), Some(va)) = (q.upgrade(), m.parameters.child_value(0).get::<bool>()) { p.energia(va); }
            }));
        }
        // El bloqueo, por lo que el escritorio le cuenta a logind; los que no lo hacen, por su protector de pantalla.
        if let Some(ruta) = p.grafica() {
            let q = Rc::downgrade(&p);
            l.push(p.sistema.subscribe_to_signal(Some(L1), Some("org.freedesktop.DBus.Properties"), Some("PropertiesChanged"), Some(&ruta), None, gio::DBusSignalFlags::NONE, move |m| {
                let d = glib::VariantDict::new(Some(&m.parameters.child_value(1)));
                if let (Some(p), Ok(Some(si))) = (q.upgrade(), d.lookup::<bool>("LockedHint")) { p.bloqueo(si); }
            }));
        }
        if let Some(s) = &p.sesion {
            for n in ["org.xfce.ScreenSaver", "org.cinnamon.ScreenSaver", "org.mate.ScreenSaver"] {
                let q = Rc::downgrade(&p);
                l.push(s.subscribe_to_signal(Some(n), Some(n), Some("ActiveChanged"), None, None, gio::DBusSignalFlags::NONE, move |m| {
                    if let (Some(p), Some(si)) = (q.upgrade(), m.parameters.child_value(0).get::<bool>()) { p.bloqueo(si); }
                }));
            }
        }
        *p.oyentes.borrow_mut() = l;
        Some(p)
    }
    // La sesión de la pantalla del usuario, aunque Dockit se haya abierto desde otra (un servicio, ssh).
    fn grafica(&self) -> Option<String> {
        let ruta = |v: glib::Variant| v.child_value(0).str().filter(|r| r.starts_with('/')).map(str::to_string);
        self.pedir("GetUser", &(unsafe { libc::getuid() },).to_variant()).and_then(ruta).and_then(|u| {
            let v = self.sistema.call_sync(Some(L1), &u, "org.freedesktop.DBus.Properties", "Get", Some(&("org.freedesktop.login1.User", "Display").to_variant()), None, gio::DBusCallFlags::NONE, 2000, gio::Cancellable::NONE).ok()?;
            v.child_value(0).as_variant()?.child_value(1).str().filter(|r| r.len() > 1).map(str::to_string)
        }).or_else(|| self.pedir("GetSession", &("auto",).to_variant()).and_then(ruta))
    }
    fn pedir(&self, metodo: &str, args: &glib::Variant) -> Option<glib::Variant> {
        self.sistema.call_sync(Some(L1), RUTA, GESTOR, metodo, Some(args), None, gio::DBusCallFlags::NONE, 2000, gio::Cancellable::NONE).ok()
    }
    fn frenar(&self) {
        let args = ("sleep:shutdown", "Dockit", crate::casa::t("Apagar las pantallas de tus dispositivos", "Turn off your devices’ screens"), "delay").to_variant();
        let r = self.sistema.call_with_unix_fd_list_sync(Some(L1), RUTA, GESTOR, "Inhibit", Some(&args), None, gio::DBusCallFlags::NONE, 2000, gio::UnixFDList::NONE, gio::Cancellable::NONE);
        *self.freno.borrow_mut() = r.ok().and_then(|(_, l)| l).and_then(|l| l.get(0).ok());
    }
    fn mandar(&self, prender: bool) { if let Some(a) = app() { a.decir(json!({ "pantalla": if prender { "despertar" } else { "dormir" } })); } }
    fn bloqueo(&self, si: bool) {
        if self.bloqueada.replace(si) == si || self.dormida.get() { return; }
        self.mandar(!si);
    }
    // Si al volver pide la contraseña, se prenden recién al desbloquear.
    fn energia(self: &Rc<Self>, se_va: bool) {
        self.dormida.set(se_va);
        // Cada suspensión con su plazo: el de una anterior, si la PC volvió y se va de nuevo enseguida, no puede soltar esta.
        let turno = self.turno.get().wrapping_add(1);
        self.turno.set(turno);
        if se_va {
            self.mandar(false);
            let p = Rc::downgrade(self);
            glib::timeout_add_local_once(Duration::from_millis(1800), move || if let Some(p) = p.upgrade().filter(|p| p.turno.get() == turno) { p.lista(); });
        } else {
            self.frenar();
            if !self.bloqueada.get() { self.mandar(true); }
        }
    }
    /// El servidor terminó de apagarlas (o pasó el tiempo): la PC puede seguir.
    pub fn lista(&self) { if self.dormida.get() { *self.freno.borrow_mut() = None; } }
    /// El servidor recién arrancó.
    pub fn volvio(&self) { if !self.bloqueada.get() && !self.dormida.get() { self.mandar(true); } }
}
