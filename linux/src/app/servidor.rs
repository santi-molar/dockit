// El servidor: node server/index.js con DOCKIT_APP=1. Por su salida llegan líneas «@dockit {json}» (server/app.js); lo demás va al registro.
use crate::casa::{en_la_app, Lugar};
use serde_json::Value;
use std::fs::{File, OpenOptions};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::PathBuf;
use std::process::{ChildStdin, Command, Stdio};
use std::sync::{Arc, Condvar, Mutex};
use std::time::Duration;

const TOPE: u64 = 1048576;
const CANAL: &str = "@dockit ";

pub struct Servidor {
    raiz: PathBuf,
    datos: PathBuf,
    vivo: Mutex<Option<Vivo>>,
    termino: Condvar,
    registro: Mutex<Option<File>>,
}
struct Vivo { pid: u32, entrada: Option<ChildStdin>, pedido: bool } // pedido: se le pidió que cierre

impl Servidor {
    pub fn nuevo(l: &Lugar) -> Arc<Servidor> {
        Arc::new(Servidor { raiz: l.raiz.clone(), datos: l.datos.clone(), vivo: Mutex::new(None), termino: Condvar::new(), registro: Mutex::new(None) })
    }
    pub fn archivo_registro(&self) -> PathBuf { self.datos.join("dockit.log") }
    fn node(&self) -> Option<PathBuf> {
        let propio = self.raiz.join("node");
        if propio.is_file() { return Some(propio); }
        std::env::split_paths(&std::env::var_os("PATH")?).map(|d| d.join("node")).find(|f| f.is_file())
    }
    /// false si no hay Node.
    pub fn iniciar(self: &Arc<Self>) -> bool {
        let Some(node) = self.node() else { return false };
        self.abrir_registro();
        let mut c = Command::new(node);
        c.arg(self.raiz.join("server/index.js")).current_dir(&self.raiz).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).env("DOCKIT_APP", "1");
        if let Ok(e) = std::env::current_exe().and_then(|e| e.canonicalize()) { c.env("DOCKIT_APP_EXE", e); }
        let Ok(mut h) = c.spawn() else { return false };
        *self.vivo.lock().unwrap() = Some(Vivo { pid: h.id(), entrada: h.stdin.take(), pedido: false });
        let (sale, falla) = (h.stdout.take().unwrap(), h.stderr.take().unwrap());
        let yo = self.clone();
        std::thread::spawn(move || yo.leer(falla, false));
        let yo = self.clone();
        std::thread::spawn(move || {
            yo.leer(sale, true); // hasta que termina: el último mensaje sale antes que el aviso de que terminó
            let _ = h.wait();
            let pedido = yo.vivo.lock().unwrap().take().is_none_or(|v| v.pedido);
            yo.termino.notify_all();
            if !pedido { en_la_app(|a| a.termino()); }
        });
        true
    }
    fn leer(&self, de: impl Read, canal: bool) {
        for l in BufReader::new(de).split(b'\n').map_while(Result::ok) {
            let l = String::from_utf8_lossy(&l);
            if let Some(m) = l.strip_prefix(CANAL).filter(|_| canal) {
                if let Ok(m) = serde_json::from_str::<Value>(m) { en_la_app(move |a| a.recibir(m)); }
                continue;
            }
            self.anotar(&l);
        }
    }
    fn anotar(&self, l: &str) {
        let lleno = {
            let mut r = self.registro.lock().unwrap();
            let Some(f) = r.as_mut() else { return };
            let _ = writeln!(f, "{l}");
            let lleno = f.metadata().is_ok_and(|m| m.len() > TOPE);
            if lleno { *r = None; }
            lleno
        };
        if lleno { self.abrir_registro(); }
    }
    // Al pasar 1 MB se guarda como .anterior y empieza otro.
    fn abrir_registro(&self) {
        let mut r = self.registro.lock().unwrap();
        if r.is_some() { return; }
        let f = self.archivo_registro();
        let _ = std::fs::create_dir_all(&self.datos);
        if std::fs::metadata(&f).is_ok_and(|m| m.len() > TOPE) { let _ = std::fs::rename(&f, self.datos.join("dockit.log.anterior")); }
        *r = OpenOptions::new().append(true).create(true).open(f).ok();
        if let (Some(r), Ok(h)) = (r.as_mut(), gtk::glib::DateTime::now_local().and_then(|d| d.format("%Y-%m-%d %H:%M:%S"))) { let _ = writeln!(r, "--- {h}"); }
    }
    /// Una línea para el servidor (server/app.js, alRecibir).
    pub fn decir(&self, v: &Value) {
        if let Some(e) = self.vivo.lock().unwrap().as_mut().and_then(|v| v.entrada.as_mut()) { let _ = writeln!(e, "{v}").and_then(|_| e.flush()); }
    }
    /// Cierra su entrada, que con eso termina solo; si en 4 s no terminó, se lo corta.
    pub fn cerrar(&self) {
        let mut v = self.vivo.lock().unwrap();
        let Some(s) = v.as_mut() else { return };
        s.pedido = true;
        s.entrada = None;
        let pid = s.pid;
        let (v, r) = self.termino.wait_timeout_while(v, Duration::from_secs(4), |v| v.is_some()).unwrap();
        drop(v);
        if r.timed_out() { unsafe { libc::kill(pid as i32, libc::SIGKILL); } }
    }
}
