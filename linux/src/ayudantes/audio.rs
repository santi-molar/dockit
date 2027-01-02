// El mezclador, por el protocolo de PulseAudio (también lo habla PipeWire). Operaciones: list, volume, mute, devices y setdefault,
// como server/modules/audio/mixer.cs. Las apps se agrupan por programa; el volumen es el que muestra el sistema, de 0 a 100.
use super::{Falla, R};
use libpulse_binding as pulse;
use pulse::callbacks::ListResult;
use pulse::context::{Context, FlagSet, State};
use pulse::mainloop::standard::{IterateResult, Mainloop};
use pulse::operation::{Operation, State as Op};
use pulse::proplist::{properties as prop, Proplist};
use pulse::volume::{ChannelVolumes, Volume};
use serde_json::{json, Value};
use std::cell::{Cell, RefCell};
use std::rc::Rc;
use std::time::{Duration, Instant};

const SIN_SESION: &str = "La aplicación ya no tiene una sesión de audio";

pub struct Audio { con: Option<(Mainloop, Context)> }

struct Entrada { indice: u32, clave: String, nombre: String, vol: ChannelVolumes, mudo: bool, activa: bool, fija: bool }
struct Salida { nombre: String, desc: String, vol: ChannelVolumes, mudo: bool, puerto: bool }

fn conocida(k: &str) -> Option<&'static str> {
    Some(match k {
        "spotify" => "Spotify", "chrome" | "google-chrome" => "Google Chrome", "chromium" | "chromium-browser" => "Chromium", "msedge" => "Microsoft Edge",
        "firefox" | "firefox-bin" | "firefox-esr" => "Firefox", "discord" | "discordcanary" => "Discord", "vesktop" => "Vesktop", "vlc" => "VLC", "brave" => "Brave", "opera" => "Opera",
        "steam" => "Steam", "zoom" => "Zoom", "telegram-desktop" => "Telegram", "mpv" => "mpv",
        _ => return None,
    })
}
// La clave tiene que ser la misma cada vez que se abre el programa: su ejecutable o, si no lo dice, su nombre.
fn quien(p: &Proplist) -> (String, String) {
    let v = |k: &str| p.get_str(k).unwrap_or_default().trim().to_string();
    if v(prop::MEDIA_ROLE) == "event" { return ("system".into(), "Sonidos del sistema".into()); }
    let nombre = v(prop::APPLICATION_NAME);
    let mut bin = v(prop::APPLICATION_PROCESS_BINARY).rsplit('/').next().unwrap_or("").to_lowercase();
    // Lo que abre a otro no dice qué programa es.
    if matches!(bin.as_str(), "wine64-preloader" | "wine-preloader" | "python3" | "electron" | "java" | "bwrap" | "pipewire" | "pw-cat") { bin = nombre.to_lowercase(); }
    if bin.is_empty() { bin = if nombre.is_empty() { v(prop::MEDIA_NAME).to_lowercase() } else { nombre.to_lowercase() }; }
    let bin: String = bin.chars().filter(|c| !c.is_control() && *c != '"' && *c != '\\').take(80).collect();
    let nombre = conocida(&bin).map(str::to_string).unwrap_or(if nombre.is_empty() { bin.clone() } else { nombre });
    if bin.is_empty() { ("pid:0".into(), "Sesión sin proceso".into()) } else { (bin, nombre) }
}
fn por_ciento(v: &ChannelVolumes) -> u32 { ((v.max().0 as f64 / Volume::NORMAL.0 as f64 * 100.0).round() as u32).min(100) }
// Conserva el balance entre los canales.
fn a(v: &ChannelVolumes, p: f64) -> ChannelVolumes {
    let mut r = *v;
    let n = Volume((Volume::NORMAL.0 as f64 * p / 100.0).round() as u32);
    if r.max().0 == 0 { r.set(r.len(), n); } else { r.scale(n); }
    r
}

impl Audio {
    pub fn nuevo() -> Self { Audio { con: None } }

    pub fn pedido(&mut self, op: &str, p: &Value) -> R {
        self.conectar()?;
        let clave = p["key"].as_str().unwrap_or("");
        match op {
            "list" => self.lista(),
            "devices" => self.salidas(),
            "volume" => {
                let v = p["volume"].as_f64().filter(|v| (0.0..=100.0).contains(v)).ok_or(Falla::nueva("volumen fuera de rango"))?;
                if clave == "master" {
                    let s = self.principal()?;
                    let n = a(&s.vol, v);
                    self.hacer(|c, l| c.introspect().set_sink_volume_by_name(&s.nombre, &n, Some(l)))?;
                    return Ok(json!({}));
                }
                self.cada(clave, |c, e, l| c.introspect().set_sink_input_volume(e.indice, &a(&e.vol, v), Some(l)))
            }
            "mute" => {
                let m = p["mute"].as_bool().unwrap_or(false);
                if clave == "master" {
                    let s = self.principal()?;
                    self.hacer(|c, l| c.introspect().set_sink_mute_by_name(&s.nombre, m, Some(l)))?;
                    return Ok(json!({}));
                }
                self.cada(clave, |c, e, l| c.introspect().set_sink_input_mute(e.indice, m, Some(l)))
            }
            "setdefault" => self.elegir(clave),
            _ => Err(Falla::nueva("operación no permitida")),
        }
    }

    // ---------- La conexión ----------
    fn conectar(&mut self) -> Result<(), Falla> {
        if let Some((m, c)) = &mut self.con {
            // Al día con lo que pasó desde el último pedido (se puede haber reiniciado el servicio de sonido).
            while let IterateResult::Success(n) = m.iterate(false) { if n == 0 { break; } }
            if c.get_state() == State::Ready { return Ok(()); }
            self.con = None;
        }
        let mal = || Falla::nueva("No se pudo conectar con el sonido de la PC");
        let mut m = Mainloop::new().ok_or_else(mal)?;
        let mut c = Context::new(&m, "Dockit").ok_or_else(mal)?;
        c.connect(None, FlagSet::NOAUTOSPAWN, None).map_err(|_| mal())?;
        let fin = Instant::now() + Duration::from_secs(4);
        loop {
            Self::vuelta(&mut m)?;
            match c.get_state() {
                State::Ready => break,
                State::Failed | State::Terminated => return Err(mal()),
                _ if Instant::now() > fin => return Err(mal()),
                _ => {}
            }
        }
        self.con = Some((m, c));
        Ok(())
    }
    fn vuelta(m: &mut Mainloop) -> Result<(), Falla> {
        match m.iterate(false) {
            IterateResult::Success(0) => std::thread::sleep(Duration::from_millis(2)),
            IterateResult::Success(_) => {}
            _ => return Err(Falla::nueva("Se cortó la conexión con el sonido de la PC")),
        }
        Ok(())
    }
    fn esperar<T: ?Sized>(&mut self, op: Operation<T>) -> Result<(), Falla> {
        let fin = Instant::now() + Duration::from_secs(3);
        let (m, c) = self.con.as_mut().unwrap();
        while op.get_state() == Op::Running {
            Self::vuelta(m)?;
            if c.get_state() != State::Ready || Instant::now() > fin { return Err(Falla::nueva("El sonido de la PC no respondió")); }
        }
        Ok(())
    }
    // Una orden: falla si el servicio la rechaza.
    fn hacer(&mut self, f: impl FnOnce(&mut Context, Box<dyn FnMut(bool)>) -> Operation<dyn FnMut(bool)>) -> Result<(), Falla> {
        let bien = Rc::new(Cell::new(false));
        let b = bien.clone();
        let op = f(&mut self.con.as_mut().unwrap().1, Box::new(move |x| b.set(x)));
        self.esperar(op)?;
        if bien.get() { Ok(()) } else { Err(Falla::nueva("El sistema rechazó el cambio")) }
    }

    // ---------- Lecturas ----------
    fn predeterminada(&mut self) -> Result<Option<String>, Falla> {
        let r = Rc::new(RefCell::new(None));
        let r2 = r.clone();
        let op = self.con.as_ref().unwrap().1.introspect().get_server_info(move |i| *r2.borrow_mut() = i.default_sink_name.as_ref().map(|s| s.to_string()));
        self.esperar(op)?;
        let x = r.borrow_mut().take();
        Ok(x)
    }
    fn todas(&mut self) -> Result<Vec<Salida>, Falla> {
        let r = Rc::new(RefCell::new(Vec::new()));
        let r2 = r.clone();
        let op = self.con.as_ref().unwrap().1.introspect().get_sink_info_list(move |x| {
            if let ListResult::Item(s) = x {
                let no = pulse::def::PortAvailable::No;
                r2.borrow_mut().push(Salida {
                    nombre: s.name.as_deref().unwrap_or("").to_string(), desc: s.description.as_deref().unwrap_or("Dispositivo sin nombre").to_string(), vol: s.volume, mudo: s.mute,
                    // Una ficha sin nada enchufado no es una salida.
                    puerto: s.ports.is_empty() || s.ports.iter().any(|p| p.available != no),
                });
            }
        });
        self.esperar(op)?;
        let x = std::mem::take(&mut *r.borrow_mut());
        Ok(x)
    }
    fn principal(&mut self) -> Result<Salida, Falla> {
        let d = self.predeterminada()?;
        self.todas()?.into_iter().find(|s| Some(&s.nombre) == d.as_ref()).ok_or(Falla("No hay una salida de audio".into(), "not_found"))
    }
    fn entradas(&mut self) -> Result<Vec<Entrada>, Falla> {
        let r = Rc::new(RefCell::new(Vec::new()));
        let r2 = r.clone();
        let op = self.con.as_ref().unwrap().1.introspect().get_sink_input_info_list(move |x| {
            if let ListResult::Item(e) = x {
                let (clave, nombre) = quien(&e.proplist);
                r2.borrow_mut().push(Entrada { indice: e.index, clave, nombre, vol: e.volume, mudo: e.mute, activa: !e.corked, fija: !e.has_volume || !e.volume_writable });
            }
        });
        self.esperar(op)?;
        let x = std::mem::take(&mut *r.borrow_mut());
        Ok(x)
    }
    fn lista(&mut self) -> R {
        let mut l: Vec<(String, String, u32, bool, bool, u32)> = Vec::new();
        for e in self.entradas()? {
            if e.fija { continue; }
            let v = por_ciento(&e.vol);
            match l.iter_mut().find(|x| x.0 == e.clave) {
                Some(g) => {
                    g.2 = g.2.max(v);
                    g.3 &= e.mudo;
                    g.4 |= e.activa;
                    g.5 += 1;
                }
                None => l.push((e.clave, e.nombre, v, e.mudo, e.activa, 1)),
            }
        }
        let (master, avisos) = match self.principal() {
            Ok(s) => (json!({ "volume": por_ciento(&s.vol), "muted": s.mudo }), vec![]),
            Err(e) => (Value::Null, vec![format!("Volumen general no disponible: {}", e.0)]),
        };
        let s: Vec<Value> = l.into_iter().map(|g| json!({ "key": g.0, "name": g.1, "volume": g.2, "muted": g.3, "active": g.4, "count": g.5, "note": null })).collect();
        Ok(json!({ "master": master, "sessions": s, "warnings": avisos }))
    }
    fn cada(&mut self, clave: &str, f: impl Fn(&mut Context, &Entrada, Box<dyn FnMut(bool)>) -> Operation<dyn FnMut(bool)>) -> R {
        let l: Vec<Entrada> = self.entradas()?.into_iter().filter(|e| e.clave == clave && !e.fija).collect();
        if l.is_empty() { return Err(Falla(SIN_SESION.into(), "not_found")); }
        for e in &l { self.hacer(|c, listo| f(c, e, listo))?; }
        Ok(json!({}))
    }
    fn salidas(&mut self) -> R {
        let d = self.predeterminada()?;
        let l: Vec<Value> = self.todas()?.into_iter().filter(|s| s.puerto || Some(&s.nombre) == d.as_ref()).map(|s| json!({ "id": s.nombre, "name": s.desc, "default": Some(&s.nombre) == d.as_ref() })).collect();
        Ok(json!({ "default": d, "devices": l }))
    }
    // Lo que está sonando se pasa a la nueva, como hace Windows.
    fn elegir(&mut self, id: &str) -> R {
        if !self.todas()?.iter().any(|s| s.nombre == id) { return Err(Falla("El dispositivo ya no está disponible".into(), "not_found")); }
        self.hacer(|c, l| c.set_default_sink(id, l))?;
        for e in self.entradas()? { let _ = self.hacer(|c, l| c.introspect().move_sink_input_by_name(e.indice, id, Some(l))); }
        for _ in 0..20 {
            if self.predeterminada()?.as_deref() == Some(id) { return Ok(json!({ "default": id })); }
            std::thread::sleep(Duration::from_millis(25));
        }
        Err(Falla::nueva("El sistema no confirmó el cambio de dispositivo"))
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    fn p(l: &[(&str, &str)]) -> Proplist {
        let mut r = Proplist::new().unwrap();
        for (k, v) in l { r.set_str(k, v).unwrap(); }
        r
    }
    #[test]
    fn nombres() {
        assert_eq!(quien(&p(&[(prop::APPLICATION_PROCESS_BINARY, "Discord"), (prop::APPLICATION_NAME, "WEBRTC VoiceEngine")])), ("discord".into(), "Discord".into()));
        assert_eq!(quien(&p(&[(prop::APPLICATION_NAME, "Juego \"raro\"")])).0, "juego raro");
        assert_eq!(quien(&p(&[(prop::MEDIA_ROLE, "event"), (prop::APPLICATION_NAME, "x")])).0, "system");
        assert_eq!(quien(&p(&[])).0, "pid:0");
    }
    #[test]
    fn balance() {
        let mut v = ChannelVolumes::default();
        v.set(2, Volume::NORMAL);
        assert_eq!(por_ciento(&a(&v, 35.0)), 35);
        let cero = a(&v, 0.0);
        assert_eq!(por_ciento(&a(&cero, 50.0)), 50);
    }
}
