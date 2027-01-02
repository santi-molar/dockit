// El atajo de la nota rápida, con cualquier programa adelante: por el portal de atajos globales (GNOME, KDE) o, en X11, tomando las teclas.
// Donde no hay ninguno de los dos, queda asignarle «dockit --nota» en los ajustes del escritorio.
use crate::casa::{en_la_app, t, ID};
use gtk::prelude::*;
use gtk::{gio, glib};
use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::rc::Rc;
use std::os::unix::net::UnixStream;
use std::sync::atomic::{AtomicU32, Ordering};

const BUS: &str = "org.freedesktop.portal.Desktop";
const RUTA: &str = "/org/freedesktop/portal/desktop";
const GS: &str = "org.freedesktop.portal.GlobalShortcuts";
type Dic = HashMap<String, glib::Variant>;
/// Some(true): lo dio. Some(false): lo tiene otro programa, o la persona dijo que no. None: acá no hay cómo.
pub type Dado = Option<bool>;
type Respuesta = Box<dyn Fn(Dado)>;

// Los códigos son los de Windows (server/teclas.js): acá, su nombre y su número en X11.
fn tecla(vk: u32) -> Option<(String, u32)> {
    Some(match vk {
        0x41..=0x5A => (((vk as u8) + 32) as char).to_string().pipe(|s| (s, vk + 32)),
        0x30..=0x39 => (((vk as u8) as char).to_string(), vk),
        0x70..=0x87 => (format!("F{}", vk - 0x6F), 0xffbe + vk - 0x70),
        _ => {
            let (n, k) = match vk {
                0x20 => ("space", 0x20), 0x0D => ("Return", 0xff0d), 0x1B => ("Escape", 0xff1b), 0x09 => ("Tab", 0xff09), 0x08 => ("BackSpace", 0xff08), 0x2E => ("Delete", 0xffff), 0x2D => ("Insert", 0xff63),
                0x24 => ("Home", 0xff50), 0x23 => ("End", 0xff57), 0x21 => ("Page_Up", 0xff55), 0x22 => ("Page_Down", 0xff56), 0x26 => ("Up", 0xff52), 0x28 => ("Down", 0xff54), 0x25 => ("Left", 0xff51), 0x27 => ("Right", 0xff53),
                0x2C => ("Print", 0xff61), 0x13 => ("Pause", 0xff13), 0xB3 => ("XF86AudioPlay", 0x1008ff14), 0xB0 => ("XF86AudioNext", 0x1008ff17), 0xB1 => ("XF86AudioPrev", 0x1008ff16),
                0xAD => ("XF86AudioMute", 0x1008ff12), 0xAF => ("XF86AudioRaiseVolume", 0x1008ff13), 0xAE => ("XF86AudioLowerVolume", 0x1008ff11),
                _ => return None,
            };
            (n.to_string(), k)
        }
    })
}
trait Tubo: Sized { fn pipe<R>(self, f: impl FnOnce(Self) -> R) -> R { f(self) } }
impl<T> Tubo for T {}
// En el orden del portal. Los bits, los de server/modules/notas/atajo.js.
fn disparo(mods: u32, tecla: &str) -> String { [(2, "CTRL+"), (1, "ALT+"), (4, "SHIFT+"), (8, "LOGO+")].iter().filter(|m| mods & m.0 != 0).map(|m| m.1).collect::<String>() + tecla }

#[derive(Default)]
struct Dentro {
    puesto: RefCell<Option<(u32, u32)>>,
    como: Cell<Option<Dado>>, // None: todavía se le está preguntando a la persona
    esperan: RefCell<Vec<Respuesta>>,
    vuelta: Cell<u32>,
    sesion: RefCell<Option<(gio::DBusConnection, String)>>,
    oyente: RefCell<Option<gio::SignalSubscription>>,
    cambios: RefCell<Option<gio::SignalSubscription>>,
    x11: RefCell<Option<(UnixStream, std::thread::JoinHandle<()>)>>,
}
pub struct Atajo(Rc<Dentro>);

impl Atajo {
    pub fn nuevo() -> Atajo { Atajo(Default::default()) }
    /// Reemplaza al anterior; con tecla 0, solo deja de escuchar. Contesta si el sistema lo dio: GNOME le pregunta a la persona la primera vez.
    pub fn poner(&self, mods: u32, vk: u32, listo: impl Fn(Dado) + 'static) {
        let d = &self.0;
        if vk == 0 { self.cerrar(); return listo(Some(true)); }
        let x11 = std::env::var("XDG_SESSION_TYPE").is_ok_and(|s| s == "x11");
        // El mismo de nuevo (cada vez que se mira /pc): no se vuelve a preguntar. En X11 no molesta a nadie: si estaba ocupado, se prueba otra vez.
        if *d.puesto.borrow() == Some((mods, vk)) && !(x11 && d.como.get() == Some(Some(false))) {
            match d.como.get() { Some(b) => listo(b), None => d.esperan.borrow_mut().push(Box::new(listo)) }
            return;
        }
        self.cerrar();
        *d.puesto.borrow_mut() = Some((mods, vk));
        d.esperan.borrow_mut().push(Box::new(listo));
        let Some((nombre, simbolo)) = tecla(vk) else { return d.termino(Some(false)) };
        if x11 { return self.por_x11(mods, simbolo); }
        let (d, v) = (d.clone(), d.vuelta.get());
        glib::spawn_future_local(async move {
            let r = d.por_portal(disparo(mods, &nombre), v).await;
            if let Err(e) = &r { eprintln!("atajo: {e}"); }
            if d.vuelta.get() == v { d.termino(r.ok()); }
        });
    }
    pub fn cerrar(&self) {
        let d = &self.0;
        d.vuelta.set(d.vuelta.get().wrapping_add(1));
        *d.puesto.borrow_mut() = None;
        d.como.set(None);
        for f in d.esperan.borrow_mut().drain(..) { f(Some(false)); }
        d.oyente.borrow_mut().take();
        d.cambios.borrow_mut().take(); // con esto termina el que estaba esperando
        if let Some((b, s)) = d.sesion.borrow_mut().take() { b.call(Some(BUS), &s, "org.freedesktop.portal.Session", "Close", None, None, gio::DBusCallFlags::NONE, 1000, gio::Cancellable::NONE, |_| {}); }
        // Se espera a que las suelte: enseguida se pueden pedir otras, o las mismas.
        if let Some((fin, hilo)) = d.x11.borrow_mut().take() { drop(fin); let _ = hilo.join(); }
    }
    // En X11: la combinación, también con Bloq Num y Bloq Mayús puestos. Falla si ya la tiene otro programa.
    fn por_x11(&self, mods: u32, simbolo: u32) {
        let Ok((fin, avisa)) = UnixStream::pair() else { return self.0.termino(None) };
        let (s, r) = async_channel::bounded(1);
        let hilo = std::thread::spawn(move || {
            use x11rb::connection::Connection;
            use x11rb::protocol::{xproto::*, Event};
            use x11rb::wrapper::ConnectionExt as _;
            let abierto = (|| {
                let (c, n) = x11rb::connect(None).ok()?;
                let raiz = c.setup().roots[n].root;
                let (a, z) = (c.setup().min_keycode, c.setup().max_keycode);
                let m = c.get_keyboard_mapping(a, z - a + 1).ok()?.reply().ok()?;
                let cod = a + m.keysyms.chunks(m.keysyms_per_keycode as usize).position(|k| k.contains(&simbolo))? as u8;
                let base = [(1, ModMask::M1), (2, ModMask::CONTROL), (4, ModMask::SHIFT), (8, ModMask::M4)].iter().filter(|x| mods & x.0 != 0).fold(ModMask::from(0u16), |r, x| r | x.1);
                for extra in [ModMask::from(0u16), ModMask::LOCK, ModMask::M2, ModMask::LOCK | ModMask::M2] {
                    c.grab_key(true, raiz, base | extra, cod, GrabMode::ASYNC, GrabMode::ASYNC).ok()?.check().ok()?;
                }
                Some((c, raiz))
            })();
            let _ = s.send_blocking(abierto.is_some());
            let Some((c, raiz)) = abierto else { return };
            // Apretada, X la repite: manda que se soltó y se volvió a apretar con la misma hora.
            let (mut apretada, mut soltada) = (false, None);
            loop {
                match c.poll_for_event() {
                    Ok(Some(Event::KeyPress(e))) => {
                        if !apretada || soltada.take().is_some_and(|t| t != e.time) { en_la_app(|a| a.abrir_nota()); }
                        apretada = true;
                    }
                    Ok(Some(Event::KeyRelease(e))) => soltada = Some(e.time),
                    Ok(Some(_)) => {}
                    Ok(None) => {
                        // Espera a que haya algo para leer, o a que cierren la otra punta: hay que terminar.
                        use std::os::fd::AsRawFd;
                        let mut p = [c.stream().as_raw_fd(), avisa.as_raw_fd()].map(|fd| libc::pollfd { fd, events: libc::POLLIN, revents: 0 });
                        unsafe { libc::poll(p.as_mut_ptr(), 2, -1) };
                        if p[1].revents != 0 { break; }
                    }
                    Err(_) => return,
                }
            }
            let _ = c.ungrab_key(0u8, raiz, ModMask::ANY);
            let _ = c.sync();
        });
        *self.0.x11.borrow_mut() = Some((fin, hilo));
        let (d, v) = (self.0.clone(), self.0.vuelta.get());
        glib::spawn_future_local(async move { let b = r.recv().await.unwrap_or(false); if d.vuelta.get() == v { d.termino(Some(b)); } });
    }
}
impl Dentro {
    fn termino(&self, bien: Dado) {
        self.como.set(Some(bien));
        let l: Vec<_> = self.esperan.borrow_mut().drain(..).collect();
        for f in l { f(bien); }
    }
    async fn por_portal(self: &Rc<Self>, disparo: String, vuelta: u32) -> Result<bool, glib::Error> {
        let b = gio::bus_get_future(gio::BusType::Session).await?;
        // Quién es, para que recuerde el permiso. Los portales viejos no lo tienen.
        let _ = llamar(&b, "org.freedesktop.host.portal.Registry", "Register", (ID, Dic::new()).to_variant()).await;
        let r = pedir(&b, "CreateSession", |f| (dic(&[("handle_token", f.to_variant()), ("session_handle_token", f.to_variant())]),).to_variant()).await?;
        let Some(s) = r.as_ref().and_then(|r| r.get("session_handle")).and_then(|v| v.str().map(str::to_string)) else { return Ok(false) };
        if self.vuelta.get() != vuelta { return Ok(false); }
        *self.sesion.borrow_mut() = Some((b.clone(), s.clone()));
        let suya = s.clone();
        *self.oyente.borrow_mut() = Some(b.subscribe_to_signal(Some(BUS), Some(GS), Some("Activated"), Some(RUTA), None, gio::DBusSignalFlags::NONE, move |m| {
            if m.parameters.child_value(0).str() != Some(suya.as_str()) { return; }
            let ficha = m.parameters.try_child_value(3).and_then(|d| glib::VariantDict::new(Some(&d)).lookup::<String>("activation_token").ok().flatten());
            if let Some(a) = crate::casa::app() { a.abrir_nota_con(ficha); }
        }));
        let ruta = glib::variant::ObjectPath::try_from(s).map_err(|_| glib::Error::new(gio::IOErrorEnum::Failed, "sesión"))?;
        let (avisa, cambios) = async_channel::unbounded();
        *self.cambios.borrow_mut() = Some(b.subscribe_to_signal(Some(BUS), Some(GS), Some("ShortcutsChanged"), Some(RUTA), None, gio::DBusSignalFlags::NONE, move |m| { let _ = avisa.try_send(m.parameters.child_value(1)); }));
        // El identificador lleva las teclas: con otras, es otro atajo, y el sistema lo vuelve a preguntar en lugar de dejar el de antes.
        // KDE lo recuerda y lo da al abrir la sesión: pedirlo de nuevo abriría sus preferencias en cada arranque.
        let id = format!("nota {disparo}");
        let r = pedir(&b, "ListShortcuts", |f| (ruta.clone(), dic(&[("handle_token", f.to_variant())])).to_variant()).await?;
        let mia = r.and_then(|r| r.get("shortcuts").cloned()).and_then(|l| l.iter().find(|x| x.child_value(0).str() == Some(id.as_str())));
        if let Some(m) = mia {
            if tiene_teclas(&m) { return Ok(true); }
            return Ok(esperar(cambios).await);
        }
        let r = pedir(&b, "BindShortcuts", |f| {
            let l = vec![(id.clone(), dic(&[("description", t("Nota rápida", "Quick note").to_variant()), ("preferred_trigger", disparo.to_variant())]))];
            (ruta.clone(), l, "", dic(&[("handle_token", f.to_variant())])).to_variant()
        }).await?;
        // Sin teclas: KDE abrió sus preferencias para que la persona las acepte. Se espera a que lo haga.
        let Some(r) = r else { return Ok(false) };
        if r.get("shortcuts").is_some_and(con_teclas) { return Ok(true); }
        Ok(esperar(cambios).await)
    }
}
fn tiene_teclas(x: &glib::Variant) -> bool { glib::VariantDict::new(Some(&x.child_value(1))).lookup::<String>("trigger_description").ok().flatten().is_some_and(|d| !d.is_empty()) }
fn con_teclas(l: &glib::Variant) -> bool { l.iter().any(|x| tiene_teclas(&x)) }
async fn esperar(cambios: async_channel::Receiver<glib::Variant>) -> bool {
    while let Ok(l) = cambios.recv().await { if con_teclas(&l) { return true; } }
    false
}
fn dic(l: &[(&str, glib::Variant)]) -> Dic { l.iter().map(|(k, v)| (k.to_string(), v.clone())).collect() }
async fn llamar(b: &gio::DBusConnection, interfaz: &str, metodo: &str, args: glib::Variant) -> Result<glib::Variant, glib::Error> {
    b.call_future(Some(BUS), RUTA, interfaz, metodo, Some(&args), None, gio::DBusCallFlags::NONE, 5000).await
}
// Un pedido que contesta con la señal Response. None: la persona dijo que no.
async fn pedir(b: &gio::DBusConnection, metodo: &str, args: impl Fn(&str) -> glib::Variant) -> Result<Option<Dic>, glib::Error> {
    static N: AtomicU32 = AtomicU32::new(0);
    let ficha = format!("dockit{}_{}", std::process::id(), N.fetch_add(1, Ordering::Relaxed));
    let yo = b.unique_name().unwrap_or_default().trim_start_matches(':').replace('.', "_");
    let (s, r) = async_channel::bounded(1);
    // Se escucha antes de pedir: la respuesta puede llegar enseguida.
    let _oye = b.subscribe_to_signal(Some(BUS), Some("org.freedesktop.portal.Request"), Some("Response"), Some(&format!("{RUTA}/request/{yo}/{ficha}")), None, gio::DBusSignalFlags::NONE, move |m| { let _ = s.try_send(m.parameters.clone()); });
    llamar(b, GS, metodo, args(&ficha)).await?;
    let v = r.recv().await.map_err(|_| glib::Error::new(gio::IOErrorEnum::Failed, "sin respuesta"))?;
    let d = v.child_value(1).get::<Dic>();
    // GNOME 48 contesta 2 (error) al dar el atajo, con el atajo puesto: valen las teclas.
    if d.as_ref().and_then(|d| d.get("shortcuts")).is_some_and(con_teclas) { return Ok(d); }
    Ok(d.filter(|_| v.child_value(0).get::<u32>() == Some(0)))
}
