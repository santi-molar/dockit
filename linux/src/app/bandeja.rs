// El ícono de la bandeja (StatusNotifierItem). En GNOME hace falta la extensión AppIndicator: sin ella no se ve, y Dockit se abre desde las aplicaciones.
use crate::casa::{en_la_app, t, Estado, ID};
use gtk::prelude::*;
use gtk::{gdk, gio, glib};
use ksni::blocking::{Handle, TrayMethods};
use ksni::menu::{MenuItem, StandardItem};
use std::cell::RefCell;

struct Icono { nombre: String, tema: bool, dibujo: Vec<ksni::Icon>, estado: Estado, nueva: Option<(String, bool)>, control: bool }
pub struct Bandeja { h: RefCell<Option<Handle<Icono>>> }

/// Hay algo que muestre los íconos de la bandeja.
pub fn hay() -> bool { esta("org.kde.StatusNotifierWatcher") }
pub fn esta(nombre: &str) -> bool {
    gio::bus_get_sync(gio::BusType::Session, gio::Cancellable::NONE).ok().and_then(|b| {
        b.call_sync(Some("org.freedesktop.DBus"), "/org/freedesktop/DBus", "org.freedesktop.DBus", "NameHasOwner", Some(&(nombre,).to_variant()), None, gio::DBusCallFlags::NONE, 1000, gio::Cancellable::NONE).ok()
    }).and_then(|v| v.child_value(0).get::<bool>()).unwrap_or(false)
}

impl Bandeja {
    pub fn nueva(nombre: &str) -> Bandeja {
        // El del tema toma el color de la barra; si no está instalado, va el símbolo blanco.
        let tema = gdk::Display::default().is_some_and(|d| gtk::IconTheme::for_display(&d).has_icon(&format!("{ID}-symbolic")));
        let i = Icono { nombre: nombre.to_string(), tema, dibujo: dibujo().into_iter().collect(), estado: Estado::Arrancando, nueva: None, control: false };
        let h = i.assume_sni_available(true).spawn();
        if let Err(e) = &h { eprintln!("bandeja: {e}"); }
        Bandeja { h: RefCell::new(h.ok()) }
    }
    pub fn mostrar(&self, estado: Estado, nueva: Option<(String, bool)>, control: bool) {
        if let Some(h) = &*self.h.borrow() { h.update(move |i| { i.estado = estado; i.nueva = nueva; i.control = control; }); }
    }
    pub fn cerrar(&self) { if let Some(h) = self.h.borrow_mut().take() { h.shutdown().wait(); } }
}
// ARGB, como lo pide el protocolo.
fn dibujo() -> Option<ksni::Icon> {
    let x = gdk::Texture::from_bytes(&glib::Bytes::from_static(include_bytes!("../../../app/icono-bandeja.png"))).ok()?;
    let (w, h) = (x.width(), x.height());
    let mut d = vec![0u8; (w * h * 4) as usize];
    x.download(&mut d, (w * 4) as usize); // BGRA con la transparencia aplicada: el símbolo es blanco, alcanza con darlo vuelta
    for p in d.as_chunks_mut::<4>().0 { p.reverse(); }
    Some(ksni::Icon { width: w, height: h, data: d })
}

impl ksni::Tray for Icono {
    fn id(&self) -> String { ID.into() }
    fn title(&self) -> String {
        match self.estado {
            Estado::Listo => self.nombre.clone(),
            Estado::Arrancando => format!("{} · {}", self.nombre, t("arrancando", "starting")),
            _ => format!("{} · {}", self.nombre, t("no está funcionando", "not running")),
        }
    }
    fn tool_tip(&self) -> ksni::ToolTip { ksni::ToolTip { title: self.title(), ..Default::default() } }
    fn icon_name(&self) -> String { if self.tema { format!("{ID}-symbolic") } else { String::new() } }
    fn icon_pixmap(&self) -> Vec<ksni::Icon> { if self.tema { vec![] } else { self.dibujo.clone() } }
    fn activate(&mut self, _: i32, _: i32, ficha: Option<String>) { en_la_app(move |a| a.mostrar_con(None, ficha)); }
    fn menu(&self) -> Vec<MenuItem<Self>> {
        fn uno(texto: String, f: impl Fn(Option<String>) + Send + Sync + 'static) -> MenuItem<Icono> { StandardItem { label: texto.replace('_', "__"), activate: Box::new(move |_, ficha| f(ficha)), ..Default::default() }.into() }
        let mut l = vec![uno(format!("{}{}", t("Abrir ", "Open "), self.nombre), |f| en_la_app(move |a| a.mostrar_con(None, f)))];
        if let Some((v, sola)) = &self.nueva { l.push(uno(format!("{}{v}", if *sola { t("Actualizar a ", "Update to ") } else { t("Hay una versión nueva: ", "New version available: ") }), |f| en_la_app(move |a| a.mostrar_con(Some("general"), f)))); }
        if self.control { l.push(uno(t("Cortar el control remoto", "Stop remote control").into(), |_| en_la_app(|a| a.cortar_control()))); }
        l.push(MenuItem::Separator);
        l.push(uno(t("Salir", "Quit").into(), |_| en_la_app(|a| a.salir())));
        l
    }
}
