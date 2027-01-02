// Lo que suena (MPRIS) y las notificaciones, por D-Bus. Operaciones: estado, tapa, accion y notif, como server/modules/medios/ayudante.cs.
// Las notificaciones se miran al pasar: un monitor de D-Bus que recibe solo los pedidos de mostrar una, nada más de lo que hablan los programas.
use super::{Falla, R};
use base64::Engine;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use zbus::blocking::{Connection, MessageIterator, Proxy};
use zbus::zvariant::{OwnedValue, Value as V};

const MPRIS: &str = "org.mpris.MediaPlayer2.";
const RUTA: &str = "/org/mpris/MediaPlayer2";
const JUGADOR: &str = "org.mpris.MediaPlayer2.Player";
const TAPA_MAX: u64 = 4 * 1024 * 1024;

pub struct Medios {
    bus: Option<Connection>,
    ultimo: String, // el que sonaba: en pausa sigue siendo la sesión actual
    avisos: Arc<Mutex<Avisos>>,
    monitor: bool,
}

struct Sesion {
    bus: String,
    app: String,
    nombre: String,
    p: HashMap<String, OwnedValue>,
    meta: HashMap<String, OwnedValue>,
}
impl Sesion {
    fn sonando(&self) -> bool { texto(self.p.get("PlaybackStatus")) == "Playing" }
    // Spotify o Spotifast. El mismo criterio que esSpotify en medios/index.js.
    fn spotify(&self) -> bool {
        let s = format!("{} {}", self.app, self.bus).to_lowercase();
        s.contains("spotify") || s.contains("spotifast")
    }
    fn puede(&self, k: &str) -> bool { self.p.get(k).and_then(|v| bool::try_from(&**v).ok()).unwrap_or(false) }
}

// Un archivo sin datos: su nombre. Algunos ponen de título una dirección interna cuando no tienen nada abierto.
fn titulo(s: &Sesion) -> String {
    let t = texto(s.meta.get("xesam:title"));
    if !t.is_empty() && !t.contains("://") { return t; }
    let u = texto(s.meta.get("xesam:url"));
    if u.starts_with("file://") { u.rsplit('/').next().map(desescapar).unwrap_or_default() } else { String::new() }
}
fn plano<'a>(v: &'a V<'a>) -> &'a V<'a> {
    let mut v = v;
    while let V::Value(x) = v { v = x; }
    v
}
fn texto(v: Option<&OwnedValue>) -> String {
    match v.map(|v| plano(v)) {
        Some(V::Str(s)) => s.to_string(),
        // xesam:artist es una lista
        Some(V::Array(a)) => a.iter().filter_map(|x| if let V::Str(s) = plano(x) { Some(s.to_string()) } else { None }).filter(|s| !s.is_empty()).collect::<Vec<_>>().join(", "),
        _ => String::new(),
    }
}
// Cada programa manda la duración con el tipo que quiere.
fn numero(v: Option<&OwnedValue>) -> i64 {
    match v.map(|v| plano(v)) {
        Some(V::I64(n)) => *n,
        Some(V::U64(n)) => *n as i64,
        Some(V::I32(n)) => *n as i64,
        Some(V::U32(n)) => *n as i64,
        Some(V::F64(n)) => *n as i64,
        Some(V::Str(s)) => s.parse().unwrap_or(0),
        _ => 0,
    }
}

impl Medios {
    pub fn nuevo() -> Self { Medios { bus: None, ultimo: String::new(), avisos: Default::default(), monitor: false } }

    pub fn pedido(&mut self, op: &str, p: &Value) -> R {
        match op {
            "estado" => self.estado(),
            "tapa" => self.tapa(),
            "accion" => self.accion(p["a"].as_str().unwrap_or(""), p["pos"].as_i64().unwrap_or(0)),
            "notif" => self.notif(),
            _ => Err(Falla::nueva("op desconocida")),
        }
    }
    fn bus(&mut self) -> Result<Connection, Falla> {
        if self.bus.is_none() {
            let c = zbus::blocking::connection::Builder::session()?.method_timeout(Duration::from_secs(2)).build()?;
            self.bus = Some(c);
        }
        Ok(self.bus.clone().unwrap())
    }

    // ---------- Lo que suena ----------
    fn leer(bus: &Connection, nombre: &str) -> Option<Sesion> {
        let props = Proxy::new(bus, nombre.to_string(), RUTA, "org.freedesktop.DBus.Properties").ok()?;
        let p: HashMap<String, OwnedValue> = props.call("GetAll", &(JUGADOR,)).ok()?;
        let base: HashMap<String, OwnedValue> = props.call("GetAll", &("org.mpris.MediaPlayer2",)).unwrap_or_default();
        let meta = p.get("Metadata").and_then(|m| m.try_clone().ok()).and_then(|m| HashMap::<String, OwnedValue>::try_from(m).ok()).unwrap_or_default();
        let corto = nombre[MPRIS.len()..].split(".instance").next().unwrap_or("").to_string();
        let app = texto(base.get("DesktopEntry"));
        let identidad = texto(base.get("Identity"));
        Some(Sesion { bus: nombre.to_string(), app: if app.is_empty() { corto.clone() } else { app }, nombre: if identidad.is_empty() { corto } else { identidad }, p, meta })
    }
    // Spotify, si está sonando: un video que se abre no le saca el lugar. Si no, la que sonaba; y si está en pausa y hay otra sonando, esa.
    fn sesion(&mut self) -> Result<Option<Sesion>, Falla> {
        let bus = self.bus()?;
        let nombres: Vec<String> = match bus.call_method(Some("org.freedesktop.DBus"), "/org/freedesktop/DBus", Some("org.freedesktop.DBus"), "ListNames", &()) {
            Ok(m) => m.body().deserialize()?,
            Err(e) => {
                self.bus = None; // se cerró la sesión: se vuelve a conectar en el próximo pedido
                return Err(e.into());
            }
        };
        let mut l: Vec<Sesion> = nombres.iter().filter(|n| n.starts_with(MPRIS) && !n.ends_with(".playerctld")).filter_map(|n| Self::leer(&bus, n)).collect();
        // Los que no tienen nada cargado no cuentan.
        l.retain(|s| s.sonando() || !titulo(s).is_empty());
        let i = l.iter().position(|s| s.sonando() && s.spotify())
            .or_else(|| l.iter().position(|s| s.sonando() && s.bus == self.ultimo))
            .or_else(|| l.iter().position(|s| s.sonando()))
            .or_else(|| l.iter().position(|s| s.bus == self.ultimo))
            .or(if l.is_empty() { None } else { Some(0) });
        Ok(i.map(|i| {
            let s = l.swap_remove(i);
            self.ultimo = s.bus.clone();
            s
        }))
    }
    fn estado(&mut self) -> R {
        let Some(s) = self.sesion()? else { return Ok(json!({ "hay": false })) };
        let dur = (numero(s.meta.get("mpris:length")) / 1000).max(0);
        let mut pos = (numero(s.p.get("Position")) / 1000).max(0);
        if dur > 0 && pos > dur { pos = dur; }
        let mut artista = texto(s.meta.get("xesam:artist"));
        if artista.is_empty() { artista = texto(s.meta.get("xesam:albumArtist")); }
        Ok(json!({
            "hay": true, "app": s.app, "nombre": s.nombre, "titulo": titulo(&s), "artista": artista, "album": texto(s.meta.get("xesam:album")),
            "sonando": s.sonando(), "pos": pos, "dur": dur,
            "puede": { "pp": s.puede("CanPlay") || s.puede("CanPause"), "sig": s.puede("CanGoNext"), "ant": s.puede("CanGoPrevious"), "pos": s.puede("CanSeek") && dur > 0 },
            "tapa": !texto(s.meta.get("mpris:artUrl")).is_empty()
        }))
    }
    // De un archivo, los bytes; de internet (Spotify), la dirección: la baja el servidor.
    fn tapa(&mut self) -> R {
        let url = self.sesion()?.map(|s| texto(s.meta.get("mpris:artUrl"))).unwrap_or_default();
        if let Some(f) = url.strip_prefix("file://") {
            let f = desescapar(f);
            if std::fs::metadata(&f)?.len() > TAPA_MAX { return Err(Falla::nueva("tapa muy grande")); }
            let b = std::fs::read(&f)?;
            return Ok(json!({ "tipo": tipo(&b).ok_or(Falla::nueva("no es una imagen"))?, "b64": base64::engine::general_purpose::STANDARD.encode(b) }));
        }
        if let Some((cab, datos)) = url.strip_prefix("data:").and_then(|d| d.split_once(";base64,")) {
            return Ok(json!({ "tipo": cab, "b64": datos }));
        }
        if url.starts_with("https://") { return Ok(json!({ "url": url.replace("https://open.spotify.com/image/", "https://i.scdn.co/image/") })); }
        Err(Falla::nueva("sin tapa"))
    }
    fn accion(&mut self, a: &str, pos: i64) -> R {
        let Some(s) = self.sesion()? else { return Err(Falla::nueva("sin sesión")) };
        let bus = self.bus()?;
        let j = Proxy::new(&bus, s.bus.clone(), RUTA, JUGADOR)?;
        let hecho = match a {
            "toggle" => j.call_method("PlayPause", &()),
            "play" => j.call_method("Play", &()),
            "pause" => j.call_method("Pause", &()),
            "next" => j.call_method("Next", &()),
            "prev" => j.call_method("Previous", &()),
            "seek" => {
                let us = pos.max(0) * 1000;
                let pista = match s.meta.get("mpris:trackid").map(|v| plano(v)) {
                    Some(V::ObjectPath(o)) => Some(o.to_string()),
                    Some(V::Str(t)) if t.starts_with('/') => Some(t.to_string()),
                    _ => None,
                }.and_then(|t| zbus::zvariant::OwnedObjectPath::try_from(t).ok());
                match pista {
                    Some(t) => j.call_method("SetPosition", &(t, us)),
                    None => j.call_method("Seek", &(us - numero(s.p.get("Position")),)),
                }
            }
            _ => return Err(Falla::nueva("acción desconocida")),
        };
        Ok(json!({ "hecho": hecho.is_ok() }))
    }

    // ---------- Notificaciones ----------
    fn notif(&mut self) -> R {
        if !self.monitor {
            // Una conexión aparte: la que mira no puede pedir nada.
            let bus = Connection::session()?;
            let reglas = [
                "type='method_call',interface='org.freedesktop.Notifications',member='Notify'",
                "type='method_call',interface='org.gtk.Notifications',member='AddNotification'",
            ];
            let r = bus.call_method(Some("org.freedesktop.DBus"), "/org/freedesktop/DBus", Some("org.freedesktop.DBus.Monitoring"), "BecomeMonitor", &(&reglas[..], 0u32));
            if let Err(e) = r {
                eprintln!("notificaciones: {e}");
                return Ok(json!({ "acceso": "Denied", "lista": [] }));
            }
            let avisos = self.avisos.clone();
            std::thread::spawn(move || {
                for m in MessageIterator::from(&bus).flatten() {
                    if let Some(a) = de_mensaje(&m) { avisos.lock().unwrap().sumar(a); }
                }
                std::process::exit(1); // se cortó D-Bus: el servidor lo vuelve a abrir
            });
            self.monitor = true;
        }
        Ok(json!({ "acceso": "Allowed", "lista": self.avisos.lock().unwrap().lista() }))
    }
}

#[derive(Clone, PartialEq, Debug)]
struct Aviso { app: String, id: String, titulo: String, texto: String }
#[derive(Default)]
struct Avisos { l: Vec<(u64, Instant, Aviso)>, ultimo: u64 }
impl Avisos {
    // GNOME se reenvía a sí mismo algunos avisos: el mismo, casi junto, cuenta una vez. Uno que se actualiza sin cambiar el texto, también.
    fn sumar(&mut self, a: Aviso) {
        self.l.retain(|x| x.1.elapsed() < Duration::from_secs(120));
        if self.l.iter().any(|x| x.1.elapsed() < Duration::from_secs(2) && x.2.titulo == a.titulo && x.2.texto == a.texto) { return; }
        let ahora = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
        self.ultimo = ahora.max(self.ultimo + 1); // la hora sirve de número: no se repite al volver a abrir el ayudante
        self.l.push((self.ultimo, Instant::now(), a));
        if self.l.len() > 30 { self.l.remove(0); }
    }
    fn lista(&mut self) -> Value {
        self.l.retain(|x| x.1.elapsed() < Duration::from_secs(120));
        self.l.iter().map(|(n, _, a)| json!({ "nid": n, "app": corto(&a.app, 80), "aumid": corto(&a.id, 200), "titulo": corto(&a.titulo, 200), "texto": corto(&a.texto, 600), "t": n })).collect()
    }
}
fn corto(s: &str, n: usize) -> String { s.chars().take(n).collect() }

fn de_mensaje(m: &zbus::Message) -> Option<Aviso> {
    let cab = m.header();
    let cuerpo = m.body();
    match cab.member()?.as_str() {
        "Notify" => {
            #[allow(clippy::type_complexity)]
            let (app, _, _, titulo, texto_, _, pistas, _): (String, u32, String, String, String, Vec<String>, HashMap<String, OwnedValue>, i32) = cuerpo.deserialize().ok()?;
            de_notify(app, titulo, texto_, texto(pistas.get("desktop-entry")), pistas.contains_key("x-canonical-private-synchronous") || pistas.contains_key("synchronous"))
        }
        "AddNotification" => {
            let (id, _, d): (String, String, HashMap<String, OwnedValue>) = cuerpo.deserialize().ok()?;
            let nombre = nombre_de(&id).unwrap_or_else(|| id.rsplit('.').next().unwrap_or("").to_string());
            de_notify(nombre, texto(d.get("title")), texto(d.get("body")), id, false)
        }
        _ => None,
    }
}
// osd: los carteles de volumen y brillo se muestran como avisos, y no lo son.
fn de_notify(app: String, titulo: String, cuerpo: String, id: String, osd: bool) -> Option<Aviso> {
    if osd || (titulo.trim().is_empty() && cuerpo.trim().is_empty()) || app == "Dockit" { return None; }
    let id = id.trim_end_matches(".desktop").to_string();
    let app = if app.is_empty() || app == "notify-send" { nombre_de(&id).unwrap_or(app) } else { app };
    Some(Aviso { app, titulo: titulo.trim().to_string(), texto: sin_marcas(&cuerpo).trim().to_string(), id })
}
/// El nombre de una app por su .desktop.
fn nombre_de(id: &str) -> Option<String> {
    if id.is_empty() || id.contains('/') { return None; }
    let casa = std::env::var("XDG_DATA_HOME").unwrap_or_else(|_| format!("{}/.local/share", std::env::var("HOME").unwrap_or_default()));
    let dirs = std::env::var("XDG_DATA_DIRS").unwrap_or_else(|_| "/usr/local/share:/usr/share".into());
    std::iter::once(casa.as_str()).chain(dirs.split(':')).find_map(|d| {
        let s = std::fs::read_to_string(format!("{d}/applications/{id}.desktop")).ok()?;
        s.lines().find_map(|l| l.strip_prefix("Name=")).map(|n| n.trim().to_string())
    })
}
// El texto de un aviso puede traer <b>, <i>, <a> y <img>, y las entidades de HTML.
fn sin_marcas(s: &str) -> String {
    let mut r = String::with_capacity(s.len());
    let mut resto = s;
    while let Some(i) = resto.find('<') {
        r.push_str(&resto[..i]);
        let sigue = &resto[i + 1..];
        let marca = sigue.starts_with(|c: char| c.is_ascii_alphabetic() || c == '/');
        match sigue.find('>') {
            Some(f) if marca => {
                if sigue[..f].to_lowercase().starts_with("br") { r.push('\n'); }
                resto = &sigue[f + 1..];
            }
            _ => {
                r.push('<');
                resto = sigue;
            }
        }
    }
    r.push_str(resto);
    r.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&#39;", "'").replace("&amp;", "&")
}

/// %C3%B1 → ñ
pub fn desescapar(s: &str) -> String {
    let b = s.as_bytes();
    let mut r = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        let hex = (b[i] == b'%').then(|| s.get(i + 1..i + 3)).flatten().and_then(|h| u8::from_str_radix(h, 16).ok());
        r.push(hex.unwrap_or(b[i]));
        i += if hex.is_some() { 3 } else { 1 };
    }
    String::from_utf8_lossy(&r).into_owned()
}
fn tipo(b: &[u8]) -> Option<&'static str> {
    if b.starts_with(b"\x89PNG") { Some("image/png") }
    else if b.starts_with(b"\xff\xd8") { Some("image/jpeg") }
    else if b.starts_with(b"GIF8") { Some("image/gif") }
    else if b.len() > 12 && &b[..4] == b"RIFF" && &b[8..12] == b"WEBP" { Some("image/webp") }
    else { None }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    #[test]
    fn marcas() {
        assert_eq!(sin_marcas("<b>Ana</b>: 2 < 3 &amp; <a href=\"x\">link</a><br/>fin"), "Ana: 2 < 3 & link\nfin");
        assert_eq!(sin_marcas("a <3 b &lt;b&gt;"), "a <3 b <b>");
    }
    #[test]
    fn rutas() {
        assert_eq!(desescapar("/tmp/%C3%B1and%C3%BA%20x%"), "/tmp/ñandú x%");
        assert_eq!(desescapar("%ñ"), "%ñ");
    }
    #[test]
    fn repetidos() {
        let mut a = Avisos::default();
        let x = Aviso { app: "A".into(), id: "".into(), titulo: "t".into(), texto: "x".into() };
        a.sumar(x.clone());
        a.sumar(x.clone());
        a.sumar(Aviso { texto: "y".into(), ..x });
        let l = a.lista();
        assert_eq!(l.as_array().unwrap().len(), 2);
        assert!(l[0]["nid"].as_u64() < l[1]["nid"].as_u64());
    }
    #[test]
    fn carteles() {
        assert!(de_notify("x".into(), "Volumen".into(), "".into(), "".into(), true).is_none());
        assert!(de_notify("x".into(), " ".into(), "".into(), "".into(), false).is_none());
        assert_eq!(de_notify("Chat".into(), "Ana".into(), "hola".into(), "org.x.Chat.desktop".into(), false).unwrap().id, "org.x.Chat");
    }
}
