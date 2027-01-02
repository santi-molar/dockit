// dockit: la app de la PC. Ícono en la bandeja y ventana con la página de la PC (/pc). Arranca el servidor (Node), lo vuelve a levantar si se cae
// y lo cierra al salir. Es app/Dockit.cs para Linux.
//   dockit              abre la ventana (si ya está corriendo, trae la que hay)
//   dockit --bandeja    arranca sin ventana, para el inicio con la sesión
//   dockit --nota       abre la nota rápida, para asignarle un atajo donde el sistema no deja que lo escuche Dockit
//   dockit --salir      cierra la que está corriendo
//   dockit cartel|aviso cartelitos encima de todo (cartel.rs); los abre la propia app
mod atajo;
mod cartel;
mod casa;
mod nota;
mod pantallas;
mod servidor;
mod ventana;
mod bandeja;

use casa::App;
use gtk::gio;
use gtk::prelude::*;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if matches!(args.get(1).map(String::as_str), Some("cartel" | "aviso")) { std::process::exit(cartel::correr(&args[1..])); }
    if args.iter().any(|a| a == "--version") { return println!("{}", env!("DOCKIT_V")); }
    let Some(lugar) = casa::Lugar::buscar() else {
        eprintln!("{}", casa::t("Faltan archivos de Dockit. Volvé a instalarlo.", "Some Dockit files are missing. Please reinstall it."));
        std::process::exit(1);
    };
    // Con la placa de NVIDIA y su controlador, WebKit suele mostrar la ventana en blanco si no se le saca esto.
    if std::path::Path::new("/proc/driver/nvidia/version").exists() && std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }
    gtk::glib::set_prgname(Some(casa::ID));
    gtk::glib::set_application_name(&lugar.nombre);
    // Una sola por usuario y por carpeta de datos: la segunda le pasa lo que le pidieron a la primera y termina.
    let gtk = gtk::Application::builder().application_id(lugar.id()).flags(gio::ApplicationFlags::HANDLES_COMMAND_LINE).build();
    gtk.connect_command_line(move |g, c| {
        let l: Vec<String> = c.arguments().iter().map(|a| a.to_string_lossy().into_owned()).collect();
        let tiene = |x: &str| l.iter().any(|a| a == x);
        let habia = casa::app();
        if tiene("--salir") {
            match habia { Some(a) => a.salir(), None => g.quit() }
            return 0.into();
        }
        let nueva = habia.is_none();
        let a = habia.unwrap_or_else(|| App::abrir(g, &lugar));
        if tiene("--nota") { a.abrir_nota(); }
        else if !(nueva && tiene("--bandeja")) { a.mostrar(tiene("--general").then_some("general")); }
        0.into()
    });
    gtk.connect_shutdown(|_| { if let Some(a) = casa::app() { a.salir(); } });
    let r: i32 = gtk.run().into();
    // Se la pidió a una que justo se estaba cerrando: se abre de nuevo, una sola vez.
    if r != 0 && gtk.is_remote() && std::env::var_os("DOCKIT_OTRA_VEZ").is_none() {
        std::thread::sleep(std::time::Duration::from_millis(700));
        if let Ok(e) = std::env::current_exe() {
            use std::os::unix::process::CommandExt;
            let _ = std::process::Command::new(e).args(&args[1..]).env("DOCKIT_OTRA_VEZ", "1").exec();
        }
    }
    std::process::exit(r);
}
