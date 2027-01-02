// La nota rápida: un papelito que se abre con un atajo desde cualquier programa (Alt + Shift + N, se cambia en /pc, Notas).
// Es de GTK y no la página: se abre al toque y no gasta nada mientras no se usa. Lo escrito lo guarda el servidor.
use crate::casa::{app, en_la_app, t, App};
use crate::cartel;
use gtk::prelude::*;
use gtk::{cairo, gdk, glib};
use serde_json::{json, Value};
use std::cell::{Cell, RefCell};
use std::io::{Read, Write};
use std::rc::Rc;
use std::time::Duration;

// Los de web/nucleo/notas.js: nombre, papel, doblez y tinta.
const COLORES: [(&str, u32, u32, u32); 5] = [("amarillo", 0xffe07a, 0xe0b93f, 0x3d2f00), ("rosa", 0xffb8c9, 0xe58ba2, 0x4a1527), ("celeste", 0xa9d5ff, 0x78aee0, 0x0f3050), ("verde", 0xb2e6b8, 0x81c08a, 0x143d1d), ("violeta", 0xc8bfff, 0x9d92e0, 0x2a2459)];
fn nombre(i: usize) -> &'static str { [t("Amarillo", "Yellow"), t("Rosa", "Pink"), t("Celeste", "Light blue"), t("Verde", "Green"), t("Violeta", "Purple")][i] }
// El papel, de 440 × 392 con la punta de abajo a la derecha doblada, y un margen para la cinta.
const W: f64 = 440.0;
const ALTO: f64 = 392.0;
const DOBLEZ: f64 = 56.0;
const MARGEN: i32 = 20;
const TOPE: i32 = 500;

// Lo que quedó sin pegar, para la próxima vez. El id acompaña al borrador: si se reintenta, no se pega dos veces.
thread_local!(static BORRADOR: RefCell<(String, String, usize)> = RefCell::new((String::new(), nuevo_id(), 0)));
fn nuevo_id() -> String {
    let mut b = [0u8; 8];
    let _ = std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut b));
    b.iter().map(|x| format!("{x:02x}")).collect()
}

pub struct Nota {
    v: gtk::Window,
    papel: gtk::DrawingArea,
    texto: gtk::TextView,
    ayuda: gtk::Label,
    pie: gtk::Label,
    colores: Vec<gtk::Button>,
    estilo: gtk::CssProvider,
    color: Cell<usize>,
    enviando: Cell<bool>,
}

impl Nota {
    pub fn abrir(a: &Rc<App>, ficha: Option<String>) -> Rc<Nota> {
        let (borrador, color) = BORRADOR.with(|b| { let b = b.borrow(); (b.0.clone(), b.2) });
        let v = gtk::Window::builder().application(&a.gtk).title(t("Nota rápida", "Quick note")).icon_name(crate::casa::ID).decorated(false).resizable(false).css_classes(["nota"]).build();
        let papel = gtk::DrawingArea::builder().content_width(W as i32 + 2 * MARGEN).content_height(ALTO as i32 + 2 * MARGEN).build();
        let texto = gtk::TextView::builder().wrap_mode(gtk::WrapMode::WordChar).accepts_tab(false).build();
        texto.update_property(&[gtk::accessible::Property::Label(t("Nota rápida", "Quick note"))]);
        let corre = gtk::ScrolledWindow::builder().hscrollbar_policy(gtk::PolicyType::Never).child(&texto).width_request(380).height_request(226).build();
        let ayuda = gtk::Label::builder().label(t("Anotá algo…", "Write something…")).css_classes(["ayuda"]).can_target(false).build();
        let pie = gtk::Label::builder().css_classes(["pie"]).xalign(0.0).wrap(true).width_request(350).max_width_chars(40).build();
        let lienzo = gtk::Fixed::new();
        let m = MARGEN as f64;
        lienzo.put(&papel, 0.0, 0.0);
        lienzo.put(&corre, m + 30.0, m + 40.0);
        lienzo.put(&ayuda, m + 30.0, m + 40.0);
        let estilo = gtk::CssProvider::new();
        let n = Rc::new(Nota {
            colores: (0..COLORES.len()).map(|i| gtk::Button::builder().css_classes(["color", &format!("c{i}")]).tooltip_text(nombre(i)).build()).collect(),
            v, papel, texto, ayuda, pie, estilo, color: Cell::new(color), enviando: Cell::new(false),
        });
        gtk::style_context_add_provider_for_display(&gtk::prelude::WidgetExt::display(&n.v), &n.estilo, gtk::STYLE_PROVIDER_PRIORITY_APPLICATION + 1);
        for (i, b) in n.colores.iter().enumerate() {
            lienzo.put(b, m + 26.0 + i as f64 * 44.0, m + ALTO - 62.0 - 38.0);
            let q = Rc::downgrade(&n);
            b.connect_clicked(move |_| if let Some(n) = q.upgrade() { n.color.set(i); n.pintar(); n.texto.grab_focus(); });
        }
        let pegar = gtk::Button::builder().label(t("Pegar", "Stick it")).css_classes(["pegar"]).build();
        let q = Rc::downgrade(&n);
        pegar.connect_clicked(move |_| if let Some(n) = q.upgrade() { n.mandar(); });
        let (_, ancho, _, _) = pegar.measure(gtk::Orientation::Horizontal, -1);
        lienzo.put(&pegar, m + W - 26.0 - ancho.max(92) as f64, m + ALTO - 62.0 - 44.0);
        lienzo.put(&n.pie, m + 27.0, m + 344.0);
        // Se corre agarrándola de cualquier parte del papel.
        n.v.set_child(Some(&gtk::WindowHandle::builder().child(&lienzo).build()));

        let q = Rc::downgrade(&n);
        n.papel.set_draw_func(move |_, c, _, _| if let Some(n) = q.upgrade() { let _ = n.dibujar(c); });
        let b = n.texto.buffer();
        b.set_text(&borrador);
        let q = Rc::downgrade(&n);
        b.connect_changed(move |b| {
            let Some(n) = q.upgrade() else { return };
            if b.char_count() > TOPE { let (mut i, mut f) = (b.iter_at_offset(TOPE), b.end_iter()); b.delete(&mut i, &mut f); return; }
            n.ayuda.set_visible(b.char_count() == 0);
            if b.char_count() == 0 { BORRADOR.with(|x| x.borrow_mut().1 = nuevo_id()); } // vacía: lo que siga es otra nota
            n.decir(None);
        });
        n.ayuda.set_visible(borrador.is_empty());
        let k = gtk::EventControllerKey::new();
        k.set_propagation_phase(gtk::PropagationPhase::Capture);
        let q = Rc::downgrade(&n);
        k.connect_key_pressed(move |_, tecla, _, _| {
            let Some(n) = q.upgrade() else { return glib::Propagation::Proceed };
            match tecla {
                gdk::Key::Escape => { n.cerrar(); glib::Propagation::Stop }
                gdk::Key::Return | gdk::Key::KP_Enter if n.texto.has_focus() => {
                    // En una lista, Enter pasa a la tarea que sigue; con la última vacía, la pega.
                    let s = n.escrito();
                    let vacia = s.rsplit('\n').next().is_some_and(|r| r.trim() == "-");
                    if s.trim_start().starts_with('-') && !vacia { if n.texto.buffer().char_count() + 3 <= TOPE { n.texto.buffer().insert_at_cursor("\n- "); } } else { n.mandar(); }
                    glib::Propagation::Stop
                }
                _ => glib::Propagation::Proceed,
            }
        });
        n.v.add_controller(k);
        let q = Rc::downgrade(&n);
        n.v.connect_close_request(move |_| { if let Some(n) = q.upgrade() { n.cerrar(); } glib::Propagation::Stop });
        n.decir(None);
        n.pintar();
        if let Some(f) = ficha { n.v.set_startup_id(&f); }
        n.v.present();
        n.texto.grab_focus();
        b.place_cursor(&b.end_iter());
        n
    }
    fn escrito(&self) -> String { let b = self.texto.buffer(); b.text(&b.start_iter(), &b.end_iter(), false).to_string() }
    /// El atajo con la nota abierta: la trae, o si ya se está escribiendo en ella, la cierra.
    pub fn alternar(&self, ficha: Option<String>) {
        if self.v.is_active() { return self.cerrar(); }
        if let Some(f) = ficha { self.v.set_startup_id(&f); }
        self.v.present();
        self.texto.grab_focus();
    }
    // Lo que no se pegó queda para la próxima.
    fn cerrar(&self) { if !self.enviando.get() { self.terminar(); } }
    pub fn terminar(&self) {
        BORRADOR.with(|b| { let mut b = b.borrow_mut(); b.0 = self.escrito(); b.2 = self.color.get(); });
        gtk::style_context_remove_provider_for_display(&gtk::prelude::WidgetExt::display(&self.v), &self.estilo);
        self.v.destroy();
        glib::idle_add_local_once(|| if let Some(a) = app() { a.nota_cerrada(); });
    }
    // Lo de abajo: cómo se usa, o qué pasó.
    fn decir(&self, problema: Option<&str>) {
        self.pie.set_label(problema.unwrap_or(t("Enter la pega · Esc la cierra · con «-» es una lista", "Enter sticks it · Esc closes · “-” makes a list")));
        if let Some(p) = problema { self.pie.announce(p, gtk::AccessibleAnnouncementPriority::Medium); }
    }
    fn pintar(&self) {
        let (_, papel, _, tinta) = COLORES[self.color.get()];
        let mut s = format!("window.nota, window.nota textview, window.nota textview text, window.nota label, window.nota image {{ color: #{tinta:06x}; caret-color: #{tinta:06x}; }} window.nota button.pegar {{ background: #{tinta:06x}; }} window.nota button.pegar label {{ color: #{papel:06x}; }}");
        for (i, c) in COLORES.iter().enumerate() { s += &format!(" window.nota button.c{i} {{ background: #{:06x}; border-color: #{tinta:06x}; }}", c.1); }
        self.estilo.load_from_string(&s);
        for (i, b) in self.colores.iter().enumerate() {
            let si = i == self.color.get();
            if si { b.add_css_class("si"); b.set_icon_name("object-select-symbolic"); } else { b.remove_css_class("si"); b.set_child(gtk::Widget::NONE); }
            b.update_state(&[gtk::accessible::State::Pressed(if si { gtk::AccessibleTristate::True } else { gtk::AccessibleTristate::False })]);
        }
        self.papel.queue_draw();
    }
    fn dibujar(&self, c: &cairo::Context) -> Result<(), cairo::Error> {
        use std::f64::consts::PI;
        let color = |c: &cairo::Context, x: u32, a: f64| c.set_source_rgba((x >> 16 & 255) as f64 / 255.0, (x >> 8 & 255) as f64 / 255.0, (x & 255) as f64 / 255.0, a);
        let (_, papel, doblez, _) = COLORES[self.color.get()];
        c.translate(MARGEN as f64, MARGEN as f64);
        c.arc(18.0, 18.0, 18.0, PI, 1.5 * PI);
        c.arc(W - 18.0, 18.0, 18.0, 1.5 * PI, 2.0 * PI);
        c.line_to(W, ALTO - DOBLEZ);
        c.line_to(W - DOBLEZ, ALTO);
        c.arc(18.0, ALTO - 18.0, 18.0, 0.5 * PI, PI);
        c.close_path();
        color(c, 0x1b1b1f, 1.0);
        c.set_line_width(6.0);
        c.set_line_join(cairo::LineJoin::Round);
        c.stroke_preserve()?;
        color(c, papel, 1.0);
        c.fill()?;
        c.move_to(W, ALTO - DOBLEZ);
        c.line_to(W - DOBLEZ + 16.0, ALTO - DOBLEZ);
        c.arc_negative(W - DOBLEZ + 16.0, ALTO - DOBLEZ + 16.0, 16.0, 1.5 * PI, PI);
        c.line_to(W - DOBLEZ, ALTO);
        c.close_path();
        color(c, doblez, 1.0);
        c.fill()
    }

    fn mandar(self: &Rc<Self>) {
        let texto = self.escrito();
        if self.enviando.get() { return; }
        if texto.trim_matches([' ', '\t', '\n', '-']).is_empty() { self.texto.grab_focus(); return; }
        let Some(url) = app().and_then(|a| a.url()) else { return self.decir(Some(t("Dockit todavía no está listo. Probá en un momento.", "Dockit isn’t ready yet. Try again in a moment."))) };
        let id = BORRADOR.with(|b| b.borrow().1.clone());
        let datos = json!({ "id": id, "t": texto, "c": COLORES[self.color.get()].0 }).to_string();
        self.enviando.set(true);
        self.texto.set_editable(false); // hasta que conteste no se escribe ni se cierra
        std::thread::spawn(move || {
            let r = pedir(&url, "/api/notas/rapida", &datos);
            en_la_app(move |a| a.nota_enviada(r));
        });
    }
    pub fn enviada(&self, r: Option<Value>) {
        self.enviando.set(false);
        self.texto.set_editable(true);
        match r {
            Some(r) if r.get("ok").is_some() => {
                self.texto.buffer().set_text("");
                self.terminar();
                cartel::hecho(if r["tablet"] == true { t("Pegada en la tablet", "Stuck on the tablet") } else { t("Nota pegada", "Note added") });
            }
            r => {
                let motivo = r.as_ref().and_then(|r| r["reason"].as_str());
                self.decir(Some(motivo.unwrap_or(t("No se pudo pegar. Probá de nuevo.", "Couldn’t add it. Try again."))));
                self.texto.grab_focus();
            }
        }
    }
}
// Lo que contestó el servidor, también si fue un error; None si no contestó. Es siempre el de esta PC.
fn pedir(url: &str, ruta: &str, datos: &str) -> Option<Value> {
    let donde = url.strip_prefix("http://")?.split('/').next()?;
    let mut c = std::net::TcpStream::connect(donde).ok()?;
    c.set_read_timeout(Some(Duration::from_secs(5))).ok()?;
    write!(c, "POST {ruta} HTTP/1.0\r\nHost: {donde}\r\nX-Dockit: 1\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{datos}", datos.len()).ok()?;
    let mut r = String::new();
    c.read_to_string(&mut r).ok()?;
    serde_json::from_str(r.split_once("\r\n\r\n")?.1).ok()
}
