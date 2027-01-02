// La versión sale de package.json, como en Windows; las pruebas de paquetes la cambian con DOCKIT_VERSION.
fn main() {
    println!("cargo:rerun-if-changed=../package.json");
    println!("cargo:rerun-if-env-changed=DOCKIT_VERSION");
    let p = std::fs::read_to_string("../package.json").unwrap_or_default();
    let v = std::env::var("DOCKIT_VERSION").ok().or_else(|| p.split("\"version\"").nth(1).and_then(|x| x.split('"').nth(1)).map(str::to_string)).unwrap_or_default();
    println!("cargo:rustc-env=DOCKIT_V={v}");
}
