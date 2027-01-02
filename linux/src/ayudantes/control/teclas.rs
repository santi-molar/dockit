// De los códigos virtuales de Windows (server/teclas.js) y de las letras a lo que entiende Linux: el código de evdev (la tecla de un teclado
// común) y el símbolo de X11 (lo que escribe).

/// (evdev, símbolo)
pub fn de_vk(vk: u32) -> Option<(u32, u32)> {
    const LETRAS: [u32; 26] = [30, 48, 46, 32, 18, 33, 34, 35, 23, 36, 37, 38, 50, 49, 24, 25, 16, 19, 31, 20, 22, 47, 17, 45, 21, 44];
    Some(match vk {
        0x41..=0x5A => (LETRAS[vk as usize - 0x41], vk + 32),
        0x30 => (11, 0x30),
        0x31..=0x39 => (vk - 0x31 + 2, vk),
        0x70..=0x79 => (59 + vk - 0x70, 0xffbe + vk - 0x70),
        0x7A | 0x7B => (87 + vk - 0x7A, 0xffbe + vk - 0x70),
        0x7C..=0x87 => (183 + vk - 0x7C, 0xffbe + vk - 0x70),
        0x11 => (29, 0xffe3), 0x12 => (56, 0xffe9), 0x10 => (42, 0xffe1), 0x5B => (125, 0xffeb),
        0x20 => (57, 0x20), 0x0D => (28, 0xff0d), 0x1B => (1, 0xff1b), 0x09 => (15, 0xff09), 0x08 => (14, 0xff08), 0x2E => (111, 0xffff), 0x2D => (110, 0xff63),
        0x24 => (102, 0xff50), 0x23 => (107, 0xff57), 0x21 => (104, 0xff55), 0x22 => (109, 0xff56), 0x26 => (103, 0xff52), 0x28 => (108, 0xff54), 0x25 => (105, 0xff51), 0x27 => (106, 0xff53),
        0x2C => (99, 0xff61), 0x13 => (119, 0xff13), 0xB3 => (164, 0x1008ff14), 0xB0 => (163, 0x1008ff17), 0xB1 => (165, 0x1008ff16), 0xAD => (113, 0x1008ff12), 0xAF => (115, 0x1008ff13), 0xAE => (114, 0x1008ff11),
        _ => return None,
    })
}
pub fn simbolo(c: char) -> u32 {
    match c as u32 { x @ (0x20..=0x7e | 0xa0..=0xff | 0x20ac) => x, x => 0x0100_0000 | x }
}
/// Los símbolos que escriben esa letra en un teclado que tiene los que dice `tiene`: ella misma, o la tecla muerta y su letra.
pub fn pasos(c: char, tiene: &dyn Fn(u32) -> bool) -> Option<Vec<u32>> {
    const MUERTAS: [(u32, &str, &str); 6] = [
        (0xfe51, "áéíóúýÁÉÍÓÚÝ", "aeiouyAEIOUY"), (0xfe50, "àèìòùÀÈÌÒÙ", "aeiouAEIOU"), (0xfe57, "äëïöüÿÄËÏÖÜ", "aeiouyAEIOU"),
        (0xfe52, "âêîôûÂÊÎÔÛ", "aeiouAEIOU"), (0xfe53, "ãõñÃÕÑ", "aonAON"), (0xfe5b, "çÇ", "cC"),
    ];
    let s = simbolo(c);
    if tiene(s) { return Some(vec![s]); }
    MUERTAS.iter().filter(|m| tiene(m.0)).find_map(|(m, con, sin)| con.chars().position(|x| x == c).and_then(|i| sin.chars().nth(i)).map(simbolo).filter(|b| tiene(*b)).map(|b| vec![*m, b]))
}
/// El texto en tramos: lo que se puede escribir con este teclado y lo que no.
pub fn tramos(s: &str, tiene: &dyn Fn(u32) -> bool) -> Vec<Result<Vec<u32>, String>> {
    let mut l: Vec<Result<Vec<u32>, String>> = Vec::new();
    for c in s.chars() {
        // Lo que se pega a la letra anterior (variantes de emoji, uniones) va con ella.
        let suelto = matches!(c as u32, 0x200d | 0xfe0e | 0xfe0f | 0x1f3fb..=0x1f3ff | 0x0300..=0x036f);
        match (pasos(c, tiene), l.last_mut()) {
            (Some(p), Some(Ok(v))) => v.extend(p),
            (Some(p), _) => l.push(Ok(p)),
            (None, Some(Err(t))) => t.push(c),
            (None, Some(Ok(v))) if suelto && v.len() == 1 => { let t = format!("{}{c}", char::from_u32(v[0] & 0x00ff_ffff).unwrap_or(' ')); l.pop(); l.push(Err(t)); }
            (None, _) => l.push(Err(c.to_string())),
        }
    }
    l
}
/// Lo que escribe cada símbolo: por su nombre, o esta tecla (evdev) con Mayús o sin él.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Como { Nombre, Tecla(u32, bool) }
pub type Teclado = std::collections::HashMap<u32, Como>;
/// Todo lo que escribe el teclado puesto, según X11 (también el de XWayland). None si no hay.
pub fn del_teclado() -> Option<Teclado> {
    use x11rb::{connection::Connection, protocol::xproto::ConnectionExt};
    std::env::var_os("DISPLAY")?;
    let (c, _) = x11rb::connect(None).ok()?;
    let (a, z) = (c.setup().min_keycode, c.setup().max_keycode);
    let m = c.get_keyboard_mapping(a, z - a + 1).ok()?.reply().ok()?;
    Some(leer(a as u32, m.keysyms_per_keycode as usize, &m.keysyms)).filter(|s| s.len() > 40)
}
// En cada tecla: sola, con Mayús, las dos del segundo teclado, con AltGr y con AltGr + Mayús. KDE usa la primera tecla que tenga el símbolo, y si es
// con AltGr + Mayús no sabe («¿», en el latinoamericano): para esos se busca otra tecla más simple, y sin ella se pega.
fn leer(primera: u32, cada: usize, l: &[u32]) -> Teclado {
    let mut r = Teclado::new();
    let mut dificiles = Vec::new();
    for (i, t) in l.chunks(cada.max(1)).enumerate() {
        for (n, s) in t.iter().enumerate().filter(|(_, s)| **s != 0) {
            if n == 5 && !r.contains_key(s) && !dificiles.contains(s) { dificiles.push(*s); }
            if dificiles.contains(s) { if n < 2 && !r.contains_key(s) { r.insert(*s, Como::Tecla(primera + i as u32 - 8, n == 1)); } }
            else if n != 5 { r.entry(*s).or_insert(Como::Nombre); }
        }
    }
    r
}
/// Sin saber el teclado: lo que tienen todos.
pub fn comun(s: u32) -> bool { (0x20..=0x7e).contains(&s) }

#[cfg(test)]
mod prueba {
    use super::*;
    #[test]
    fn letras() {
        let es = |s: u32| comun(s) || [0xf1, 0xfe51, 0xfe57].contains(&s);
        assert_eq!(pasos('ñ', &es), Some(vec![0xf1]));
        assert_eq!(pasos('É', &es), Some(vec![0xfe51, 0x45]));
        assert_eq!(pasos('ü', &es), Some(vec![0xfe57, 0x75]));
        assert!(pasos('€', &es).is_none() && pasos('ñ', &comun).is_none());
        assert_eq!(simbolo('日'), 0x0100_65e5);
        let l = tramos("hola ¿qué? 😀👍🏽!", &es);
        assert_eq!(l.len(), 5);
        assert_eq!(l[1], Err("¿".into()));
        assert_eq!(l[3], Err("😀👍🏽".into()));
        // «'» con «¿» en AltGr + Mayús, y después la tecla de «¿»; una que solo sale con AltGr + Mayús no está.
        let t = leer(20, 6, &[0x27, 0x3f, 0x27, 0x3f, 0x5c, 0xbf, 0xbf, 0xa1, 0xbf, 0xa1, 0x7e, 0xbc]);
        assert_eq!((t.get(&0x27), t.get(&0xbf), t.get(&0xa1), t.get(&0x7e), t.get(&0xbc)), (Some(&Como::Nombre), Some(&Como::Tecla(13, false)), Some(&Como::Nombre), Some(&Como::Nombre), None));
        assert_eq!(de_vk(0x56), Some((47, 0x76)));
        assert_eq!(de_vk(0x7B), Some((88, 0xffc9)));
    }
}
