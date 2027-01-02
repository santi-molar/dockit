// El mouse y el teclado de la PC desde el control remoto: las mismas órdenes que server/modules/control/ayudante.cs, una por línea.
// Contesta «listo» cuando ya puede; antes, «espera» si el escritorio le está preguntando a la persona. «negado»: dijo que no. «cortado»: lo cortó
// desde el escritorio. El camino depende de la sesión: X11, el portal (GNOME, KDE) o los protocolos de wlroots (Sway, Hyprland).
mod pegar;
mod portal;
mod teclas;
mod wlr;
mod x11;

use std::io::{BufRead, Write};
use std::path::PathBuf;

pub enum Mal { Negado, No(String) }
impl<E: std::error::Error> From<E> for Mal { fn from(e: E) -> Self { Mal::No(e.to_string()) } }
pub type R<T = ()> = Result<T, Mal>;

pub trait Salida {
    fn mover(&mut self, dx: i32, dy: i32) -> R;
    /// Botón de evdev: 0x110, izquierdo; 0x111, derecho.
    fn boton(&mut self, boton: u32, abajo: bool) -> R;
    /// 120 es un paso; positivo, hacia arriba.
    fn rueda(&mut self, n: i32) -> R;
    /// Teclas juntas, por su código virtual de Windows: se aprietan en orden y se sueltan al revés.
    fn teclas(&mut self, vk: &[u32]) -> R;
    fn texto(&mut self, s: &str) -> R;
}
pub fn decir(s: &str) { let mut o = std::io::stdout().lock(); let _ = writeln!(o, "{s}").and_then(|_| o.flush()); }

fn abrir(datos: Option<&String>) -> R<Box<dyn Salida>> {
    let hay = |k: &str| std::env::var_os(k).is_some_and(|v| !v.is_empty());
    if hay("WAYLAND_DISPLAY") && !std::env::var("XDG_SESSION_TYPE").is_ok_and(|s| s == "x11") {
        if let Some(p) = portal::Escritorio::abrir(datos.map(|d| PathBuf::from(d).join("control-permiso")))? { return Ok(Box::new(p)); }
        return match wlr::Wlr::abrir()? { Some(w) => Ok(Box::new(w)), None => Err(Mal::No("este escritorio no deja manejar el mouse y el teclado".into())) };
    }
    if hay("DISPLAY") { return Ok(Box::new(x11::X11::abrir()?)); }
    Err(Mal::No("no hay ninguna sesión gráfica".into()))
}
fn terminar(e: Mal) -> i32 {
    match e { Mal::Negado => { decir("negado"); 3 } Mal::No(s) => { eprintln!("{s}"); 1 } }
}

/// control <carpeta de datos>: queda abierto hasta que se cierra la entrada.
pub fn correr(args: &[String]) -> i32 {
    // Si se cierra la entrada mientras se le pregunta a la persona, ya no hace falta: al terminar, el escritorio saca su cartel.
    let ya = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let y = ya.clone();
    std::thread::spawn(move || while !y.load(std::sync::atomic::Ordering::Relaxed) { if cerrada(500) { std::process::exit(0); } });
    let r = abrir(args.first());
    ya.store(true, std::sync::atomic::Ordering::Relaxed);
    let mut s = match r { Ok(s) => s, Err(e) => return terminar(e) };
    decir("listo");
    let mut puestos = [false, false]; // izquierdo y derecho
    let mut r = Ok(());
    for l in std::io::stdin().lock().lines().map_while(Result::ok) {
        let p: Vec<&str> = l.split(' ').collect();
        let n = |i: usize| p.get(i).and_then(|x| x.parse::<i32>().ok());
        r = match (p[0], p.len()) {
            ("m", 3) => match (n(1), n(2)) { (Some(a), Some(b)) => s.mover(a, b), _ => Ok(()) },
            ("r", 2) => n(1).map_or(Ok(()), |a| s.rueda(a)),
            ("b", 3) => boton(&mut *s, &mut puestos, (p[1] == "d") as usize, p[2] == "1"),
            ("t", 2..=6) => match p[1..].iter().map(|x| x.parse().ok().filter(|c| (1..255).contains(c))).collect::<Option<Vec<u32>>>() { Some(v) => s.teclas(&v), None => Ok(()) },
            ("u", 2) => utf16(p[1]).map_or(Ok(()), |t| s.texto(&t)),
            ("x", 1) => soltar(&mut *s, &mut puestos),
            _ => Ok(()),
        };
        if r.is_err() { break; }
    }
    let _ = soltar(&mut *s, &mut puestos);
    r.err().map_or(0, terminar)
}
// Si del otro lado cerraron la entrada, sin leerla. Espera hasta esos milisegundos.
fn cerrada(ms: i32) -> bool {
    let mut p = libc::pollfd { fd: 0, events: 0, revents: 0 };
    unsafe { libc::poll(&mut p, 1, ms) > 0 && p.revents & (libc::POLLHUP | libc::POLLERR) != 0 }
}
fn boton(s: &mut dyn Salida, puestos: &mut [bool; 2], cual: usize, abajo: bool) -> R {
    if puestos[cual] == abajo { return Ok(()); }
    puestos[cual] = abajo;
    s.boton(0x110 + cual as u32, abajo)
}
fn soltar(s: &mut dyn Salida, puestos: &mut [bool; 2]) -> R { boton(s, puestos, 0, false).and(boton(s, puestos, 1, false)) }
// De a cuatro cifras por letra. Media letra suelta (un emoji partido) no se escribe.
fn utf16(h: &str) -> Option<String> {
    if !h.is_ascii() { return None; }
    let v: Option<Vec<u16>> = h.as_bytes().chunks(4).map(|c| std::str::from_utf8(c).ok().filter(|c| c.len() == 4).and_then(|c| u16::from_str_radix(c, 16).ok())).collect();
    Some(char::decode_utf16(v?).filter_map(Result::ok).collect())
}
#[cfg(test)]
mod prueba {
    #[test]
    fn texto() {
        assert_eq!(super::utf16("006800f1d83dde00").as_deref(), Some("hñ😀"));
        assert_eq!(super::utf16("d83d0061").as_deref(), Some("a"));
        assert!(super::utf16("00").is_none() && super::utf16("zzzz").is_none());
    }
}
