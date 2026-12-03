//! Nahizu Sensei (Tauri 2).
//!
//! La app lleva dos cosas: la web exportada (archivos estáticos dentro del webview) y el server local de Node como *sidecar*
//! (`binaries/node` = el Node del instalador + `resources/server.mjs`). Rust arranca el server al abrir la app, lo
//! **supervisa** (lo vuelve a levantar si se cae o si la pantalla de configuración pide reiniciarlo para aplicar keys nuevas)
//! y lo cierra al salir. Las keys y los datos viven en la carpeta de datos de la app, nunca dentro del instalador.

mod procwait;

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tauri::path::BaseDirectory;
use tauri::{AppHandle, Manager, RunEvent};
use tauri_plugin_updater::UpdaterExt;
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

/// Puerto fijo del server local (la web exportada lo conoce al compilarse).
const SERVER_PORT: u16 = 4000;
/// Si el server se cae más de `MAX_RESTARTS` veces dentro de `RESTART_WINDOW`, se deja de reintentar (hay un problema real).
const MAX_RESTARTS: usize = 5;
const RESTART_WINDOW: Duration = Duration::from_secs(30);
/// El log del server se recorta al arrancar si pasa de este tamaño.
const MAX_LOG_BYTES: u64 = 5 * 1024 * 1024;

/// Estado de "instalar la actualización al cerrar la app" (el usuario eligió "Más tarde").
#[derive(Default)]
struct ExitInstall {
    enabled: AtomicBool,
    running: AtomicBool,
}

/// ¿Hay que instalar la actualización antes de salir? Solo si el usuario lo pidió y todavía no se está instalando.
fn should_install_on_exit(enabled: bool, already_running: bool) -> bool {
    enabled && !already_running
}

#[derive(Default)]
struct Supervisor {
    child: Mutex<Option<CommandChild>>,
    quitting: AtomicBool,
    starts: Mutex<Vec<Instant>>,
}

fn append_log(path: &std::path::Path, bytes: &[u8]) {
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = f.write_all(bytes);
        if !bytes.ends_with(b"\n") {
            let _ = f.write_all(b"\n");
        }
    }
}

/// Arranca el server (Node + server.mjs) y se queda leyendo su salida: la guarda en `server.log` y lo relanza si termina sin que se esté cerrando la app.
fn spawn_server(app: &AppHandle, sup: Arc<Supervisor>) -> Result<(), String> {
    let script = app
        .path()
        .resolve("resources/server.mjs", BaseDirectory::Resource)
        .map_err(|e| format!("no encuentro server.mjs: {e}"))?;
    // En Windows `resolve` puede devolver rutas con el prefijo `\\?\`, que Node no siempre acepta.
    let script = dunce::simplified(&script).to_path_buf();
    // La web exportada, para servirla en la red local (el celular como segundo monitor). Si no está, el server sigue igual sin ese modo.
    let web_dir = app
        .path()
        .resolve("resources/web", BaseDirectory::Resource)
        .ok()
        .map(|p| dunce::simplified(&p).to_string_lossy().to_string());

    // Carpeta de datos del usuario: `%APPDATA%\Nahizu Sensei` (keys, ajustes, base de la meta). Fuera del instalador: sobrevive a las actualizaciones.
    let data_dir = app
        .path()
        .data_dir()
        .map_err(|e| e.to_string())?
        .join("Nahizu Sensei");
    fs::create_dir_all(&data_dir).map_err(|e| e.to_string())?;
    let log_dir = app.path().app_log_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&log_dir).map_err(|e| e.to_string())?;
    let log_file = log_dir.join("server.log");
    if fs::metadata(&log_file).map(|m| m.len() > MAX_LOG_BYTES).unwrap_or(false) {
        let _ = fs::remove_file(&log_file);
    }

    let (mut rx, child) = app
        .shell()
        .sidecar("node")
        .map_err(|e| format!("no encuentro el Node del instalador: {e}"))?
        .args([script.to_string_lossy().to_string()])
        .env("NODE_ENV", "production")
        .env("NAHIZU_SUPERVISED", "1")
        .env("NAHIZU_APP_VERSION", env!("CARGO_PKG_VERSION"))
        .env("HOST", "127.0.0.1")
        .env("PORT", SERVER_PORT.to_string())
        .env("DATA_DIR", dunce::simplified(&data_dir).to_string_lossy().to_string())
        .env("NAHIZU_WEB_DIR", web_dir.unwrap_or_default())
        .env("NAHIZU_LOG_DIR", dunce::simplified(&log_dir).to_string_lossy().to_string())
        .spawn()
        .map_err(|e| format!("no pude arrancar el server: {e}"))?;
    *sup.child.lock().unwrap() = Some(child);
    append_log(&log_file, b"--- server iniciado ---");

    let app2 = app.clone();
    tauri::async_runtime::spawn(async move {
        while let Some(event) = rx.recv().await {
            match event {
                CommandEvent::Stdout(line) | CommandEvent::Stderr(line) => append_log(&log_file, &line),
                CommandEvent::Error(e) => append_log(&log_file, format!("error del proceso: {e}").as_bytes()),
                CommandEvent::Terminated(p) => {
                    append_log(&log_file, format!("--- server terminó (código {:?}) ---", p.code).as_bytes());
                    *sup.child.lock().unwrap() = None;
                    if sup.quitting.load(Ordering::SeqCst) {
                        return;
                    }
                    // ¿Se está cayendo en bucle? Se corta para no consumir CPU.
                    {
                        let mut starts = sup.starts.lock().unwrap();
                        let now = Instant::now();
                        starts.retain(|t| now.duration_since(*t) < RESTART_WINDOW);
                        if starts.len() >= MAX_RESTARTS {
                            append_log(&log_file, b"--- el server se cae seguido: dejo de reintentar ---");
                            return;
                        }
                        starts.push(now);
                    }
                    tokio_sleep(Duration::from_millis(500)).await;
                    if let Err(e) = spawn_server(&app2, sup.clone()) {
                        append_log(&log_file, format!("no pude reiniciar el server: {e}").as_bytes());
                    }
                    return;
                }
                _ => {}
            }
        }
    });
    Ok(())
}

async fn tokio_sleep(d: Duration) {
    // `tauri::async_runtime` expone el runtime de tokio: se duerme en un hilo bloqueante para no depender de features extra.
    let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(d)).await;
}

/// Antes de instalar una actualización: mata el server (y sus hijos) y espera a que suelte `node.exe`.
/// Sin esto, en Windows el instalador falla con "Error abriendo archivo para escritura: …\Nahizu Sensei\node.exe": al aplicar la actualización la app se
/// cierra de golpe (sin pasar por `RunEvent::Exit`) y el sidecar queda vivo con el archivo abierto.
fn stop_server_and_wait(sup: &Supervisor) -> Result<(), String> {
    sup.quitting.store(true, Ordering::SeqCst); // que el supervisor no lo vuelva a levantar
    let child = sup.child.lock().unwrap().take();
    if let Some(child) = child {
        let pid = child.pid();
        let _ = child.kill();
        procwait::kill_tree(pid);
    }
    let sidecar = std::env::current_exe()
        .map_err(|e| e.to_string())?
        .with_file_name(if cfg!(windows) { "node.exe" } else { "node" });
    if procwait::wait_until_writable(&sidecar, Duration::from_secs(20)) {
        Ok(())
    } else {
        Err(format!("el server no soltó {}", sidecar.display()))
    }
}

/// La web lo llama justo antes de instalar una actualización (ya descargada).
#[tauri::command]
async fn prepare_update(sup: tauri::State<'_, Arc<Supervisor>>) -> Result<(), String> {
    let sup = sup.inner().clone();
    tauri::async_runtime::spawn_blocking(move || stop_server_and_wait(&sup))
        .await
        .map_err(|e| e.to_string())?
}

/// "Más tarde": la actualización se instala sola cuando se cierra la app.
#[tauri::command]
fn set_install_on_exit(enabled: bool, state: tauri::State<'_, Arc<ExitInstall>>) {
    state.enabled.store(enabled, Ordering::SeqCst);
}

/// Si la instalación se cancela o falla, la app sigue funcionando: se vuelve a levantar el server.
#[tauri::command]
fn resume_server(app: AppHandle, sup: tauri::State<'_, Arc<Supervisor>>) -> Result<(), String> {
    let sup = sup.inner().clone();
    if sup.child.lock().unwrap().is_some() {
        return Ok(());
    }
    sup.quitting.store(false, Ordering::SeqCst);
    sup.starts.lock().unwrap().clear();
    spawn_server(&app, sup)
}

fn stop_server(sup: &Supervisor) {
    sup.quitting.store(true, Ordering::SeqCst);
    if let Some(child) = sup.child.lock().unwrap().take() {
        let _ = child.kill();
    }
}

pub fn run() {
    let supervisor = Arc::new(Supervisor::default());
    let sup_setup = supervisor.clone();
    let sup_exit = supervisor.clone();
    let exit_install = Arc::new(ExitInstall::default());
    let exit_flag = exit_install.clone();

    let app = tauri::Builder::default()
        .manage(supervisor.clone())
        .manage(exit_install.clone())
        .invoke_handler(tauri::generate_handler![prepare_update, resume_server, set_install_on_exit])
        // Una sola instancia: dos servers pelearían por el puerto 4000. Al abrir otra vez, se trae la ventana existente al frente.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_process::init())
        // Atajos GLOBALES (tecla para hablar, confirmar, descartar): valen con el juego en primer plano. Solo REGISTRAN teclas en el sistema para esta app:
        // nunca envían teclas ni clics al juego. La web los pide por JS (`@tauri-apps/plugin-global-shortcut`).
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(move |app| {
            // El updater solo se activa en los builds de release con clave pública (`tauri.updater.conf.json`): sin ella, la app arranca igual.
            if app.config().plugins.0.contains_key("updater") {
                app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
            }
            // En desarrollo (`pnpm dev` del monorepo) el server ya corre aparte; en el instalador lo arranca la app.
            if !cfg!(debug_assertions) || std::env::var("NAHIZU_SPAWN_SERVER").is_ok() {
                if let Err(e) = spawn_server(app.handle(), sup_setup.clone()) {
                    eprintln!("Nahizu Sensei: {e}");
                }
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("no pude iniciar Nahizu Sensei");

    app.run(move |handle, event| {
        if let RunEvent::ExitRequested { api, .. } = &event {
            // El usuario eligió "Más tarde": al cerrar la app se instala la actualización pendiente (con el server ya frenado).
            if should_install_on_exit(
                exit_flag.enabled.load(Ordering::SeqCst),
                exit_flag.running.load(Ordering::SeqCst),
            ) {
                exit_flag.running.store(true, Ordering::SeqCst);
                api.prevent_exit();
                let handle = handle.clone();
                let sup = sup_exit.clone();
                tauri::async_runtime::spawn(async move {
                    if let Ok(updater) = handle.updater() {
                        if let Ok(Some(update)) = updater.check().await {
                            let sup2 = sup.clone();
                            let _ = tauri::async_runtime::spawn_blocking(move || stop_server_and_wait(&sup2)).await;
                            // En Windows la instalación cierra la app por su cuenta.
                            let _ = update.download_and_install(|_, _| {}, || {}).await;
                        }
                    }
                    handle.exit(0);
                });
                return;
            }
        }
        if matches!(event, RunEvent::ExitRequested { .. } | RunEvent::Exit) {
            stop_server(&sup_exit);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::should_install_on_exit;

    #[test]
    fn se_instala_al_cerrar_solo_si_el_usuario_lo_pidio_y_no_se_esta_instalando() {
        assert!(should_install_on_exit(true, false));
        assert!(!should_install_on_exit(false, false)); // no eligió "Más tarde"
        assert!(!should_install_on_exit(true, true)); // ya está instalando: el segundo pedido de salida deja salir
    }
}
