// Sway, Hyprland y otros con los protocolos de wlroots: un mouse y un teclado virtuales, sin pedir permiso. El teclado es nuestro, así que tiene
// las letras que hagan falta: se le van agregando.
use super::{teclas, Salida, R};
use std::io::Write;
use std::os::fd::{AsFd, FromRawFd, OwnedFd};
use std::time::{Duration, Instant};
use wayland_client::{globals::{registry_queue_init, GlobalListContents}, protocol::{wl_keyboard::KeymapFormat, wl_pointer::{Axis, AxisSource, ButtonState}, wl_registry, wl_seat}, Connection, Dispatch, EventQueue, QueueHandle};
use wayland_protocols_misc::zwp_virtual_keyboard_v1::client::{zwp_virtual_keyboard_manager_v1 as tman, zwp_virtual_keyboard_v1 as tec};
use wayland_protocols_wlr::virtual_pointer::v1::client::{zwlr_virtual_pointer_manager_v1 as pman, zwlr_virtual_pointer_v1 as pun};

pub struct Nada;
pub struct Wlr { cola: EventQueue<Nada>, p: pun::ZwlrVirtualPointerV1, t: tec::ZwpVirtualKeyboardV1, simbolos: Vec<u32>, desde: Instant, resto: i32 }

impl Wlr {
    pub fn abrir() -> R<Option<Wlr>> {
        let c = Connection::connect_to_env()?;
        let (globales, mut cola): (_, EventQueue<Nada>) = registry_queue_init(&c)?;
        let qh = cola.handle();
        let (Ok(pm), Ok(tm)) = (globales.bind::<pman::ZwlrVirtualPointerManagerV1, _, _>(&qh, 1..=2, ()), globales.bind::<tman::ZwpVirtualKeyboardManagerV1, _, _>(&qh, 1..=1, ())) else { return Ok(None) };
        let seat: wl_seat::WlSeat = globales.bind(&qh, 1..=1, ())?;
        let (p, t) = (pm.create_virtual_pointer(Some(&seat), &qh, ()), tm.create_virtual_keyboard(&seat, &qh, ()));
        cola.roundtrip(&mut Nada)?;
        Ok(Some(Wlr { cola, p, t, simbolos: vec![], desde: Instant::now(), resto: 0 }))
    }
    fn ahora(&self) -> u32 { self.desde.elapsed().as_millis() as u32 }
    fn listo(&mut self) -> R { self.cola.roundtrip(&mut Nada)?; Ok(()) }
    // El código de cada símbolo. Si falta alguno se arma el teclado de nuevo; lleno, se empieza otro.
    fn codigos(&mut self, l: &[u32]) -> R<Vec<u32>> {
        let mut faltan: Vec<u32> = l.iter().copied().filter(|s| !self.simbolos.contains(s)).collect();
        if !faltan.is_empty() {
            faltan.sort_unstable();
            faltan.dedup();
            if self.simbolos.len() + faltan.len() > 240 { self.simbolos.clear(); return self.codigos(l); }
            self.simbolos.extend(faltan);
            let m = mapa(&self.simbolos);
            let fd = unsafe { libc::memfd_create(c"dockit".as_ptr(), libc::MFD_CLOEXEC) };
            if fd < 0 { return Err(std::io::Error::last_os_error().into()); }
            let mut f = std::fs::File::from(unsafe { OwnedFd::from_raw_fd(fd) });
            f.write_all(m.as_bytes())?;
            f.write_all(&[0])?;
            self.t.keymap(KeymapFormat::XkbV1 as u32, f.as_fd(), m.len() as u32 + 1);
            self.listo()?;
            std::thread::sleep(Duration::from_millis(30)); // que los programas lo lean
        }
        Ok(l.iter().map(|s| self.simbolos.iter().position(|x| x == s).unwrap_or(0) as u32 + 1).collect())
    }
}
// Un teclado con una tecla por símbolo.
fn mapa(l: &[u32]) -> String {
    let cods: String = l.iter().enumerate().map(|(i, _)| format!("<K{i}> = {};", i + 9)).collect();
    let teclas: String = l.iter().enumerate().map(|(i, s)| format!("key <K{i}> {{ [ 0x{s:x} ] }};")).collect();
    format!("xkb_keymap {{ xkb_keycodes \"d\" {{ minimum = 8; maximum = 255; {cods} }}; xkb_types \"d\" {{ include \"complete\" }}; xkb_compatibility \"d\" {{ include \"complete\" }}; xkb_symbols \"d\" {{ {teclas} }}; }};")
}
impl Drop for Wlr { fn drop(&mut self) { self.t.modifiers(0, 0, 0, 0); let _ = self.cola.roundtrip(&mut Nada); } }
impl Salida for Wlr {
    fn mover(&mut self, dx: i32, dy: i32) -> R { self.p.motion(self.ahora(), dx as f64, dy as f64); self.p.frame(); Ok(self.cola.flush()?) }
    fn boton(&mut self, b: u32, abajo: bool) -> R { self.p.button(self.ahora(), b, if abajo { ButtonState::Pressed } else { ButtonState::Released }); self.p.frame(); Ok(self.cola.flush()?) }
    fn rueda(&mut self, n: i32) -> R {
        // Un paso de rueda son 15. Los que cuentan pasos enteros los reciben aparte.
        self.resto += n;
        let pasos = self.resto / 120;
        self.resto -= pasos * 120;
        self.p.axis_source(AxisSource::Wheel);
        if pasos != 0 { self.p.axis_discrete(self.ahora(), Axis::VerticalScroll, -n as f64 / 8.0, -pasos); } else { self.p.axis(self.ahora(), Axis::VerticalScroll, -n as f64 / 8.0); }
        self.p.frame();
        Ok(self.cola.flush()?)
    }
    fn teclas(&mut self, vk: &[u32]) -> R {
        let l: Vec<(u32, u32)> = vk.iter().filter_map(|v| teclas::de_vk(*v).map(|(_, s)| (s, match v { 0x10 => 1, 0x11 => 4, 0x12 => 8, 0x5B => 64, _ => 0 }))).collect();
        let c = self.codigos(&l.iter().map(|x| x.0).collect::<Vec<_>>())?;
        let mut mods = 0;
        for (c, (_, m)) in c.iter().zip(&l) { self.t.key(self.ahora(), *c, 1); if *m != 0 { mods |= m; self.t.modifiers(mods, 0, 0, 0); } }
        for (c, (_, m)) in c.iter().zip(&l).rev() { self.t.key(self.ahora(), *c, 0); if *m != 0 { mods &= !m; self.t.modifiers(mods, 0, 0, 0); } }
        self.listo()
    }
    fn texto(&mut self, s: &str) -> R {
        let l: Vec<u32> = s.chars().map(teclas::simbolo).collect();
        for l in l.chunks(200) {
            for c in self.codigos(l)? { self.t.key(self.ahora(), c, 1); self.t.key(self.ahora(), c, 0); }
        }
        self.listo()
    }
}
macro_rules! callados { ($($t:ty, $d:ty);*) => { $(impl Dispatch<$t, $d> for Nada { fn event(_: &mut Self, _: &$t, _: <$t as wayland_client::Proxy>::Event, _: &$d, _: &Connection, _: &QueueHandle<Self>) {} })* } }
callados!(wl_registry::WlRegistry, GlobalListContents; wl_seat::WlSeat, (); pman::ZwlrVirtualPointerManagerV1, (); pun::ZwlrVirtualPointerV1, (); tman::ZwpVirtualKeyboardManagerV1, (); tec::ZwpVirtualKeyboardV1, ());
