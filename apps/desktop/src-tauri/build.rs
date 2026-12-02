fn main() {
    // Si cambia un ícono, el ejecutable se vuelve a compilar con el nuevo (si no, Cargo reutiliza el recurso viejo).
    println!("cargo:rerun-if-changed=icons");
    tauri_build::build()
}
