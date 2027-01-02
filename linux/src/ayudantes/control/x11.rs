// En X11, con XTest: no pide permiso.
use super::{teclas, Salida, R};
use std::time::Duration;
use x11rb::connection::Connection;
use x11rb::protocol::{xinput::ConnectionExt as _, xproto::*, xtest::ConnectionExt as _};
use x11rb::rust_connection::RustConnection;
use x11rb::wrapper::ConnectionExt as _;

pub struct X11 { c: RustConnection, xtest: Option<u8>, raiz: Window, min: u8, por: usize, mapa: Vec<u32>, libre: Option<u8>, puesto: u32, resto: i32 }

impl X11 {
    pub fn abrir() -> R<X11> {
        let (c, n) = x11rb::connect(None)?;
        c.xtest_get_version(2, 2)?.reply()?;
        c.xinput_get_extension_version(b"XInputExtension")?;
        // El de XTest cuelga del teclado principal y se llama así en todos los servidores.
        let xtest = c.xinput_xi_query_device(0u16).ok().and_then(|r| r.reply().ok()).and_then(|r| r.infos.into_iter().find(|d| d.name.ends_with(b"XTEST keyboard"))).map(|d| d.deviceid as u8);
        let mut x = X11 { xtest, raiz: c.setup().roots[n].root, min: c.setup().min_keycode, por: 1, mapa: vec![], libre: None, puesto: 0, resto: 0, c };
        x.leer()?;
        Ok(x)
    }
    // XTest escribe con un teclado propio, que puede tener otra distribución que el de la persona: se lee la de ese.
    fn leer(&mut self) -> R {
        let cuantas = self.c.setup().max_keycode - self.min + 1;
        let g = self.c.get_keyboard_mapping(self.min, cuantas)?.reply()?;
        let vacias: Vec<bool> = g.keysyms.chunks(g.keysyms_per_keycode as usize).map(|k| k.iter().all(|s| *s == 0)).collect();
        (self.por, self.mapa) = (g.keysyms_per_keycode as usize, g.keysyms);
        if let Some(d) = self.xtest {
            if let Ok(m) = self.c.xinput_get_device_key_mapping(d, self.min, cuantas)?.reply() { (self.por, self.mapa) = (m.keysyms_per_keycode as usize, m.keysyms); }
        }
        self.libre = self.mapa.chunks(self.por).zip(vacias).rposition(|(k, v)| v && k.iter().all(|s| *s == 0)).map(|i| self.min + i as u8);
        Ok(())
    }
    fn evento(&self, tipo: u8, dato: u8, x: i16, y: i16) -> R { self.c.xtest_fake_input(tipo, dato, 0, self.raiz, x, y, 0)?; Ok(()) }
    fn tecla(&self, cod: u8, abajo: bool) -> R { self.evento(if abajo { KEY_PRESS_EVENT } else { KEY_RELEASE_EVENT }, cod, 0, 0) }
    /// Tecla y columna: 0 sola, 1 con Shift, 4 con AltGr, 5 con las dos.
    fn donde(&self, s: u32) -> Option<(u8, usize)> {
        [0, 1, 4, 5].iter().filter(|n| **n < self.por).find_map(|n| self.mapa.chunks(self.por).position(|k| k[*n] == s).map(|i| (self.min + i as u8, *n)))
    }
    fn escribir(&self, s: u32) -> R {
        let Some((cod, n)) = self.donde(s) else { return Ok(()) };
        let mods: Vec<u8> = [(n & 1 != 0, 0xffe1), (n & 4 != 0, 0xfe03)].iter().filter(|m| m.0).filter_map(|m| self.donde(m.1).map(|d| d.0)).collect();
        for m in &mods { self.tecla(*m, true)?; }
        self.tecla(cod, true)?;
        self.tecla(cod, false)?;
        for m in mods.iter().rev() { self.tecla(*m, false)?; }
        Ok(())
    }
    // Lo que el teclado no tiene se le pone un momento a una tecla que nadie usa.
    fn prestar(&mut self, s: u32) -> R {
        let Some(l) = self.libre else { return Ok(()) };
        if self.puesto != s {
            self.c.change_keyboard_mapping(1, l, 2, &[s, s])?.check()?;
            self.puesto = s;
            std::thread::sleep(Duration::from_millis(40)); // que los programas se enteren
        }
        self.tecla(l, true)?;
        self.tecla(l, false)?;
        self.c.flush()?;
        std::thread::sleep(Duration::from_millis(40));
        Ok(())
    }
    // Enseguida: después X usa el teclado de la persona, y la letra quedaría pegada en el de XTest.
    fn devolver(&mut self) -> R {
        if let (Some(l), true) = (self.libre, self.puesto != 0) { self.c.change_keyboard_mapping(1, l, 2, &[0, 0])?.check()?; }
        self.puesto = 0;
        Ok(())
    }
}
impl Drop for X11 { fn drop(&mut self) { let _ = self.c.sync(); } }
impl Salida for X11 {
    fn mover(&mut self, dx: i32, dy: i32) -> R { self.evento(MOTION_NOTIFY_EVENT, 1, dx as i16, dy as i16)?; Ok(self.c.flush()?) }
    fn boton(&mut self, b: u32, abajo: bool) -> R {
        self.evento(if abajo { BUTTON_PRESS_EVENT } else { BUTTON_RELEASE_EVENT }, if b == 0x111 { 3 } else { 1 }, 0, 0)?;
        Ok(self.c.flush()?)
    }
    fn rueda(&mut self, n: i32) -> R {
        self.resto += n;
        while self.resto.abs() >= 120 {
            let b = if self.resto > 0 { 4 } else { 5 };
            self.resto -= 120 * self.resto.signum();
            self.evento(BUTTON_PRESS_EVENT, b, 0, 0)?;
            self.evento(BUTTON_RELEASE_EVENT, b, 0, 0)?;
        }
        Ok(self.c.flush()?)
    }
    fn teclas(&mut self, vk: &[u32]) -> R {
        self.leer()?; // pudo cambiar de distribución
        let l: Vec<u8> = vk.iter().filter_map(|v| teclas::de_vk(*v)).map(|(e, s)| self.donde(s).map_or((e + 8) as u8, |d| d.0)).collect();
        for c in &l { self.tecla(*c, true)?; }
        for c in l.iter().rev() { self.tecla(*c, false)?; }
        Ok(self.c.sync()?)
    }
    fn texto(&mut self, s: &str) -> R {
        self.leer()?;
        let l = teclas::tramos(s, &|x| self.donde(x).is_some_and(|d| Some(d.0) != self.libre));
        for t in l {
            match t {
                Ok(v) => for x in v { self.escribir(x)?; },
                Err(t) => for c in t.chars() { self.prestar(teclas::simbolo(c))?; },
            }
        }
        self.devolver()?;
        Ok(self.c.flush()?)
    }
}
