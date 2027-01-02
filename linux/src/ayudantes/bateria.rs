// La batería de los dispositivos inalámbricos: solo lee, imprime y termina. Un renglón por dispositivo, separado por tabs; los junta
// server/modules/bateria/leer.js.
//   SISTEMA, id, tipo, 1, batería, cargando (1 o 0), nombre        los que conoce UPower (Bluetooth, Logitech, joysticks…) o BlueZ
//   RECEPTOR, vid:pid, nada, contestó (1 o 0), batería, cargando, nombre    mouse con receptor CompX (ATK, VXE), como ayudante.cs
use std::collections::HashSet;
use std::io::{Read, Write};
use std::os::fd::AsRawFd;
use std::os::unix::fs::OpenOptionsExt;
use std::time::{Duration, Instant};
use zbus::blocking::{fdo::ObjectManagerProxy, Connection, Proxy};
use zbus::zvariant::OwnedObjectPath;

pub fn correr() -> i32 {
    let mut vistos = HashSet::new();
    if let Ok(b) = Connection::system() {
        let _ = de_upower(&b, &mut vistos);
        let _ = de_bluez(&b, &mut vistos);
    }
    receptores();
    0
}
fn renglon(l: [&str; 7]) { println!("{}", l.map(|x| x.replace(['\t', '\n', '\r'], " ")).join("\t")); }
// La dirección Bluetooth, si está en el texto: así el mismo no sale dos veces.
fn direccion(s: &str) -> Option<String> {
    let s = s.to_lowercase().replace('_', ":");
    s.split(|c: char| !(c.is_ascii_hexdigit() || c == ':')).map(|p| p.trim_matches(':')).find(|p| p.len() == 17 && p.split(':').count() == 6 && p.split(':').all(|x| x.len() == 2)).map(str::to_string)
}
fn de_upower(b: &Connection, vistos: &mut HashSet<String>) -> zbus::Result<()> {
    let u = Proxy::new(b, "org.freedesktop.UPower", "/org/freedesktop/UPower", "org.freedesktop.UPower")?;
    let l: Vec<OwnedObjectPath> = u.call("EnumerateDevices", &())?;
    for d in l {
        let d = Proxy::new(b, "org.freedesktop.UPower", d, "org.freedesktop.UPower.Device")?;
        // Lo que alimenta a la PC (su batería, un UPS) no es un dispositivo inalámbrico.
        let (tipo, fuente) = (d.get_property::<u32>("Type").unwrap_or(0), d.get_property::<bool>("PowerSupply").unwrap_or(true));
        if fuente || tipo < 4 || !d.get_property::<bool>("IsPresent").unwrap_or(true) { continue; }
        let texto = |k: &str| d.get_property::<String>(k).unwrap_or_default();
        let (serie, ruta) = (texto("Serial"), texto("NativePath"));
        let id = direccion(&serie).or_else(|| direccion(&ruta)).unwrap_or(if serie.is_empty() { ruta } else { serie });
        let p = d.get_property::<f64>("Percentage").unwrap_or(-1.0).round();
        if !(0.0..=100.0).contains(&p) || !vistos.insert(id.clone()) { continue; }
        let que = match tipo { 5 => "mouse", 6 => "teclado", 12 => "joystick", 17 | 19 => "auriculares", _ => "" };
        renglon(["SISTEMA", &id, que, "1", &format!("{p}"), if d.get_property::<u32>("State").unwrap_or(0) == 1 { "1" } else { "0" }, &texto("Model")]);
    }
    Ok(())
}
fn de_bluez(b: &Connection, vistos: &mut HashSet<String>) -> zbus::Result<()> {
    let o = ObjectManagerProxy::builder(b).destination("org.bluez")?.path("/")?.build()?;
    for i in o.get_managed_objects()?.values() {
        let (Some(bat), Some(dev)) = (i.get("org.bluez.Battery1"), i.get("org.bluez.Device1")) else { continue };
        let texto = |k: &str| dev.get(k).and_then(|v| v.downcast_ref::<&str>().ok()).unwrap_or("").to_string();
        let Some(p) = bat.get("Percentage").and_then(|v| v.downcast_ref::<u8>().ok()) else { continue };
        let id = texto("Address").to_lowercase();
        if id.is_empty() || !vistos.insert(id.clone()) { continue; }
        let icono = texto("Icon");
        let que = match icono.as_str() { "input-mouse" => "mouse", "input-keyboard" => "teclado", "input-gaming" => "joystick", "audio-headset" | "audio-headphones" => "auriculares", _ => "" };
        renglon(["SISTEMA", &id, que, "1", &p.to_string(), "0", &texto("Alias")]);
    }
    Ok(())
}

// ---------- Mouse con receptor CompX ----------
// La misma pregunta que en Windows, que solo lee: informe 8, orden 4, 17 bytes que suman 0x55. Solo a sus dos fabricantes y en su canal, FF02:0002.
fn receptores() {
    let Ok(l) = std::fs::read_dir("/sys/class/hidraw") else { return };
    let mut l: Vec<_> = l.flatten().map(|e| e.path()).collect();
    l.sort();
    for r in l {
        let u = std::fs::read_to_string(r.join("device/uevent")).unwrap_or_default();
        let dato = |k: &str| u.lines().find_map(|l| l.strip_prefix(k)).unwrap_or("").to_string();
        let id = dato("HID_ID=").to_lowercase();
        let p: Vec<&str> = id.split(':').collect();
        if p.len() != 3 || !(p[1].ends_with("373b") || p[1].ends_with("3554")) { continue; }
        if !std::fs::read(r.join("device/report_descriptor")).is_ok_and(|d| d.windows(5).any(|w| w == [6, 2, 0xff, 9, 2])) { continue; }
        let Some(nodo) = r.file_name().map(|n| std::path::Path::new("/dev").join(n)) else { continue };
        let Ok(mut f) = std::fs::OpenOptions::new().read(true).write(true).custom_flags(libc::O_NONBLOCK).open(&nodo) else {
            eprintln!("sin permiso para leer {}", nodo.display());
            continue;
        };
        let b = preguntar(&mut f);
        renglon(["RECEPTOR", &format!("{}:{}", &p[1][p[1].len() - 4..], &p[2][p[2].len() - 4..]), "", if b.is_some() { "1" } else { "0" }, &b.map(|b| b.0.to_string()).unwrap_or_default(), if b.is_some_and(|b| b.1) { "1" } else { "0" }, &dato("HID_NAME=")]);
    }
}
fn preguntar(f: &mut std::fs::File) -> Option<(u8, bool)> {
    let mut p = [0u8; 17];
    (p[0], p[1], p[16]) = (8, 4, 0x49);
    f.write_all(&p).ok()?;
    let fin = Instant::now() + Duration::from_millis(600);
    loop { // por el mismo canal llegan otros informes: se saltean
        let falta = fin.saturating_duration_since(Instant::now()).as_millis() as i32;
        let mut q = libc::pollfd { fd: f.as_raw_fd(), events: libc::POLLIN, revents: 0 };
        if falta == 0 || unsafe { libc::poll(&mut q, 1, falta) } <= 0 { return None; }
        let mut r = [0u8; 64];
        let n = f.read(&mut r).ok()?;
        if let Some(x) = entender(&r[..n]) { return x; }
    }
}
// None: es otro informe. Some(None): contestó mal.
fn entender(r: &[u8]) -> Option<Option<(u8, bool)>> {
    if r.len() != 17 || r[0] != 8 || r[1] != 4 { return None; }
    let bien = r.iter().fold(0u8, |a, x| a.wrapping_add(*x)) == 0x55 && r[2] == 0 && r[6] <= 100;
    Some(bien.then(|| (r[6], r[7] == 1)))
}
#[cfg(test)]
mod prueba {
    use super::*;
    #[test]
    fn respuestas() {
        let mut r = [0u8; 17];
        (r[0], r[1], r[6], r[7]) = (8, 4, 81, 1);
        r[16] = 0x55u8.wrapping_sub(r.iter().fold(0u8, |a, x| a.wrapping_add(*x)));
        assert_eq!(entender(&r), Some(Some((81, true))));
        r[6] = 82;
        assert_eq!(entender(&r), Some(None));
        r[1] = 3;
        assert_eq!(entender(&r), None);
        assert_eq!(direccion("/org/bluez/hci0/dev_AA_BB_CC_11_22_33").as_deref(), Some("aa:bb:cc:11:22:33"));
        assert_eq!(direccion("hidpp_battery_0"), None);
    }
}
