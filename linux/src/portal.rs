// Los portales del escritorio (xdg-desktop-portal): lo que un programa no puede hacer solo en Wayland y hay que pedirle al sistema.
use std::collections::HashMap;
use std::sync::atomic::{AtomicU32, Ordering};
use zbus::blocking::{Connection, Proxy};
use zbus::zvariant::{OwnedObjectPath, OwnedValue, Value};

pub const ID: &str = "app.dockit.Dockit";
const BUS: &str = "org.freedesktop.portal.Desktop";
const RUTA: &str = "/org/freedesktop/portal/desktop";
pub type Opciones<'a> = HashMap<&'a str, Value<'a>>;
pub type Resultado = HashMap<String, OwnedValue>;

pub struct Portal { pub bus: Connection }

#[derive(Debug)]
pub enum Mal { Cancelado, Error(String) }
impl From<zbus::Error> for Mal { fn from(e: zbus::Error) -> Self { Mal::Error(e.to_string()) } }

impl Portal {
    pub fn abrir() -> zbus::Result<Portal> {
        let bus = Connection::session()?;
        // Quién es, para que recuerde los permisos. Los portales viejos no lo tienen, y sin el .desktop instalado falla: sigue igual.
        if let Ok(p) = Proxy::new(&bus, BUS, RUTA, "org.freedesktop.host.portal.Registry") {
            let _ = p.call_method("Register", &(ID, Opciones::new()));
        }
        Ok(Portal { bus })
    }
    pub fn de(&self, interfaz: &'static str) -> zbus::Result<Proxy<'static>> { Proxy::new(&self.bus, BUS, RUTA, interfaz) }
    pub fn version(&self, interfaz: &'static str) -> u32 { self.de(interfaz).and_then(|p| p.get_property("version")).unwrap_or(0) }
    pub fn ficha() -> String {
        static N: AtomicU32 = AtomicU32::new(0);
        format!("dockit{}_{}", std::process::id(), N.fetch_add(1, Ordering::Relaxed))
    }
    /// Un pedido que contesta con la señal Response. f recibe la ficha, que va en las opciones como handle_token.
    pub fn pedir(&self, f: impl FnOnce(&str) -> zbus::Result<zbus::Message>) -> Result<Resultado, Mal> {
        let ficha = Self::ficha();
        let yo = self.bus.unique_name().map(|n| n.trim_start_matches(':').replace('.', "_")).unwrap_or_default();
        let ruta = format!("/org/freedesktop/portal/desktop/request/{yo}/{ficha}");
        // Se escucha antes de pedir: la respuesta puede llegar enseguida.
        let p = Proxy::new(&self.bus, BUS, ruta, "org.freedesktop.portal.Request")?;
        let mut senal = p.receive_signal("Response")?;
        let _: OwnedObjectPath = f(&ficha)?.body().deserialize()?;
        let m = senal.next().ok_or(Mal::Error("sin respuesta".into()))?;
        let (codigo, r): (u32, Resultado) = m.body().deserialize()?;
        match codigo { 0 => Ok(r), 1 => Err(Mal::Cancelado), _ => Err(Mal::Error("el escritorio no lo permitió".into())) }
    }
}
