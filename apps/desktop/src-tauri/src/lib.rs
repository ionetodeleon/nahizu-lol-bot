//! Nahizu Sensei (Tauri 2).
//!
//! La app lleva dos cosas: la web exportada (archivos estáticos dentro del webview) y el server local de Node como *sidecar*
//! (`binaries/node` = el Node del instalador + `resources/server.mjs`). Rust arranca el server al abrir la app, lo
//! **supervisa** (lo vuelve a levantar si se cae o si la pantalla de configuración pide reiniciarlo para aplicar keys nuevas)
//! y lo cierra al salir. Las keys y los datos viven en la carpeta de datos de la app, nunca dentro del instalador.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tauri::path::BaseDirectory;
use tauri::{AppHandle, Manager, RunEvent};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

/// Puerto fijo del server local (la web exportada lo conoce al compilarse).
const SERVER_PORT: u16 = 4000;
/// Si el server se cae más de `MAX_RESTARTS` veces dentro de `RESTART_WINDOW`, se deja de reintentar (hay un problema real).
const MAX_RESTARTS: usize = 5;
const RESTART_WINDOW: Duration = Duration::from_secs(30);
/// El log del server se recorta al arrancar si pasa de este tamaño.
const MAX_LOG_BYTES: u64 = 5 * 1024 * 1024;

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
        .env("HOST", "127.0.0.1")
        .env("PORT", SERVER_PORT.to_string())
        .env("DATA_DIR", dunce::simplified(&data_dir).to_string_lossy().to_string())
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

    let app = tauri::Builder::default()
        // Una sola instancia: dos servers pelearían por el puerto 4000. Al abrir otra vez, se trae la ventana existente al frente.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_process::init())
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

    app.run(move |_handle, event| {
        if matches!(event, RunEvent::ExitRequested { .. } | RunEvent::Exit) {
            stop_server(&sup_exit);
        }
    });
}
