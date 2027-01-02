// La ventana: su propia barra de título, la página de la PC y, mientras no está, qué pasa con el servidor.
use crate::casa::{app, t, App};
use gtk::prelude::*;
use gtk::{gdk, gio, glib};
use std::cell::{Cell, RefCell};
use std::rc::{Rc, Weak};
use std::time::{Duration, Instant};
use webkit6::prelude::*;

// Escondida este rato, se cierra la página: libera la memoria de WebKit, que es casi toda la de la app.
const OLVIDAR: Duration = Duration::from_secs(300);

pub fn estilos() {
    let p = gtk::CssProvider::new();
    p.load_from_string(include_str!("estilo.css"));
    if let Some(d) = gdk::Display::default() { gtk::style_context_add_provider_for_display(&d, &p, gtk::STYLE_PROVIDER_PRIORITY_APPLICATION); }
    if let Some(s) = gtk::Settings::default() { s.set_gtk_application_prefer_dark_theme(true); }
}

pub struct Ventana {
    v: gtk::Window,
    caja: gtk::Stack,
    logo: gtk::Box,
    titulo: gtk::Label,
    detalle: gtk::Label,
    reintentar: gtk::Button,
    registro: gtk::Button,
    navegador: gtk::Button,
    web: RefCell<Option<webkit6::WebView>>,
    url: RefCell<Option<String>>, // la del servidor, o None si no está listo
    cargada: RefCell<Option<String>>, // la que se le pidió a la página
    lista: Cell<bool>,
    ir: RefCell<Option<String>>, // sección pedida antes de que la página cargue
    recargar: Cell<bool>, // «Reintentar» vuelve a cargar la página en lugar de arrancar el servidor
    caidas: RefCell<Vec<Instant>>,
    olvido: Cell<u32>,
}

impl Ventana {
    pub fn nueva(a: &Rc<App>) -> Rc<Ventana> {
        let (w, h) = medida();
        let v = gtk::Window::builder().application(&a.gtk).title(&a.lugar.nombre).icon_name(crate::casa::ID).default_width(w).default_height(h).css_classes(["dockit"]).build();
        v.set_size_request(480.min(w), 520.min(h));

        // La barra. Los botones son los del sistema: su lado y cuáles hay los decide el escritorio. El ícono no: ya está el logo.
        let orden = gtk::Settings::default().and_then(|s| s.gtk_decoration_layout()).unwrap_or_else(|| ":close".into());
        let orden = orden.split(':').map(|l| l.split(',').filter(|b| matches!(*b, "minimize" | "maximize" | "close")).collect::<Vec<_>>().join(",")).collect::<Vec<_>>().join(":");
        let botones = |lado| gtk::WindowControls::builder().side(lado).decoration_layout(&orden).build();
        let logo = gtk::Box::builder().spacing(8).margin_start(16).build();
        if let Ok(x) = gdk::Texture::from_bytes(&glib::Bytes::from_static(include_bytes!("../../../app/icono-chico.png"))) {
            logo.append(&gtk::Image::builder().paintable(&x).pixel_size(18).build());
        }
        logo.append(&gtk::Label::builder().label(&a.lugar.nombre).css_classes(["nombre"]).build());
        let izq = gtk::Box::new(gtk::Orientation::Horizontal, 0);
        izq.append(&botones(gtk::PackType::Start));
        izq.append(&logo);
        let barra = gtk::CenterBox::builder().css_classes(["barra"]).start_widget(&izq).end_widget(&botones(gtk::PackType::End)).build();
        v.set_titlebar(Some(&gtk::WindowHandle::builder().child(&barra).build()));

        let titulo = gtk::Label::builder().css_classes(["titulo"]).wrap(true).justify(gtk::Justification::Center).build();
        let detalle = gtk::Label::builder().css_classes(["detalle"]).wrap(true).max_width_chars(60).justify(gtk::Justification::Center).build();
        let boton = |clase: &[&str]| gtk::Button::builder().css_classes([&["pastilla"], clase].concat()).visible(false).build();
        let (reintentar, registro, navegador) = (boton(&["primaria"]), boton(&[]), boton(&[]));
        let botones = gtk::Box::builder().spacing(8).halign(gtk::Align::Center).margin_top(20).build();
        for b in [&reintentar, &registro, &navegador] { botones.append(b); }
        let aviso = gtk::Box::builder().orientation(gtk::Orientation::Vertical).spacing(10).valign(gtk::Align::Center).margin_start(24).margin_end(24).css_classes(["aviso"]).build();
        aviso.append(&titulo);
        aviso.append(&detalle);
        aviso.append(&botones);
        let caja = gtk::Stack::new();
        caja.add_named(&aviso, Some("aviso"));
        v.set_child(Some(&caja));

        let y = Rc::new(Ventana { v, caja, logo, titulo, detalle, reintentar, registro, navegador, web: Default::default(), url: Default::default(), cargada: Default::default(), lista: Cell::new(false), ir: Default::default(), recargar: Cell::new(false), caidas: Default::default(), olvido: Cell::new(0) });
        let d: Weak<Ventana> = Rc::downgrade(&y);
        let e = d.clone();
        y.reintentar.connect_clicked(move |_| {
            let Some(y) = e.upgrade() else { return };
            if y.recargar.get() { let u = y.url.borrow().clone(); y.cargar(u); } else if let Some(a) = app() { a.reintentar(); }
        });
        y.registro.connect_clicked(|_| if let Some(a) = app() { abrir(&gio::File::for_path(a.servidor.archivo_registro()).uri()); });
        y.navegador.connect_clicked(|_| if let Some(u) = app().and_then(|a| a.url()) { abrir(&u); });
        // Cerrarla la esconde; se sale desde la bandeja o con el botón derecho en el ícono de la app.
        let e = d.clone();
        y.v.connect_close_request(move |v| {
            v.set_visible(false);
            if let Some(y) = e.upgrade() { y.olvidar(); }
            if let Some(a) = app() { a.escondida(); }
            glib::Propagation::Stop
        });
        let e = d.clone();
        y.v.connect_default_width_notify(move |_| if let Some(y) = e.upgrade() { y.marca(); });
        let e = d;
        y.v.connect_maximized_notify(move |_| if let Some(y) = e.upgrade() { let y = y.clone(); glib::idle_add_local_once(move || y.marca()); });
        y
    }
    // Con la ventana ancha, el logo grande de la página ya está al lado (pc.css: desde 1250).
    fn marca(&self) {
        let w = if self.v.is_maximized() { self.v.width() } else { self.v.default_width() };
        self.logo.set_visible(w < 1250 || !self.lista.get());
    }
    pub fn visible(&self) -> bool { self.v.is_visible() }

    /// Un mensaje en lugar de la página: el servidor está arrancando, o qué le falló.
    pub fn decir(&self, a: &str, b: &str, reintentar: bool, registro: bool) {
        *self.url.borrow_mut() = None;
        self.recargar.set(false);
        self.poner(a, b, reintentar, registro);
    }
    fn poner(&self, a: &str, b: &str, reintentar: bool, registro: bool) {
        *self.cargada.borrow_mut() = None;
        self.lista.set(false);
        self.titulo.set_label(a);
        self.detalle.set_label(b);
        self.detalle.set_visible(!b.is_empty());
        self.reintentar.set_label(t("Reintentar", "Try again"));
        self.registro.set_label(t("Ver el registro", "View the log"));
        self.navegador.set_label(t("Abrir en el navegador", "Open in the browser"));
        self.reintentar.set_visible(reintentar);
        self.registro.set_visible(registro);
        self.navegador.set_visible(reintentar && self.url.borrow().is_some());
        self.caja.set_visible_child_name("aviso");
        self.marca();
    }
    fn fallo(&self, a: &str, b: &str) {
        self.recargar.set(true);
        self.poner(a, b, true, true);
    }
    pub fn cargar(self: &Rc<Self>, u: Option<String>) {
        let Some(u) = u else { return };
        if self.cargada.borrow().as_ref() == Some(&u) { return; }
        *self.url.borrow_mut() = Some(u.clone());
        if !self.v.is_visible() { return; } // escondida no se carga nada: lo hace traer
        if self.web.borrow().is_none() { self.crear(); }
        *self.cargada.borrow_mut() = Some(u.clone());
        if let Some(w) = &*self.web.borrow() { w.load_uri(&u); }
    }
    /// Va a una sección de /pc. Si la página todavía no está, apenas cargue.
    pub fn ir(&self, seccion: &str) {
        *self.ir.borrow_mut() = Some(seccion.to_string());
        self.ir_ya();
    }
    fn ir_ya(&self) {
        if !self.lista.get() { return; }
        let (Some(s), Some(w)) = (self.ir.borrow_mut().take(), self.web.borrow().clone()) else { return };
        w.evaluate_javascript(&format!("location.replace('#{s}')"), None, None, gio::Cancellable::NONE, |_| {});
    }

    fn crear(self: &Rc<Self>) {
        let Some(a) = app() else { return };
        // Los datos de la página (qué novedades se vieron, por ejemplo) y su caché, cada uno en su carpeta.
        let red = webkit6::NetworkSession::new(a.lugar.datos.join("webkit").to_str(), a.lugar.cache.join("webkit").to_str());
        let dev = std::env::var("DOCKIT_DEV").is_ok_and(|v| v == "1");
        let s = webkit6::Settings::builder().enable_developer_extras(dev).enable_back_forward_navigation_gestures(false).build();
        let w = webkit6::WebView::builder().network_session(&red).settings(&s).vexpand(true).hexpand(true).build();
        w.set_background_color(&gdk::RGBA::new(15.0 / 255.0, 15.0 / 255.0, 17.0 / 255.0, 1.0));
        // El menú del clic derecho, solo para copiar y pegar.
        w.connect_context_menu(move |_, m, _| {
            use webkit6::ContextMenuAction as A;
            if dev { return false; }
            for i in m.items() { if !matches!(i.stock_action(), A::Cut | A::Copy | A::Paste | A::Delete | A::SelectAll | A::CopyLinkToClipboard) { m.remove(&i); } }
            m.n_items() == 0
        });
        // Acá solo se ve la página de la PC. Lo demás (el inicio de sesión de Spotify, un enlace) va al navegador.
        let y = Rc::downgrade(self);
        w.connect_decide_policy(move |_, d, tipo| {
            use webkit6::PolicyDecisionType as P;
            if !matches!(tipo, P::NavigationAction | P::NewWindowAction) { return false; }
            let Some(n) = d.downcast_ref::<webkit6::NavigationPolicyDecision>() else { return false };
            let u = n.navigation_action().and_then(|n| n.request()).and_then(|r| r.uri()).unwrap_or_default();
            if tipo == P::NavigationAction && (u == "about:blank" || y.upgrade().is_some_and(|y| y.propia(&u))) { return false; }
            d.ignore();
            abrir(&u);
            true
        });
        w.connect_create(|_, n| {
            if let Some(u) = n.clone().request().and_then(|r| r.uri()) { abrir(&u); }
            None
        });
        let y = Rc::downgrade(self);
        w.connect_load_changed(move |w, e| {
            let Some(y) = y.upgrade() else { return };
            if e != webkit6::LoadEvent::Finished || y.cargada.borrow().is_none() || y.lista.get() { return; }
            y.lista.set(true);
            y.caja.set_visible_child(w);
            y.marca();
            w.grab_focus();
            y.ir_ya();
        });
        let y = Rc::downgrade(self);
        w.connect_load_failed(move |_, _, u, e| {
            let Some(y) = y.upgrade() else { return true };
            // Cancelada: era un enlace que se abrió en el navegador.
            if !e.matches(webkit6::NetworkError::Cancelled) && !e.matches(webkit6::PolicyError::FrameLoadInterruptedByPolicyChange) && y.propia(u) {
                y.fallo(t("No se pudo abrir la página", "Couldn’t open the page"), e.message());
            }
            true
        });
        // Se cayó la página: se carga de nuevo. Si no para de caerse (alguna placa de video), queda el navegador.
        let y = Rc::downgrade(self);
        w.connect_web_process_terminated(move |_, _| {
            let Some(y) = y.upgrade() else { return };
            let n = { let mut c = y.caidas.borrow_mut(); c.push(Instant::now()); c.retain(|x| x.elapsed() < Duration::from_secs(60)); c.len() };
            y.lista.set(false);
            glib::idle_add_local_once(move || {
                y.soltar();
                if n < 3 { let u = y.url.borrow().clone(); y.cargar(u); }
                else { y.fallo(t("No se pudo mostrar la ventana", "Couldn’t show the window"), t("Puede ser la placa de video. Mientras tanto, podés usar el navegador.", "It may be the graphics card. In the meantime, you can use the browser.")); }
            });
        });
        self.caja.add_child(&w);
        *self.web.borrow_mut() = Some(w);
    }
    fn soltar(&self) {
        *self.cargada.borrow_mut() = None;
        self.lista.set(false);
        self.caja.set_visible_child_name("aviso");
        if let Some(w) = self.web.borrow_mut().take() { self.caja.remove(&w); }
    }
    fn olvidar(self: &Rc<Self>) {
        let n = self.olvido.get().wrapping_add(1);
        self.olvido.set(n);
        let y = Rc::downgrade(self);
        glib::timeout_add_local_once(OLVIDAR, move || if let Some(y) = y.upgrade() {
            if y.olvido.get() != n || y.v.is_visible() || y.web.borrow().is_none() { return; }
            y.titulo.set_label("");
            y.detalle.set_label("");
            y.soltar();
        });
    }
    fn propia(&self, u: &str) -> bool {
        let base = |x: &str| x.split(['#', '?']).next().unwrap_or("").to_string();
        self.url.borrow().as_ref().is_some_and(|m| base(m) == base(u))
    }

    pub fn traer(self: &Rc<Self>, ficha: Option<String>) {
        self.olvido.set(self.olvido.get().wrapping_add(1));
        if let Some(f) = ficha { self.v.set_startup_id(&f); }
        self.v.present();
        let u = self.url.borrow().clone();
        self.cargar(u);
    }
    pub fn terminar(&self) {
        self.soltar();
        self.v.destroy();
    }
}
// En una pantalla chica, la ventana se achica hasta entrar.
fn medida() -> (i32, i32) {
    let (mut w, mut h) = (1240, 800);
    if let Some(m) = gdk::Display::default().and_then(|d| d.monitors().item(0)).and_downcast::<gdk::Monitor>() {
        let g = m.geometry();
        w = w.min(g.width() - 24);
        h = h.min(g.height() - 72); // el panel del escritorio
    }
    (w.max(320), h.max(320))
}
// Solo páginas web y el registro propio: nunca otro protocolo.
fn abrir(u: &str) {
    if !(u.starts_with("http://") || u.starts_with("https://") || u.starts_with("file://") && u.ends_with("/dockit.log")) { return; }
    let _ = gio::AppInfo::launch_default_for_uri(u, gdk::Display::default().map(|d| d.app_launch_context()).as_ref());
}
