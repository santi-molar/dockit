// El ícono automático de un acceso o de un aviso: de una imagen, un PNG de 128 × 128 y su color de fondo. Es server/modules/sistema/silueta.cs
// en Rust, y tiene que decidir lo mismo. En orden: si es de un solo color sobre transparente, su silueta en blanco; si es un dibujo sobre un
// fondo liso, el dibujo en blanco sobre ese color; si no se separan bien, el original, a color.
// Entra en SD_ICON_SRC; sale en SD_ICON_DST y su color, en SD_ICON_DST.color. Termina con 0 si lo hizo.
use image::{imageops, ImageFormat, Rgba, RgbaImage};
use std::collections::HashMap;

const N: usize = 128;
const T: usize = N * N;
type C3 = [f64; 3];
struct Grupo { n: f64, c: C3 }

pub fn correr() -> i32 {
    let (Ok(src), Ok(dst)) = (std::env::var("SD_ICON_SRC"), std::env::var("SD_ICON_DST")) else { return 2 };
    match abrir(&src).and_then(|im| procesar(&im)) {
        Some((png, color)) if png.save_with_format(&dst, ImageFormat::Png).is_ok() && std::fs::write(format!("{dst}.color"), &color).is_ok() => 0,
        _ => 2,
    }
}

fn abrir(ruta: &str) -> Option<RgbaImage> {
    let b = std::fs::read(ruta).ok()?;
    if let Ok(f) = image::guess_format(&b) {
        // De un .ico, la biblioteca elige la más grande.
        return image::load_from_memory_with_format(&b, f).ok().map(|i| i.to_rgba8());
    }
    // SVG, también comprimido (.svgz). Sin letras: un ícono con texto suelto sale sin él.
    let arbol = resvg::usvg::Tree::from_data(&b, &Default::default()).ok()?;
    let t = arbol.size();
    let e = 256.0 / t.width().max(t.height());
    let (w, h) = ((t.width() * e).round().max(1.0) as u32, (t.height() * e).round().max(1.0) as u32);
    let mut m = resvg::tiny_skia::Pixmap::new(w, h)?;
    resvg::render(&arbol, resvg::tiny_skia::Transform::from_scale(e, e), &mut m.as_mut());
    let px = m.pixels().iter().flat_map(|p| { let c = p.demultiply(); [c.red(), c.green(), c.blue(), c.alpha()] }).collect();
    RgbaImage::from_raw(w, h, px)
}

fn dist(a: &C3, b: &C3) -> f64 { ((a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2) + (a[2] - b[2]).powi(2)).sqrt() }
fn color3(p: &Rgba<u8>) -> C3 { [p[0] as f64, p[1] as f64, p[2] as f64] }
fn lineal(v: f64) -> f64 { let v = v / 255.0; if v <= 0.03928 { v / 12.92 } else { ((v + 0.055) / 1.055).powf(2.4) } }
fn luz(c: &C3) -> f64 { lineal(c[0]) * 0.2126 + lineal(c[1]) * 0.7152 + lineal(c[2]) * 0.0722 }
// Hasta que el blanco se lea encima.
fn bajar(mut c: C3) -> C3 {
    for _ in 0..14 { if luz(&c) <= 0.3 { break; } c = c.map(|v| v * 0.88); }
    c
}
fn byte(v: f64) -> u8 { (v + 0.5).floor().clamp(0.0, 255.0) as u8 }
fn hex(c: C3) -> String { format!("#{:02x}{:02x}{:02x}", byte(c[0]), byte(c[1]), byte(c[2])) }
fn viveza(c: &C3) -> f64 { c[0].max(c[1]).max(c[2]) - c[0].min(c[1]).min(c[2]) }

// Los colores de lo que cumple cual, juntando los parecidos; del que más tiene al que menos. Y cuántos puntos son.
fn grupos(px: &[Rgba<u8>], s: &[bool], cual: impl Fn(usize) -> bool) -> (Vec<Grupo>, f64) {
    let mut h: HashMap<u32, [f64; 4]> = HashMap::new();
    let mut n = 0.0;
    for k in 0..T {
        if !s[k] || !cual(k) { continue; }
        let p = px[k];
        n += 1.0;
        let z = h.entry(((p[0] as u32) >> 5) << 10 | ((p[1] as u32) >> 5) << 5 | (p[2] as u32) >> 5).or_default();
        z[0] += 1.0;
        for i in 0..3 { z[i + 1] += p[i] as f64; }
    }
    let mut l: Vec<(u32, [f64; 4])> = h.into_iter().collect();
    l.sort_by(|a, b| b.1[0].total_cmp(&a.1[0]).then(a.0.cmp(&b.0)));
    let mut r: Vec<Grupo> = Vec::new();
    for (_, z) in l {
        let c = [z[1] / z[0], z[2] / z[0], z[3] / z[0]];
        match r.iter_mut().find(|q| dist(&q.c, &c) < 48.0) {
            Some(e) => {
                for i in 0..3 { e.c[i] = (e.c[i] * e.n + c[i] * z[0]) / (e.n + z[0]); }
                e.n += z[0];
            }
            None => r.push(Grupo { n: z[0], c }),
        }
    }
    r.sort_by(|a, b| b.n.total_cmp(&a.n));
    (r, n)
}
// Ese rectángulo, centrado y entero en un cuadrado de 128 con ese margen.
fn encuadrar(src: &RgbaImage, x0: u32, y0: u32, w: u32, h: u32, margen: u32) -> RgbaImage {
    let e = (N as f64 - 2.0 * margen as f64) / w.max(h) as f64;
    let (dw, dh) = (((w as f64 * e).round() as u32).max(1), ((h as f64 * e).round() as u32).max(1));
    // El color se multiplica por la transparencia para que los bordes no tomen el de los puntos que no se ven.
    let mut r = image::Rgba32FImage::from_fn(w, h, |x, y| {
        let p = src.get_pixel(x0 + x, y0 + y);
        let a = p[3] as f32 / 255.0;
        Rgba([p[0] as f32 / 255.0 * a, p[1] as f32 / 255.0 * a, p[2] as f32 / 255.0 * a, a])
    });
    if (dw, dh) != (w, h) { r = imageops::resize(&r, dw, dh, imageops::FilterType::CatmullRom); }
    let mut d = RgbaImage::new(N as u32, N as u32);
    let (ox, oy) = ((N as u32 - dw) / 2, (N as u32 - dh) / 2);
    for (x, y, p) in r.enumerate_pixels() {
        let a = p[3].clamp(0.0, 1.0);
        let c = |v: f32| if a > 0.0 { (v / a * 255.0).round().clamp(0.0, 255.0) as u8 } else { 0 };
        d.put_pixel(ox + x, oy + y, Rgba([c(p[0]), c(p[1]), c(p[2]), (a * 255.0).round() as u8]));
    }
    d
}
// El dibujo, en blanco. None: no quedó nada.
fn dibujo(alfa: &[f64]) -> Option<RgbaImage> {
    let (mut x0, mut y0, mut x1, mut y1) = (N, N, 0, 0);
    for (k, a) in alfa.iter().enumerate() {
        if *a > 0.4 { x0 = x0.min(k % N); x1 = x1.max(k % N); y0 = y0.min(k / N); y1 = y1.max(k / N); }
    }
    if x0 == N { return None; }
    let b = RgbaImage::from_fn(N as u32, N as u32, |x, y| Rgba([255, 255, 255, byte(alfa[y as usize * N + x as usize] * 255.0)]));
    Some(encuadrar(&b, x0 as u32, y0 as u32, (x1 - x0 + 1) as u32, (y1 - y0 + 1) as u32, 5))
}

// El PNG y su fondo (con « color» atrás si es el original, y el color que manda en él). None: la imagen está vacía.
fn procesar(src: &RgbaImage) -> Option<(RgbaImage, String)> {
    let (mut x0, mut y0, mut x1, mut y1) = (u32::MAX, u32::MAX, 0, 0);
    for (x, y, p) in src.enumerate_pixels() {
        if p[3] > 60 { x0 = x0.min(x); x1 = x1.max(x); y0 = y0.min(y); y1 = y1.max(y); }
    }
    if x0 == u32::MAX { return None; }
    let color = encuadrar(src, x0, y0, x1 - x0 + 1, y1 - y0 + 1, 0);
    let px: Vec<Rgba<u8>> = color.pixels().copied().collect();
    let s: Vec<bool> = px.iter().map(|p| p[3] > 160).collect();
    let area = s.iter().filter(|x| **x).count() as f64;
    if area == 0.0 { return Some((color, "#26252b color".into())); }
    let p = profundidad(&s);
    let maciza = p.iter().filter(|x| **x as f64 > N as f64 * 0.14).count() as f64;
    let (g, n) = grupos(&px, &s, |_| true);
    if maciza / area > 0.3 && area / T as f64 > 0.45 {
        if let Some(r) = simbolo(&px, &s, &p, area) { return Some(r); }
    } else if g[0].n / n > 0.72 {
        let alfa: Vec<f64> = px.iter().map(|p| p[3] as f64 / 255.0).collect();
        if let Some(d) = dibujo(&alfa) { return Some((d, hex(bajar(g[0].c)))); }
    }
    // El color que manda en uno que va entero, para la inicial de los avisos: el vivo que más tiene; si casi no hay, el que más tiene.
    let manda = g.iter().find(|q| q.n / n > 0.08 && viveza(&q.c) > 60.0).unwrap_or(&g[0]).c;
    Some((color, format!("#26252b color {}", hex(bajar(manda)))))
}
// A cuántos puntos está cada uno del borde de la forma.
fn profundidad(s: &[bool]) -> Vec<u32> {
    let mut p = vec![0u32; T];
    for y in 0..N {
        for x in 0..N {
            let k = y * N + x;
            if s[k] { p[k] = 1 + (if x > 0 { p[k - 1] } else { 0 }).min(if y > 0 { p[k - N] } else { 0 }); }
        }
    }
    for y in (0..N).rev() {
        for x in (0..N).rev() {
            let k = y * N + x;
            if s[k] { p[k] = p[k].min(1 + (if x < N - 1 { p[k + 1] } else { 0 }).min(if y < N - 1 { p[k + N] } else { 0 })); }
        }
    }
    p
}
// Una forma maciza: el color que manda cerca del borde es el fondo, y lo que se diferencia, el dibujo. None: no se separan bien.
fn simbolo(px: &[Rgba<u8>], s: &[bool], p: &[u32], area: f64) -> Option<(RgbaImage, String)> {
    let l = N as f64;
    let (anillo, n) = grupos(px, s, |i| p[i] as f64 > l * 0.045 && (p[i] as f64) < l * 0.13);
    if anillo.is_empty() || anillo[0].n / n <= 0.5 { return None; }
    let f = anillo[0].c;
    let (g, m) = grupos(px, s, |i| p[i] as f64 > l * 0.045);
    let t = g.iter().find(|q| dist(&q.c, &f) > 90.0).filter(|q| q.n / area > 0.035)?.c;
    let v = [t[0] - f[0], t[1] - f[1], t[2] - f[2]];
    let v2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
    let (mut raro, mut cubre, mut medio) = (0.0, 0.0, 0.0);
    let mut alfa = vec![0.0; T];
    for k in 0..T {
        if !s[k] || p[k] as f64 <= l * 0.045 { continue; }
        let c = color3(&px[k]);
        let e = (((c[0] - f[0]) * v[0] + (c[1] - f[1]) * v[1] + (c[2] - f[2]) * v[2]) / v2).clamp(0.0, 1.0);
        if dist(&c, &[f[0] + v[0] * e, f[1] + v[1] * e, f[2] + v[2] * e]) > 62.0 { raro += 1.0; } // ni fondo ni dibujo: otro color
        let a = ((e - 0.25) / 0.5).clamp(0.0, 1.0);
        alfa[k] = a;
        if a > 0.5 { cubre += 1.0; }
        if a > 0.2 && a < 0.8 { medio += 1.0; }
    }
    if raro / m >= 0.1 || cubre / m <= 0.04 || cubre / m >= 0.62 || medio / m >= 0.13 { return None; }
    let d = dibujo(&alfa)?;
    // Fondo casi negro con un dibujo de color, o fondo claro con un dibujo más oscuro: va el color del dibujo.
    let del_dibujo = (luz(&f) < 0.02 && viveza(&t) > 60.0) || (luz(&f) > 0.3 && luz(&t) < luz(&f));
    Some((d, hex(bajar(if del_dibujo { t } else { f }))))
}
