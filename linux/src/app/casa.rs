// La app: qué está pasando con el servidor y a quién hay que contárselo (ventana, bandeja, nota rápida, pantallas).
use crate::{atajo::Atajo, bandeja, cartel, nota::Nota, pantallas::Pantallas, servidor::Servidor, ventana::Ventana};
use gtk::prelude::*;
use gtk::{gio, glib};
use serde_json::{json, Value};
use std::cell::{Cell, RefCell};
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant};

pub const ID: &str = "app.dockit.Dockit";

// ---------- Textos ----------
// Los dos idiomas van juntos en cada texto. El que se usa lo dice el servidor; hasta entonces, el del sistema.
static INGLES: OnceLock<AtomicBool> = OnceLock::new();
fn ingles() -> &'static AtomicBool {
    INGLES.get_or_init(|| {
        let v = ["LC_ALL", "LC_MESSAGES", "LANG"].iter().find_map(|k| std::env::var(k).ok().filter(|v| !v.is_empty())).unwrap_or_default();
        AtomicBool::new(!v.starts_with("es"))
    })
}
pub fn t<'a>(es: &'a str, en: &'a str) -> &'a str { if ingles().load(Ordering::Relaxed) { en } else { es } }

// ---------- Dónde está cada cosa ----------
#[derive(Clone)]
pub struct Lugar { pub raiz: PathBuf, pub datos: PathBuf, pub cache: PathBuf, pub nombre: String, aparte: bool }
impl Lugar {
    // La carpeta del programa es la del ejecutable (instalado) o una de más arriba (desarrollo: linux/target/release).
    pub fn buscar() -> Option<Lugar> {
        let exe = std::env::current_exe().ok()?.canonicalize().ok()?;
        let es = |d: &Path| d.join("producto.json").is_file() && d.join("server/index.js").is_file();
        let raiz = std::env::var_os("DOCKIT_RAIZ").map(PathBuf::from).filter(|d| es(d)).or_else(|| exe.ancestors().skip(1).take(5).find(|d| es(d)).map(Path::to_path_buf))?;
        let p: Value = std::fs::read_to_string(raiz.join("producto.json")).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
        let nombre = p["nombre"].as_str().unwrap_or("Dockit").to_string();
        let carpeta = p["carpetaDatos"].as_str().unwrap_or("Dockit").to_lowercase();
        // Los datos, donde los guarda el servidor (server/plataforma/linux.js).
        let aparte = std::env::var_os("DOCKIT_DATA_DIR").filter(|d| !d.is_empty()).map(PathBuf::from);
        Some(Lugar {
            raiz, nombre, aparte: aparte.is_some(),
            datos: aparte.clone().unwrap_or_else(|| glib::user_data_dir().join(&carpeta)),
            cache: aparte.map(|d| d.join("cache")).unwrap_or_else(|| glib::user_cache_dir().join(&carpeta)),
        })
    }
    pub fn id(&self) -> String {
        if !self.aparte { return ID.into(); }
        let h = self.datos.to_string_lossy().bytes().fold(0xcbf29ce484222325u64, |h, b| (h ^ b as u64).wrapping_mul(0x100000001b3));
        format!("{ID}.d{h:x}")
    }
    /// true la primera vez: deja la marca en los datos.
    fn una_vez(&self, marca: &str, valor: &str) -> bool {
        let f = self.datos.join(marca);
        if std::fs::read_to_string(&f).is_ok_and(|v| v == valor) { return false; }
        let _ = std::fs::create_dir_all(&self.datos);
        std::fs::write(f, valor).is_ok()
    }
}

// ---------- La app, desde cualquier hilo ----------
thread_local!(static APP: RefCell<Option<Rc<App>>> = const { RefCell::new(None) });
pub fn app() -> Option<Rc<App>> { APP.with(|a| a.borrow().clone()) }
pub fn en_la_app(f: impl FnOnce(&Rc<App>) + Send + 'static) { glib::idle_add_once(move || if let Some(a) = app() { f(&a) }); }

#[derive(Clone, Copy, PartialEq)]
pub enum Estado { Arrancando, Listo, Puerto, SinEscuchar, SinNode, Caido }
impl Estado { fn bien(self) -> bool { matches!(self, Estado::Listo | Estado::Arrancando) } }

pub struct App {
    pub gtk: gtk::Application,
    pub lugar: Lugar,
    pub servidor: Arc<Servidor>,
    pub estado: Cell<Estado>,
    url: RefCell<Option<String>>,
    puerto: RefCell<String>,
    nueva: RefCell<Option<(String, bool)>>, // la versión que hay, y si la instala Dockit (la de AUR, no)
    ventana: RefCell<Option<Rc<Ventana>>>,
    nota: RefCell<Option<Rc<Nota>>>,
    bandeja: bandeja::Bandeja,
    pantallas: RefCell<Option<Rc<Pantallas>>>,
    atajo: Atajo,
    control: RefCell<Option<(u32, Option<cartel::Aviso>)>>, // mientras un dispositivo maneja la PC
    caidas: RefCell<Vec<Instant>>,
    saliendo: Cell<bool>,
    _vive: gio::ApplicationHoldGuard, // sin ventanas a la vista, sigue
}

impl App {
    pub fn abrir(gtk: &gtk::Application, lugar: &Lugar) -> Rc<App> {
        crate::ventana::estilos();
        let a = Rc::new(App {
            gtk: gtk.clone(), lugar: lugar.clone(), servidor: Servidor::nuevo(lugar), estado: Cell::new(Estado::Arrancando), url: Default::default(), puerto: Default::default(), nueva: Default::default(),
            ventana: Default::default(), nota: Default::default(), bandeja: bandeja::Bandeja::nueva(&lugar.nombre), pantallas: Default::default(), atajo: Atajo::nuevo(), control: Default::default(),
            caidas: Default::default(), saliendo: Cell::new(false), _vive: gtk.hold(),
        });
        APP.with(|x| *x.borrow_mut() = Some(a.clone()));
        // Lo que se toca en una notificación. «app.activate» no sirve: el portal lo entiende de otra manera según el escritorio.
        for (n, seccion) in [("abrir", None), ("general", Some("general"))] {
            let e = gio::SimpleAction::new(n, None);
            e.connect_activate(move |_, _| if let Some(a) = app() { a.mostrar(seccion) });
            gtk.add_action(&e);
        }
        let cortar = gio::SimpleAction::new("cortar", None);
        cortar.connect_activate(|_, _| if let Some(a) = app() { a.cortar_control() });
        gtk.add_action(&cortar);
        for s in [libc::SIGTERM, libc::SIGINT, libc::SIGHUP] {
            glib_unix::unix_signal_add_local(s, || { if let Some(a) = app() { a.salir(); } glib::ControlFlow::Break });
        }
        *a.pantallas.borrow_mut() = Pantallas::vigilar();
        a.arrancar();
        a
    }

    // ---------- Servidor ----------
    fn arrancar(self: &Rc<Self>) {
        if self.saliendo.get() { return; }
        self.estado.set(Estado::Arrancando);
        *self.url.borrow_mut() = None;
        if !self.servidor.iniciar() {
            self.estado.set(Estado::SinNode);
            self.avisar();
        }
        self.reflejar();
    }
    pub fn recibir(self: &Rc<Self>, m: Value) {
        if self.saliendo.get() { return; }
        let hay = |k: &str| m.get(k);
        if let Some(v) = hay("idioma") { ingles().store(v != "es", Ordering::Relaxed); }
        if let Some(v) = hay("error") {
            self.estado.set(if v == "puerto" { Estado::Puerto } else { Estado::SinEscuchar });
            *self.puerto.borrow_mut() = m["puerto"].to_string().trim_matches('"').to_string();
        }
        if let Some(v) = hay("url") {
            *self.url.borrow_mut() = v.as_str().map(str::to_string);
            self.estado.set(Estado::Listo);
            if let Some(p) = &*self.pantallas.borrow() { p.volvio(); }
        }
        if hay("pantalla").is_some() { if let Some(p) = &*self.pantallas.borrow() { p.lista(); } }
        if let Some(v) = hay("atajo") { self.poner_atajo(v); }
        if let Some(v) = hay("control") { self.mostrar_control(v.as_str()); }
        if let Some(v) = hay("nueva").and_then(Value::as_str) {
            let manual = m["manual"] == true;
            *self.nueva.borrow_mut() = Some((v.to_string(), !manual));
            if self.lugar.una_vez("aviso-version", v) && !self.a_la_vista() {
                self.notificar("version", &format!("{}{}", t("Hay una versión nueva de ", "There’s a new version of "), self.lugar.nombre), &if manual { t("La {} se instala con el gestor de paquetes de tu sistema.", "Install {} with your system’s package manager.") } else { t("Tocá acá para actualizar a la {}.", "Click here to update to {}.") }.replace("{}", v), "app.general");
            }
        }
        if let Some(v) = hay("instalar").and_then(Value::as_str) { self.instalar(v); }
        self.reflejar();
    }
    pub fn decir(&self, v: Value) { self.servidor.decir(&v); }
    /// El servidor terminó sin que se lo pidieran. Se levanta de nuevo, cada vez más espaciado; a la quinta en 2 minutos se deja y se avisa.
    pub fn termino(self: &Rc<Self>) {
        if self.saliendo.get() { return; }
        self.mostrar_control(None);
        if !self.estado.get().bien() { return self.avisar(); }
        let mut c = self.caidas.borrow_mut();
        c.push(Instant::now());
        c.retain(|x| x.elapsed() < Duration::from_secs(120));
        let n = c.len() as u32;
        drop(c);
        if n >= 5 {
            self.estado.set(Estado::Caido);
            self.reflejar();
            return self.avisar();
        }
        self.estado.set(Estado::Arrancando);
        *self.url.borrow_mut() = None;
        self.reflejar();
        glib::timeout_add_local_once(Duration::from_secs((n * n) as u64), || if let Some(a) = app() { if a.estado.get() == Estado::Arrancando { a.arrancar(); } });
    }
    pub fn reintentar(self: &Rc<Self>) {
        self.caidas.borrow_mut().clear();
        self.arrancar();
    }
    pub fn url(&self) -> Option<String> { self.url.borrow().clone() }

    // ---------- Contarlo ----------
    fn a_la_vista(&self) -> bool { self.ventana.borrow().as_ref().is_some_and(|v| v.visible()) }
    pub fn notificar(&self, id: &str, titulo: &str, cuerpo: &str, accion: &str) {
        let n = gio::Notification::new(titulo);
        n.set_body(Some(cuerpo));
        n.set_default_action(accion);
        self.gtk.send_notification(Some(id), &n);
    }
    // Con la ventana cerrada, un problema se ve en una notificación.
    fn avisar(&self) {
        if self.a_la_vista() { return; }
        let (a, b) = self.problema();
        self.notificar("problema", &a, &b, "app.abrir");
    }
    fn problema(&self) -> (String, String) {
        let p = self.puerto.borrow();
        let (a, b) = match self.estado.get() {
            Estado::Puerto => (t("El puerto {} está ocupado", "Port {} is in use"), t("Lo está usando otro programa, o hay otro Dockit abierto. Cerralo y reintentá.", "Another program is using it, or another Dockit is open. Close it and try again.")),
            Estado::SinEscuchar => (t("Dockit no pudo arrancar", "Dockit couldn’t start"), t("No pudo abrir la conexión en el puerto {}. El registro dice por qué.", "It couldn’t open the connection on port {}. The log says why.")),
            Estado::SinNode => (t("Falta Node.js", "Node.js is missing"), t("Volvé a instalar Dockit o instalá Node 18 o más nuevo.", "Reinstall Dockit or install Node 18 or newer.")),
            _ => (t("Dockit no pudo arrancar", "Dockit couldn’t start"), t("Se cerró varias veces seguidas. El registro dice por qué.", "It closed several times in a row. The log says why.")),
        };
        (a.replace("{}", &p), b.replace("{}", &p))
    }
    fn reflejar(&self) {
        self.bandeja.mostrar(self.estado.get(), self.nueva.borrow().clone(), self.control.borrow().is_some());
        let v = self.ventana.borrow();
        let Some(v) = &*v else { return };
        match self.estado.get() {
            Estado::Listo => v.cargar(self.url()),
            Estado::Arrancando => v.decir(t("Arrancando…", "Starting…"), "", false, false),
            e => {
                let (a, b) = self.problema();
                v.decir(&a, &b, true, matches!(e, Estado::Caido | Estado::SinEscuchar));
            }
        }
    }

    // ---------- Ventana ----------
    /// seccion: la de /pc que tiene que quedar a la vista, o None para dejar la que estaba.
    pub fn mostrar(self: &Rc<Self>, seccion: Option<&str>) { self.mostrar_con(seccion, None) }
    /// ficha: el permiso de Wayland para pasar al frente, que da quien recibió el clic.
    pub fn mostrar_con(self: &Rc<Self>, seccion: Option<&str>, ficha: Option<String>) {
        if self.saliendo.get() { return; }
        if self.ventana.borrow().is_none() {
            *self.ventana.borrow_mut() = Some(Ventana::nueva(self));
            self.reflejar();
        }
        let v = self.ventana.borrow().clone().unwrap();
        if let Some(s) = seccion { v.ir(s); }
        v.traer(ficha);
    }
    /// Se cerró la ventana: la primera vez, avisa que Dockit sigue.
    pub fn escondida(&self) {
        if !self.lugar.una_vez("aviso-bandeja", "") { return; }
        let d = if bandeja::hay() { t("Queda en la bandeja, al lado del reloj, para que tus dispositivos sigan conectados.", "It stays in the tray, next to the clock, so your devices stay connected.") }
            else { t("Sigue abierto para que tus dispositivos no se desconecten. Para volver a verlo, abrilo desde tus aplicaciones.", "It stays open so your devices don’t disconnect. To see it again, open it from your apps.") };
        self.notificar("bandeja", &format!("{}{}", self.lugar.nombre, t(" sigue funcionando", " is still running")), d, "app.abrir");
    }

    // ---------- Nota rápida, atajo y control remoto ----------
    pub fn abrir_nota(self: &Rc<Self>) { self.abrir_nota_con(None) }
    pub fn abrir_nota_con(self: &Rc<Self>, ficha: Option<String>) {
        if self.saliendo.get() { return; }
        let hay = self.nota.borrow().clone();
        match hay {
            Some(n) => n.alternar(ficha),
            None => *self.nota.borrow_mut() = Some(Nota::abrir(self, ficha)),
        }
    }
    pub fn nota_cerrada(&self) { *self.nota.borrow_mut() = None; }
    pub fn nota_enviada(&self, r: Option<Value>) {
        let n = self.nota.borrow().clone();
        if let Some(n) = n { n.enviada(r); }
    }
    // { n, mods, tecla }, o { n } para dejar de escuchar. Contesta si el sistema lo dio.
    fn poner_atajo(&self, a: &Value) {
        let Some(n) = a["n"].as_i64() else { return };
        let s = self.servidor.clone();
        self.atajo.poner(a["mods"].as_u64().unwrap_or(0) as u32, a["tecla"].as_u64().unwrap_or(0) as u32, move |r| s.decir(&json!({ "atajo": n, "bien": r == Some(true), "hay": r.is_some() })));
    }
    // Qué dispositivo está manejando la PC, o None (modules/control).
    fn mostrar_control(&self, equipo: Option<&str>) {
        *self.control.borrow_mut() = None; // al soltarlo se cierra
        self.gtk.withdraw_notification("control");
        let Some(e) = equipo else { return };
        thread_local!(static N: Cell<u32> = const { Cell::new(0) });
        let n = N.get() + 1;
        N.set(n);
        let a = cartel::Aviso::abrir(e, || en_la_app(|a| a.cortar_control()), move || en_la_app(move |a| a.sin_cartel(n)));
        let hay = a.is_some();
        *self.control.borrow_mut() = Some((n, a));
        if !hay { self.sin_cartel(n); }
    }
    // El control remoto siempre tiene que poder cortarse desde la PC: sin el cartel, en una notificación; si tampoco hay, se corta.
    fn sin_cartel(&self, n: u32) {
        if self.saliendo.get() || self.control.borrow().as_ref().is_none_or(|c| c.0 != n) { return; }
        if !bandeja::esta("org.freedesktop.Notifications") { return self.cortar_control(); }
        let a = gio::Notification::new(t("Un dispositivo está controlando la PC", "A device is controlling the PC"));
        a.set_priority(gio::NotificationPriority::Urgent);
        a.set_default_action("app.abrir");
        a.add_button(t("Cortar", "Stop"), "app.cortar");
        self.gtk.send_notification(Some("control"), &a);
    }
    pub fn cortar_control(&self) { self.decir(json!({ "control": "cortar" })); }

    // Del servidor llega solo la versión: la ruta se arma acá (linux/paquetes/actualizar.sh). Lo instala el sistema, que pide la contraseña.
    fn instalar(&self, version: &str) {
        let p: Vec<&str> = version.split('.').collect();
        if p.len() != 3 || !p.iter().all(|x| !x.is_empty() && x.len() < 6 && x.bytes().all(|b| b.is_ascii_digit())) { return; }
        let script = self.lugar.raiz.join("actualizar.sh"); // de linux/paquetes
        let h = std::process::Command::new("sh").arg(script).arg(self.lugar.datos.join("actualizacion")).arg(version).arg(if self.a_la_vista() { "1" } else { "0" })
            .stdin(std::process::Stdio::null()).spawn();
        // Si salió bien, el script ya cerró esta app. 2: la persona canceló el pedido de contraseña. 3: no hubo cómo pedirla.
        std::thread::spawn(move || {
            let r = h.and_then(|mut h| h.wait()).ok().and_then(|r| r.code());
            if r != Some(0) { en_la_app(move |a| a.decir(json!({ "instalacion": match r { Some(2) => "cancelada", Some(3) => "sinpermiso", _ => "fallo" } }))); }
        });
    }

    pub fn salir(self: &Rc<Self>) {
        if self.saliendo.replace(true) { return; }
        self.atajo.cerrar();
        *self.control.borrow_mut() = None;
        if let Some(n) = self.nota.borrow_mut().take() { n.terminar(); }
        if let Some(v) = self.ventana.borrow_mut().take() { v.terminar(); }
        self.bandeja.cerrar();
        self.servidor.cerrar();
        APP.with(|x| *x.borrow_mut() = None);
        self.gtk.quit();
    }
}
