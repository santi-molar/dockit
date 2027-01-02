// Los cartelitos encima de todo: «Control desde la tablet», con Cortar, y «Pegada en la tablet». En Wayland una ventana común no puede ponerse
// encima ni elegir su lugar, pero una de X11 sí, también en GNOME y KDE con Wayland (XWayland). Por eso son otro proceso, que se abre con X11.
//   dockit aviso tablet|celular [x y]    escribe «cortar» al tocar el botón y «lugar x y» al correrlo. Se cierra al cerrarle la entrada.
//   dockit cartel <texto>                se cierra solo a los 4 s.
use crate::casa::t;
use gtk::prelude::*;
use gtk::{gdk, glib};
use std::cell::Cell;
use std::io::{BufRead, BufReader, Read};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::rc::Rc;
use std::sync::Mutex;
use x11rb::connection::Connection;
use x11rb::protocol::xproto::*;

static LUGAR: Mutex<Option<(String, String)>> = Mutex::new(None); // a donde se corrió, hasta cerrar Dockit

fn propio(args: &[&str]) -> Option<Command> {
    let mut c = Command::new(std::env::current_exe().ok()?);
    c.args(args).env("DOCKIT_IDIOMA", t("es", "en"));
    if std::env::var_os("DISPLAY").is_some() { c.env("GDK_BACKEND", "x11"); }
    Some(c)
}
pub fn hecho(texto: &str) {
    if let Some(mut h) = propio(&["cartel", texto]).and_then(|mut c| c.stdin(Stdio::null()).spawn().ok()) { std::thread::spawn(move || h.wait()); }
}
/// El aviso del control remoto. Se cierra al soltarlo.
pub struct Aviso { _entrada: Option<ChildStdin> }
impl Aviso {
    /// fin: terminó, porque se lo soltó o porque se cayó.
    pub fn abrir(equipo: &str, cortar: impl Fn() + Send + 'static, fin: impl FnOnce() + Send + 'static) -> Option<Aviso> {
        let l = LUGAR.lock().unwrap().clone();
        let mut a = vec!["aviso", if equipo == "celular" { "celular" } else { "tablet" }];
        if let Some((x, y)) = &l { a.extend([x.as_str(), y.as_str()]); }
        let mut h: Child = propio(&a)?.stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().ok()?;
        let (entrada, sale) = (h.stdin.take(), h.stdout.take()?);
        std::thread::spawn(move || {
            for l in BufReader::new(sale).lines().map_while(Result::ok) {
                if l == "cortar" { cortar(); }
                else if let Some((x, y)) = l.strip_prefix("lugar ").and_then(|l| l.split_once(' ')) { *LUGAR.lock().unwrap() = Some((x.into(), y.into())); }
            }
            let _ = h.wait();
            fin();
        });
        Some(Aviso { _entrada: entrada })
    }
}

// ---------- El otro proceso ----------
pub fn correr(args: &[String]) -> i32 {
    if let Ok(i) = std::env::var("DOCKIT_IDIOMA") { std::env::set_var("LC_ALL", if i == "es" { "es_AR.UTF-8" } else { "C.UTF-8" }); }
    if gtk::init().is_err() { return 1; }
    crate::ventana::estilos();
    let lazo = glib::MainLoop::new(None, false);
    let v = gtk::Window::builder().decorated(false).resizable(false).focusable(false).can_focus(false).css_classes(["cartel"]).title("Dockit").build();
    if args[0] == "cartel" {
        let caja = gtk::Box::builder().spacing(14).css_classes(["hecho"]).build();
        caja.append(&gtk::Image::builder().icon_name("object-select-symbolic").pixel_size(22).css_classes(["tilde"]).valign(gtk::Align::Center).build());
        caja.append(&gtk::Label::new(args.get(1).map(String::as_str)));
        v.set_child(Some(&caja));
        poner(&v, |a, w, h| (a.0 + a.2 - w - 24, a.1 + a.3 - h - 22));
        let l = lazo.clone();
        glib::timeout_add_seconds_local_once(4, move || l.quit());
    } else {
        let caja = gtk::Box::builder().spacing(9).css_classes(["aviso"]).build();
        caja.append(&gtk::Box::builder().css_classes(["punto"]).valign(gtk::Align::Center).build());
        caja.append(&gtk::Label::builder().label(if args.get(1).is_some_and(|e| e == "celular") { t("Control desde el celular", "Controlled from the phone") } else { t("Control desde la tablet", "Controlled from the tablet") }).margin_end(4).build());
        let b = gtk::Button::builder().label(t("Cortar", "Stop")).focusable(false).build();
        b.connect_clicked(|_| println!("cortar"));
        caja.append(&b);
        v.set_child(Some(&caja));
        let guardado = args.get(2).and_then(|x| x.parse().ok()).zip(args.get(3).and_then(|y| y.parse().ok()));
        if let Some(x) = poner(&v, move |a, w, h| guardado.map(|(x, y): (i32, i32)| entero(a, x, y, w, h)).unwrap_or((a.0 + a.2 - w - 12, a.1 + 12))) { arrastrar(&caja, x); }
        let l = lazo.clone();
        let (s, r) = async_channel::bounded::<()>(1);
        std::thread::spawn(move || { let _ = std::io::stdin().read_to_end(&mut Vec::new()); let _ = s.send_blocking(()); });
        glib::spawn_future_local(async move { let _ = r.recv().await; l.quit(); });
    }
    v.present();
    lazo.run();
    0
}
type Area = (i32, i32, i32, i32);
// Siempre a la vista: si queda afuera, no hay cómo cortar.
fn entero(a: Area, x: i32, y: i32, w: i32, h: i32) -> (i32, i32) { (x.clamp(a.0, (a.0 + a.2 - w).max(a.0)), y.clamp(a.1, (a.1 + a.3 - h).max(a.1))) }

struct Suelta { c: x11rb::rust_connection::RustConnection, raiz: Window, id: Window }
impl Suelta {
    fn mover(&self, x: i32, y: i32) { let _ = self.c.configure_window(self.id, &ConfigureWindowAux::new().x(x).y(y).stack_mode(StackMode::ABOVE)); let _ = self.c.flush(); }
    fn puntero(&self) -> Option<(i32, i32)> { let p = self.c.query_pointer(self.raiz).ok()?.reply().ok()?; Some((p.root_x as i32, p.root_y as i32)) }
    fn medida(&self) -> Option<Area> { let g = self.c.get_geometry(self.id).ok()?.reply().ok()?; Some((g.x as i32, g.y as i32, g.width as i32, g.height as i32)) }
    // El monitor principal, sin el panel del escritorio si se sabe cuál es.
    fn area(&self) -> Area {
        let mon = gdk::Display::default().and_then(|d| d.monitors().item(0)).and_downcast::<gdk::Monitor>().map(|m| { let (g, e) = (m.geometry(), m.scale_factor()); (g.x() * e, g.y() * e, g.width() * e, g.height() * e) }).unwrap_or((0, 0, 1280, 720));
        let w = (|| { let a = self.c.intern_atom(false, b"_NET_WORKAREA").ok()?.reply().ok()?.atom; let v: Vec<u32> = self.c.get_property(false, self.raiz, a, AtomEnum::CARDINAL, 0, 4).ok()?.reply().ok()?.value32()?.collect(); (v.len() == 4).then(|| (v[0] as i32, v[1] as i32, v[2] as i32, v[3] as i32)) })();
        let Some(w) = w else { return mon };
        let (x, y) = (mon.0.max(w.0), mon.1.max(w.1));
        let (x2, y2) = ((mon.0 + mon.2).min(w.0 + w.2), (mon.1 + mon.3).min(w.1 + w.3));
        if x2 - x > 300 && y2 - y > 200 { (x, y, x2 - x, y2 - y) } else { mon }
    }
}
// Antes de mostrarla se la saca del manejo del escritorio: queda encima, donde se le diga y sin tomar el foco. Sin X11, es una ventana común.
fn poner(v: &gtk::Window, donde: impl Fn(Area, i32, i32) -> (i32, i32) + 'static) -> Option<Rc<Suelta>> {
    gtk::prelude::WidgetExt::realize(v);
    let id = v.surface()?.downcast::<gdk4_x11::X11Surface>().ok()?.xid() as u32;
    let (c, n) = x11rb::connect(None).ok()?;
    let raiz = c.setup().roots[n].root;
    c.change_window_attributes(id, &ChangeWindowAttributesAux::new().override_redirect(1)).ok()?.check().ok()?;
    let s = Rc::new(Suelta { c, raiz, id });
    // El tamaño se sabe recién al mostrarla.
    let q = s.clone();
    let donde = Rc::new(donde);
    v.connect_map(move |_| {
        for ms in [0, 60, 250] {
            let (q, donde) = (q.clone(), donde.clone());
            glib::timeout_add_local_once(std::time::Duration::from_millis(ms), move || if let Some(m) = q.medida() { let (x, y) = donde(q.area(), m.2, m.3); q.mover(x, y); });
        }
    });
    Some(s)
}
fn arrastrar(caja: &gtk::Box, s: Rc<Suelta>) {
    let g = gtk::GestureDrag::new();
    let desde: Rc<Cell<Option<(i32, i32)>>> = Default::default();
    let (d, q) = (desde.clone(), s.clone());
    g.connect_drag_begin(move |_, _, _| d.set(q.puntero().zip(q.medida()).map(|(p, m)| (p.0 - m.0, p.1 - m.1))));
    let (d, q) = (desde.clone(), s.clone());
    g.connect_drag_update(move |_, _, _| {
        if let (Some(o), Some(p), Some(m)) = (d.get(), q.puntero(), q.medida()) { let (x, y) = entero(q.area(), p.0 - o.0, p.1 - o.1, m.2, m.3); q.mover(x, y); }
    });
    g.connect_drag_end(move |_, _, _| { desde.set(None); if let Some(m) = s.medida() { println!("lugar {} {}", m.0, m.1); } });
    caja.add_controller(g);
}
