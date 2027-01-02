// Los ayudantes. Medios y audio: una línea JSON por pedido en la entrada, una por respuesta en la salida, con el mismo id. Control y batería
// tienen su propia forma, la de los de C#. Terminan al cerrarse la entrada.
mod audio;
mod bateria;
mod control;
mod medios;
pub use medios::desescapar;

use serde_json::{json, Value};
use std::io::{BufRead, Write};

pub fn correr(args: &[String]) -> i32 {
    match args.first().map(String::as_str) {
        Some("medios") => {
            let mut m = medios::Medios::nuevo();
            atender(move |op, p| m.pedido(op, p))
        }
        Some("audio") => {
            let mut a = audio::Audio::nuevo();
            atender(move |op, p| a.pedido(op, p))
        }
        Some("control") => control::correr(&args[1..]),
        Some("bateria") => bateria::correr(),
        otro => {
            eprintln!("Ayudante desconocido: {}", otro.unwrap_or("(ninguno)"));
            2
        }
    }
}

/// Lo que salió mal: el texto para quien usa Dockit y un código para el servidor.
pub struct Falla(pub String, pub &'static str);
impl Falla {
    pub fn nueva(s: impl ToString) -> Self { Falla(s.to_string(), "system_error") }
}
impl<E: std::error::Error> From<E> for Falla {
    fn from(e: E) -> Self { Falla(e.to_string(), "system_error") }
}
pub type R = Result<Value, Falla>;

fn atender(mut f: impl FnMut(&str, &Value) -> R) -> i32 {
    decir(&json!({ "ready": true }));
    for linea in std::io::stdin().lock().lines() {
        let Ok(linea) = linea else { break };
        let Ok(p) = serde_json::from_str::<Value>(&linea) else { continue };
        let mut r = match f(p["op"].as_str().unwrap_or(""), &p) {
            Ok(mut v) => {
                v["ok"] = json!(true);
                v
            }
            Err(Falla(texto, codigo)) => json!({ "ok": false, "error": texto, "code": codigo }),
        };
        r["id"] = p["id"].clone();
        if !decir(&r) { break; }
    }
    0
}
fn decir(v: &Value) -> bool {
    let mut s = std::io::stdout().lock();
    writeln!(s, "{v}").and_then(|_| s.flush()).is_ok()
}
