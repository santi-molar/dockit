// Escribir pegando, para lo que el teclado no tiene: se pone el texto en el portapapeles, se aprieta Ctrl + V y se vuelve a dejar lo que había.
// GNOME lo da por su portal; KDE, con el protocolo data-control de Wayland.
use super::R;
use crate::portal::{Opciones, Portal};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::os::fd::{AsFd, AsRawFd, FromRawFd, OwnedFd};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use wayland_client::{globals::{registry_queue_init, GlobalListContents}, protocol::{wl_registry, wl_seat}, Connection, Dispatch, EventQueue, QueueHandle};
use wayland_protocols_wlr::data_control::v1::client::{zwlr_data_control_device_v1 as dev, zwlr_data_control_manager_v1 as man, zwlr_data_control_offer_v1 as of, zwlr_data_control_source_v1 as fue};
use zbus::zvariant::{OwnedObjectPath, Value};

type Cosas = Vec<(String, Vec<u8>)>;
pub trait Portapapeles {
    fn leer(&mut self) -> Cosas;
    fn poner(&mut self, l: Cosas) -> R;
    /// Cuántas veces lo leyeron desde el último poner.
    fn leidas(&self) -> u32;
}
// De lo que hay, lo que se guarda para volver a dejarlo.
fn guardable(m: &str) -> bool { matches!(m, "text/plain;charset=utf-8" | "UTF8_STRING" | "text/plain" | "text/html" | "text/uri-list" | "image/png" | "x-special/gnome-copied-files" | "application/x-kde-cutselection") }
const TOPE: usize = 32 << 20;

pub fn pegar(p: &mut dyn Portapapeles, s: &str, apretar: impl FnOnce() -> R) -> R {
    let antes = p.leer();
    p.poner(["text/plain;charset=utf-8", "UTF8_STRING", "text/plain", "STRING", "TEXT"].iter().map(|m| (m.to_string(), s.as_bytes().to_vec())).collect())?;
    std::thread::sleep(Duration::from_millis(60));
    apretar()?;
    // Hasta que lo lean, y un poco más: algunos programas preguntan dos veces.
    let t = Instant::now();
    while p.leidas() == 0 && t.elapsed() < Duration::from_millis(700) { std::thread::sleep(Duration::from_millis(10)); }
    std::thread::sleep(Duration::from_millis(150));
    if antes.is_empty() { Ok(()) } else { p.poner(antes) }
}
// Hasta el final, sin quedar esperando a quien no contesta.
fn vaciar(fd: OwnedFd) -> Option<Vec<u8>> {
    let mut f = std::fs::File::from(fd);
    let (mut l, mut b, fin) = (Vec::new(), [0u8; 65536], Instant::now() + Duration::from_millis(800));
    loop {
        let mut p = libc::pollfd { fd: f.as_raw_fd(), events: libc::POLLIN, revents: 0 };
        let falta = fin.saturating_duration_since(Instant::now()).as_millis() as i32;
        if falta == 0 || unsafe { libc::poll(&mut p, 1, falta) } <= 0 { return None; }
        match f.read(&mut b) { Ok(0) => return Some(l), Ok(n) => l.extend_from_slice(&b[..n]), Err(_) => return None }
        if l.len() > TOPE { return None; }
    }
}
fn tubo() -> Option<(OwnedFd, OwnedFd)> {
    let mut p = [0; 2];
    (unsafe { libc::pipe2(p.as_mut_ptr(), libc::O_CLOEXEC) } == 0).then(|| unsafe { (OwnedFd::from_raw_fd(p[0]), OwnedFd::from_raw_fd(p[1])) })
}

// ---------- Por el portal ----------
pub struct DelPortal { p: zbus::blocking::Proxy<'static>, sesion: OwnedObjectPath, puesto: Arc<Mutex<HashMap<String, Vec<u8>>>>, hay: Arc<Mutex<Vec<String>>>, n: Arc<AtomicU32> }
impl DelPortal {
    pub fn abrir(portal: &Portal, sesion: &OwnedObjectPath) -> Option<DelPortal> {
        let p = portal.de("org.freedesktop.portal.Clipboard").ok()?;
        let yo = DelPortal { p: p.clone(), sesion: sesion.clone(), puesto: Default::default(), hay: Default::default(), n: Default::default() };
        let (pide, cambia) = (p.receive_signal("SelectionTransfer").ok()?, p.receive_signal("SelectionOwnerChanged").ok()?);
        let (puesto, n) = (yo.puesto.clone(), yo.n.clone());
        std::thread::spawn(move || for m in pide {
            let Ok((s, mime, serie)) = m.body().deserialize::<(OwnedObjectPath, String, u32)>() else { continue };
            let d = puesto.lock().unwrap().get(&mime).cloned();
            let bien = d.is_some_and(|d| p.call_method("SelectionWrite", &(&s, serie)).ok().and_then(|r| r.body().deserialize::<zbus::zvariant::OwnedFd>().ok()).is_some_and(|f| std::fs::File::from(OwnedFd::from(f)).write_all(&d).is_ok()));
            let _ = p.call_method("SelectionWriteDone", &(&s, serie, bien));
            if bien { n.fetch_add(1, Ordering::Relaxed); }
        });
        let hay = yo.hay.clone();
        std::thread::spawn(move || for m in cambia {
            let Ok((_, o)) = m.body().deserialize::<(OwnedObjectPath, HashMap<String, zbus::zvariant::OwnedValue>)>() else { continue };
            if o.get("session_is_owner").is_some_and(|v| v.downcast_ref::<bool>().unwrap_or(false)) { continue; }
            // Según la versión viene la lista, o la lista dentro de un grupo.
            let l = o.get("mime_types").and_then(|v| v.try_clone().ok()).and_then(|v| match Value::from(v) {
                Value::Structure(s) => s.into_fields().into_iter().next().and_then(|v| Vec::<String>::try_from(v).ok()),
                v => Vec::<String>::try_from(v).ok(),
            });
            *hay.lock().unwrap() = l.unwrap_or_default();
        });
        Some(yo)
    }
}
impl Portapapeles for DelPortal {
    fn leer(&mut self) -> Cosas {
        let l: Vec<String> = self.hay.lock().unwrap().iter().filter(|m| guardable(m)).cloned().collect();
        if l.is_empty() { return self.puesto.lock().unwrap().iter().map(|(k, v)| (k.clone(), v.clone())).collect(); }
        l.into_iter().filter_map(|m| {
            let f = self.p.call_method("SelectionRead", &(&self.sesion, &m)).ok()?.body().deserialize::<zbus::zvariant::OwnedFd>().ok()?;
            vaciar(f.into()).map(|d| (m, d))
        }).collect()
    }
    fn poner(&mut self, l: Cosas) -> R {
        let m: Vec<String> = l.iter().map(|x| x.0.clone()).collect();
        *self.puesto.lock().unwrap() = l.into_iter().collect();
        self.hay.lock().unwrap().clear();
        self.n.store(0, Ordering::Relaxed);
        self.p.call_method("SetSelection", &(&self.sesion, Opciones::from([("mime_types", Value::from(m))])))?;
        Ok(())
    }
    fn leidas(&self) -> u32 { self.n.load(Ordering::Relaxed) }
}

// ---------- Por Wayland ----------
#[derive(Default)]
struct Estado { ofertas: Vec<(of::ZwlrDataControlOfferV1, Vec<String>)>, actual: Option<of::ZwlrDataControlOfferV1>, mia: Option<fue::ZwlrDataControlSourceV1> }
struct Fuente { cosas: HashMap<String, Vec<u8>>, n: Arc<AtomicU32> }
pub struct DeWayland { c: Connection, qh: QueueHandle<Estado>, man: man::ZwlrDataControlManagerV1, dev: dev::ZwlrDataControlDeviceV1, estado: Arc<Mutex<Estado>>, ultima: Cosas, n: Arc<AtomicU32> }
impl DeWayland {
    pub fn abrir() -> Option<DeWayland> {
        let c = Connection::connect_to_env().ok()?;
        let (globales, mut cola): (_, EventQueue<Estado>) = registry_queue_init(&c).ok()?;
        let qh = cola.handle();
        let man: man::ZwlrDataControlManagerV1 = globales.bind(&qh, 1..=2, ()).ok()?;
        let seat: wl_seat::WlSeat = globales.bind(&qh, 1..=1, ()).ok()?;
        let dev = man.get_data_device(&seat, &qh, ());
        let estado: Arc<Mutex<Estado>> = Default::default();
        cola.roundtrip(&mut estado.lock().unwrap()).ok()?;
        let e = estado.clone();
        std::thread::spawn(move || loop {
            if cola.dispatch_pending(&mut e.lock().unwrap()).is_err() || cola.flush().is_err() { return; }
            let Some(g) = cola.prepare_read() else { continue };
            let mut p = libc::pollfd { fd: g.connection_fd().as_raw_fd(), events: libc::POLLIN, revents: 0 };
            if unsafe { libc::poll(&mut p, 1, -1) } > 0 { let _ = g.read(); }
        });
        Some(DeWayland { c, qh, man, dev, estado, ultima: vec![], n: Default::default() })
    }
}
impl Portapapeles for DeWayland {
    fn leer(&mut self) -> Cosas {
        let (o, l) = {
            let e = self.estado.lock().unwrap();
            if e.mia.is_some() { return self.ultima.clone(); }
            let Some(o) = e.actual.clone() else { return vec![] };
            let l = e.ofertas.iter().find(|x| x.0 == o).map(|x| x.1.clone()).unwrap_or_default();
            (o, l)
        };
        l.into_iter().filter(|m| guardable(m)).filter_map(|m| {
            let (lee, escribe) = tubo()?;
            o.receive(m.clone(), escribe.as_fd());
            self.c.flush().ok()?;
            drop(escribe);
            vaciar(lee).map(|d| (m, d))
        }).collect()
    }
    fn poner(&mut self, l: Cosas) -> R {
        self.n = Default::default();
        let f = self.man.create_data_source(&self.qh, Mutex::new(Fuente { cosas: l.iter().cloned().collect(), n: self.n.clone() }));
        for (m, _) in &l { f.offer(m.clone()); }
        self.estado.lock().unwrap().mia = Some(f.clone());
        self.dev.set_selection(Some(&f));
        self.ultima = l;
        Ok(self.c.flush()?)
    }
    fn leidas(&self) -> u32 { self.n.load(Ordering::Relaxed) }
}
impl Dispatch<dev::ZwlrDataControlDeviceV1, ()> for Estado {
    fn event(e: &mut Self, _: &dev::ZwlrDataControlDeviceV1, ev: dev::Event, _: &(), _: &Connection, _: &QueueHandle<Self>) {
        match ev {
            dev::Event::DataOffer { id } => e.ofertas.push((id, vec![])),
            dev::Event::Selection { id } => {
                e.ofertas.retain(|x| { let queda = Some(&x.0) == id.as_ref(); if !queda { x.0.destroy(); } queda });
                e.actual = id;
            }
            _ => {}
        }
    }
    wayland_client::event_created_child!(Estado, dev::ZwlrDataControlDeviceV1, [dev::EVT_DATA_OFFER_OPCODE => (of::ZwlrDataControlOfferV1, ())]);
}
impl Dispatch<of::ZwlrDataControlOfferV1, ()> for Estado {
    fn event(e: &mut Self, o: &of::ZwlrDataControlOfferV1, ev: of::Event, _: &(), _: &Connection, _: &QueueHandle<Self>) {
        if let of::Event::Offer { mime_type } = ev { if let Some(x) = e.ofertas.iter_mut().find(|x| x.0 == *o) { x.1.push(mime_type); } }
    }
}
impl Dispatch<fue::ZwlrDataControlSourceV1, Mutex<Fuente>> for Estado {
    fn event(e: &mut Self, s: &fue::ZwlrDataControlSourceV1, ev: fue::Event, f: &Mutex<Fuente>, c: &Connection, _: &QueueHandle<Self>) {
        match ev {
            fue::Event::Send { mime_type, fd } => {
                let f = f.lock().unwrap();
                if let Some(d) = f.cosas.get(&mime_type).cloned() { std::thread::spawn(move || std::fs::File::from(fd).write_all(&d)); }
                f.n.fetch_add(1, Ordering::Relaxed);
            }
            // La reemplazó otra. Si no es de acá, la próxima vez se lee la suya.
            fue::Event::Cancelled => { if e.mia.as_ref() == Some(s) { e.mia = None; } s.destroy(); let _ = c.flush(); }
            _ => {}
        }
    }
}
macro_rules! callados { ($($t:ty, $d:ty);*) => { $(impl Dispatch<$t, $d> for Estado { fn event(_: &mut Self, _: &$t, _: <$t as wayland_client::Proxy>::Event, _: &$d, _: &Connection, _: &QueueHandle<Self>) {} })* } }
callados!(wl_registry::WlRegistry, GlobalListContents; wl_seat::WlSeat, (); man::ZwlrDataControlManagerV1, ());
