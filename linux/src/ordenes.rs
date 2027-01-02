// Órdenes sueltas del servidor: «dockit accion <cuál>» y «dockit elegir». Terminan con 0 si salió bien; 3, si este escritorio no lo tiene.
use crate::portal::{Mal, Opciones, Portal};
use std::process::Command;
use zbus::blocking::Connection;
use zbus::zvariant::{OwnedValue, Value};

pub fn accion(cual: Option<&String>) -> i32 {
    let bien = match cual.map(String::as_str) {
        Some("bloquear") => bloquear(),
        Some("captura") => captura(),
        Some("escritorio") => escritorio(),
        _ => return 2,
    };
    if bien { 0 } else { 3 }
}
fn escritorio_es(n: &str) -> bool { std::env::var("XDG_CURRENT_DESKTOP").unwrap_or_default().split(':').any(|x| x.eq_ignore_ascii_case(n)) }
fn correr(c: &str, a: &[&str]) -> bool { Command::new(c).args(a).status().map(|s| s.success()).unwrap_or(false) }
fn suelto(c: &str, a: &[&str]) -> bool { Command::new(c).args(a).spawn().is_ok() }

fn bloquear() -> bool {
    if let Ok(bus) = Connection::session() {
        for (n, r) in [("org.gnome.ScreenSaver", "/org/gnome/ScreenSaver"), ("org.freedesktop.ScreenSaver", "/org/freedesktop/ScreenSaver"), ("org.cinnamon.ScreenSaver", "/org/cinnamon/ScreenSaver"), ("org.mate.ScreenSaver", "/org/mate/ScreenSaver")] {
            // Sin arrancar servicios: solo el que ya está.
            let vive = bus.call_method(Some("org.freedesktop.DBus"), "/org/freedesktop/DBus", Some("org.freedesktop.DBus"), "NameHasOwner", &(n,)).ok().and_then(|m| m.body().deserialize::<bool>().ok()).unwrap_or(false);
            if vive && (bus.call_method(Some(n), r, Some(n), "Lock", &()).is_ok() || bus.call_method(Some(n), r, Some(n), "Lock", &("",)).is_ok()) { return true; }
        }
    }
    // xflock4 dice si se pudo (puede no haber con qué). Con logind no se sabe: solo avisa, y sin alguien que escuche no pasa nada.
    if escritorio_es("XFCE") { return correr("xflock4", &[]); }
    correr("loginctl", &["lock-session"])
}
// Para elegir un pedazo de la pantalla, como Win + Shift + S.
fn captura() -> bool {
    if escritorio_es("KDE") && suelto("spectacle", &["-r", "-b", "-c"]) { return true; }
    if escritorio_es("XFCE") && suelto("xfce4-screenshooter", &["-r", "-c"]) { return true; }
    let Ok(p) = Portal::abrir() else { return false };
    let r = p.pedir(|f| {
        let o: Opciones = [("handle_token", Value::from(f)), ("interactive", Value::from(true))].into();
        p.de("org.freedesktop.portal.Screenshot")?.call_method("Screenshot", &("", o))
    });
    matches!(r, Ok(_) | Err(Mal::Cancelado))
}
fn escritorio() -> bool {
    if escritorio_es("KDE") {
        if let Ok(bus) = Connection::session() {
            let ahora = bus.call_method(Some("org.kde.KWin"), "/KWin", Some("org.freedesktop.DBus.Properties"), "Get", &("org.kde.KWin", "showingDesktop"))
                .ok().and_then(|m| m.body().deserialize::<OwnedValue>().ok()).and_then(|v| bool::try_from(v).ok()).unwrap_or(false);
            if bus.call_method(Some("org.kde.KWin"), "/KWin", Some("org.kde.KWin"), "showDesktop", &(!ahora,)).is_ok() { return true; }
        }
    }
    std::env::var("XDG_SESSION_TYPE").map(|t| t == "x11").unwrap_or(false) && escritorio_x11().is_some()
}
fn escritorio_x11() -> Option<()> {
    use x11rb::connection::Connection;
    use x11rb::protocol::xproto::*;
    let (c, n) = x11rb::connect(None).ok()?;
    let raiz = c.setup().roots[n].root;
    let a = c.intern_atom(false, b"_NET_SHOWING_DESKTOP").ok()?.reply().ok()?.atom;
    let ahora = c.get_property(false, raiz, a, AtomEnum::CARDINAL, 0, 1).ok()?.reply().ok()?.value32().and_then(|mut v| v.next()).unwrap_or(0);
    let m = ClientMessageEvent::new(32, raiz, a, [1 - ahora.min(1), 0, 0, 0, 0]);
    c.send_event(false, raiz, EventMask::SUBSTRUCTURE_REDIRECT | EventMask::SUBSTRUCTURE_NOTIFY, m).ok()?.check().ok()?;
    Some(())
}

/// La ventana del escritorio para elegir un programa. Escribe su ruta; nada si se canceló.
pub fn elegir() -> i32 {
    let Ok(p) = Portal::abrir() else { return 3 };
    let titulo = std::env::var("SK_TITULO").unwrap_or_default();
    let r = p.pedir(|f| {
        let o: Opciones = [("handle_token", Value::from(f))].into();
        p.de("org.freedesktop.portal.FileChooser")?.call_method("OpenFile", &("", titulo.as_str(), o))
    });
    match r {
        Ok(r) => {
            let l: Vec<String> = r.get("uris").and_then(|v| v.try_clone().ok()).and_then(|v| v.try_into().ok()).unwrap_or_default();
            if let Some(f) = l.first().and_then(|u| u.strip_prefix("file://")) { println!("{}", crate::ayudantes::desescapar(f)); }
            0
        }
        Err(Mal::Cancelado) => 0,
        Err(Mal::Error(e)) => { eprintln!("{e}"); 3 }
    }
}
