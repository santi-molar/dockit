// dockit-ayudante: lo que el servidor le pregunta al sistema. Es otro programa que la app (src/app) para no cargar GTK ni WebKit.
//   dockit-ayudante ayudante <nombre>          mismos pedidos y respuestas que los ayudantes de Windows (ayudantes/).
//   dockit-ayudante accion|elegir|silueta      órdenes sueltas (ordenes.rs, silueta.rs)
mod ayudantes;
mod ordenes;
mod portal;
mod silueta;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let codigo = match args.first().map(String::as_str) {
        Some("ayudante") => ayudantes::correr(&args[1..]),
        Some("accion") => ordenes::accion(args.get(1)),
        Some("elegir") => ordenes::elegir(),
        Some("silueta") => silueta::correr(),
        Some("--version") => {
            println!("{}", env!("DOCKIT_V"));
            0
        }
        _ => {
            eprintln!("Uso: dockit-ayudante ayudante <nombre>");
            2
        }
    };
    std::process::exit(codigo);
}
