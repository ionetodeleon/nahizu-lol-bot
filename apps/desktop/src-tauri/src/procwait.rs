//! Utilidades de procesos que NO dependen de Tauri (solo `std`), para poder probarlas solas en CI:
//! `rustc --test src/procwait.rs -o /tmp/procwait-tests && /tmp/procwait-tests`.
//!
//! Se usan al actualizar: en Windows el instalador no puede sobrescribir `node.exe` (el sidecar) mientras el server siga vivo,
//! así que antes hay que matar el proceso (y sus hijos) y esperar a que suelte el archivo.

use std::fs::OpenOptions;
use std::path::Path;
use std::time::{Duration, Instant};

/// Espera a que `path` se pueda abrir para ESCRIBIR (lo mismo que hace el instalador). Un ejecutable en uso no se puede: en Windows da
/// "acceso denegado" y en Linux "Text file busy". Si el archivo no existe cuenta como liberado. `false` si se agotó el tiempo.
pub fn wait_until_writable(path: &Path, timeout: Duration) -> bool {
    let start = Instant::now();
    loop {
        if !path.exists() || OpenOptions::new().write(true).open(path).is_ok() {
            return true;
        }
        if start.elapsed() >= timeout {
            return false;
        }
        std::thread::sleep(Duration::from_millis(150));
    }
}

/// Mata un proceso y todos sus hijos. En Windows `taskkill /F /T` (sin abrir una ventana de consola); en el resto, `kill -9` del proceso.
pub fn kill_tree(pid: u32) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let _ = std::process::Command::new("taskkill")
            .args(["/F", "/T", "/PID", &pid.to_string()])
            .creation_flags(CREATE_NO_WINDOW)
            .status();
    }
    #[cfg(not(windows))]
    {
        let _ = std::process::Command::new("kill").args(["-9", &pid.to_string()]).status();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("nahizu-procwait-{}-{}", std::process::id(), name));
        let _ = std::fs::create_dir_all(&dir);
        dir
    }

    #[test]
    fn un_archivo_inexistente_o_libre_cuenta_como_liberado() {
        let dir = tmp("libre");
        assert!(wait_until_writable(&dir.join("no-existe.exe"), Duration::from_millis(200)));
        let f = dir.join("libre.exe");
        std::fs::write(&f, b"x").unwrap();
        assert!(wait_until_writable(&f, Duration::from_millis(200)));
    }

    /// Reproduce el bug: un ejecutable en uso no se puede abrir para escribir ("Text file busy" en Linux = "acceso denegado" en Windows)
    /// hasta que se mata el proceso. Después, `wait_until_writable` pasa.
    #[cfg(target_os = "linux")]
    #[test]
    fn un_ejecutable_en_uso_no_se_libera_hasta_matar_el_proceso() {
        let dir = tmp("en-uso");
        // Se llama `sleep` (no `node`): en algunas distribuciones `/bin/sleep` es un binario multi-llamada (coreutils) que decide qué ser por su nombre.
        let exe = dir.join("sleep");
        std::fs::copy("/bin/sleep", &exe).expect("copiar /bin/sleep");
        let mut child = std::process::Command::new(&exe).arg("600").spawn().expect("arrancar");
        std::thread::sleep(Duration::from_millis(300));
        assert!(
            !wait_until_writable(&exe, Duration::from_millis(400)),
            "con el proceso vivo no debería poder escribirse"
        );
        kill_tree(child.id());
        let _ = child.wait();
        assert!(
            wait_until_writable(&exe, Duration::from_secs(5)),
            "después de matar el proceso el archivo tiene que quedar libre"
        );
        // y ahora sí se puede sobrescribir (lo que necesita el instalador)
        std::fs::write(&exe, b"nuevo").expect("sobrescribir");
    }
}
