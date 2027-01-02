// GNOME y KDE en Wayland: el portal RemoteDesktop. La primera vez le pregunta a la persona y después lo recuerda, con una ficha que se guarda
// en los datos y cambia cada vez. Lo que el teclado puesto no tiene (un emoji, «€» en algunos) se pega (pegar.rs).
use super::{decir, pegar, teclas, Mal, Salida, R};
use crate::portal::{self, Opciones, Portal};
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
use zbus::blocking::Proxy;
use zbus::zvariant::{ObjectPath, OwnedObjectPath, Value};

const RD: &str = "org.freedesktop.portal.RemoteDesktop";
impl From<portal::Mal> for Mal { fn from(e: portal::Mal) -> Self { match e { portal::Mal::Cancelado => Mal::Negado, portal::Mal::Error(s) => Mal::No(s) } } }

pub struct Escritorio { p: Proxy<'static>, sesion: OwnedObjectPath, tiene: Option<teclas::Teclado>, pega: Option<Box<dyn pegar::Portapapeles>>, al_reves: bool }

impl Escritorio {
    /// None: este escritorio no lo tiene.
    pub fn abrir(permiso: Option<PathBuf>) -> R<Option<Escritorio>> {
        let portal = Portal::abrir()?;
        let p = portal.de(RD)?;
        if p.get_property::<u32>("AvailableDeviceTypes").unwrap_or(0) & 3 != 3 { return Ok(None); }
        // Si tarda, es que está preguntando.
        let ya = Arc::new(AtomicBool::new(false));
        let y = ya.clone();
        std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(1500)); if !y.load(Ordering::Relaxed) { decir("espera"); } });
        let r = portal.pedir(|f| p.call_method("CreateSession", &(Opciones::from([("handle_token", Value::from(f)), ("session_handle_token", Value::from(f))]),)))?;
        let sesion = r.get("session_handle").and_then(|v| v.downcast_ref::<&str>().ok()).ok_or(Mal::No("sin sesión".into()))?;
        let sesion: OwnedObjectPath = ObjectPath::try_from(sesion.to_string())?.into();
        // Antes de elegir los dispositivos, o no lo da.
        let clip = portal.version("org.freedesktop.portal.Clipboard") > 0 && portal.de("org.freedesktop.portal.Clipboard").is_ok_and(|c| c.call_method("RequestClipboard", &(&sesion, Opciones::new())).is_ok());
        let ficha = permiso.as_ref().and_then(|f| std::fs::read_to_string(f).ok()).filter(|s| !s.is_empty());
        portal.pedir(|f| {
            let mut o = Opciones::from([("handle_token", Value::from(f)), ("types", Value::from(3u32)), ("persist_mode", Value::from(2u32))]);
            if let Some(t) = &ficha { o.insert("restore_token", Value::from(t.as_str())); }
            p.call_method("SelectDevices", &(&sesion, o))
        })?;
        let r = portal.pedir(|f| p.call_method("Start", &(&sesion, "", Opciones::from([("handle_token", Value::from(f))]))));
        ya.store(true, Ordering::Relaxed);
        let r = r?;
        if let (Some(f), Some(t)) = (&permiso, r.get("restore_token").and_then(|v| v.downcast_ref::<&str>().ok())) { guardar(f, t); }
        // La persona lo puede cortar desde el escritorio.
        let s = Proxy::new(&portal.bus, "org.freedesktop.portal.Desktop", sesion.to_string(), "org.freedesktop.portal.Session")?;
        let mut cerrada = s.receive_signal("Closed")?;
        std::thread::spawn(move || if cerrada.next().is_some() { decir("cortado"); std::process::exit(0); });
        let con = clip && r.get("clipboard_enabled").is_none_or(|v| v.downcast_ref::<bool>().unwrap_or(true));
        let pega = if con { pegar::DelPortal::abrir(&portal, &sesion).map(|x| Box::new(x) as Box<dyn pegar::Portapapeles>) } else { None };
        Ok(Some(Escritorio { p, sesion, tiene: teclas::del_teclado(), al_reves: rueda_al_reves(&portal.bus), pega: pega.or_else(|| pegar::DeWayland::abrir().map(|x| Box::new(x) as Box<dyn pegar::Portapapeles>)) }))
    }
    // Esperando la respuesta: el portal atiende cada aviso en un hilo aparte, y sin esperar se le desordenan las teclas.
    fn mandar(&self, metodo: &'static str, a: i32, b: u32) -> R { self.p.call_method(metodo, &(&self.sesion, Opciones::new(), a, b))?; Ok(()) }
    fn simbolo(&self, s: u32) -> R {
        if let Some(teclas::Como::Tecla(c, mayus)) = self.tiene.as_ref().and_then(|t| t.get(&s)) {
            if *mayus { self.mandar("NotifyKeyboardKeycode", 42, 1)?; }
            self.mandar("NotifyKeyboardKeycode", *c as i32, 1)?;
            self.mandar("NotifyKeyboardKeycode", *c as i32, 0)?;
            return if *mayus { self.mandar("NotifyKeyboardKeycode", 42, 0) } else { Ok(()) };
        }
        self.mandar("NotifyKeyboardKeysym", s as i32, 1)?;
        self.mandar("NotifyKeyboardKeysym", s as i32, 0)
    }
    fn hay(&self, s: u32) -> bool { self.tiene.as_ref().map_or_else(|| teclas::comun(s), |t| t.contains_key(&s)) }
}
// El portal de KDE manda la rueda vertical al revés hasta la 6.8 (después lo rehicieron).
fn rueda_al_reves(b: &zbus::blocking::Connection) -> bool {
    if !std::env::var("XDG_CURRENT_DESKTOP").is_ok_and(|d| d.split(':').any(|x| x == "KDE")) { return false; }
    let r = b.call_method(Some("org.kde.KWin"), "/KWin", Some("org.kde.KWin"), "supportInformation", &());
    r.ok().and_then(|m| m.body().deserialize::<String>().ok()).and_then(|t| version(&t)).is_none_or(|v| v < (6, 8, 90))
}
fn version(t: &str) -> Option<(u32, u32, u32)> {
    let mut l = t.lines().find_map(|l| l.strip_prefix("KWin version: "))?.trim().split('.').map(|x| x.parse().unwrap_or(0));
    Some((l.next()?, l.next()?, l.next().unwrap_or(0)))
}
fn guardar(f: &PathBuf, t: &str) {
    use std::io::Write;
    if let Ok(mut a) = std::fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).open(f) { let _ = a.set_permissions(std::fs::Permissions::from_mode(0o600)); let _ = a.write_all(t.as_bytes()); }
}
impl Salida for Escritorio {
    fn mover(&mut self, dx: i32, dy: i32) -> R { self.p.call_method("NotifyPointerMotion", &(&self.sesion, Opciones::new(), dx as f64, dy as f64))?; Ok(()) }
    fn boton(&mut self, b: u32, abajo: bool) -> R { self.mandar("NotifyPointerButton", b as i32, abajo as u32) }
    fn rueda(&mut self, n: i32) -> R { self.p.call_method("NotifyPointerAxis", &(&self.sesion, Opciones::new(), 0f64, if self.al_reves { n } else { -n } as f64 / 8.0))?; Ok(()) }
    fn teclas(&mut self, vk: &[u32]) -> R {
        // Las letras, por lo que escriben: así Ctrl + Z es la Z en cualquier teclado. Lo demás, por la tecla.
        let l: Vec<(&'static str, i32)> = vk.iter().filter_map(|v| teclas::de_vk(*v).map(|(e, s)| if (0x30..=0x5A).contains(v) && self.hay(s) { ("NotifyKeyboardKeysym", s as i32) } else { ("NotifyKeyboardKeycode", e as i32) })).collect();
        for (m, c) in &l { self.mandar(m, *c, 1)?; }
        for (m, c) in l.iter().rev() { self.mandar(m, *c, 0)?; }
        Ok(())
    }
    fn texto(&mut self, s: &str) -> R {
        for t in teclas::tramos(s, &|x| self.hay(x)) {
            match t {
                Ok(v) => for x in v { self.simbolo(x)?; },
                Err(t) => if let Some(mut p) = self.pega.take() {
                    let r = pegar::pegar(&mut *p, &t, || self.teclas(&[0x11, 0x56]));
                    self.pega = Some(p);
                    r?;
                },
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod prueba {
    #[test]
    fn de_kwin() {
        assert_eq!(super::version("KWin Support Information:\nKWin version: 6.3.6\nQt Version: 6.8.2"), Some((6, 3, 6)));
        assert_eq!(super::version("nada"), None);
    }
}
