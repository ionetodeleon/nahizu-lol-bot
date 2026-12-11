//! Nahizu Sensei (Tauri 2).
//!
//! La app lleva dos cosas: la web exportada (archivos estáticos dentro del webview) y el server local de Node como *sidecar*
//! (`binaries/node` = el Node del instalador + `resources/server.mjs`). Rust arranca el server al abrir la app, lo
//! **supervisa** (lo vuelve a levantar si se cae o si la pantalla de configuración pide reiniciarlo para aplicar keys nuevas)
//! y lo cierra al salir. Las keys y los datos viven en la carpeta de datos de la app, nunca dentro del instalador.

#[allow(dead_code)] // partes usadas solo en Windows o en las pruebas
mod elevation;
#[allow(dead_code)] // partes usadas solo en Windows o en las pruebas
mod hotkeys;
#[allow(dead_code, unused_imports)] // partes usadas solo en Windows o en las pruebas
mod kbhook;
mod metawin;
mod mic;
#[cfg_attr(not(windows), allow(dead_code))]
mod recorder;
mod ports;
mod procwait;

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::sync::atomic::{AtomicBool, AtomicU16, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tauri::path::BaseDirectory;
use tauri::{AppHandle, Manager, RunEvent};
use tauri_plugin_updater::UpdaterExt;
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

/// Puerto del server en desarrollo (`pnpm dev`): la app en modo dev no lo arranca, solo se conecta.
const DEV_PORT: u16 = 4000;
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
    /// Puerto elegido en este arranque (el propio de la app si está libre; si no, uno libre).
    port: AtomicU16,
    /// Secreto de este arranque para pedirle al server un cierre limpio (`POST /api/shutdown`).
    token: Mutex<String>,
    /// Por qué el server no pudo arrancar o dejó de reintentar (la web lo muestra).
    failed: Mutex<Option<String>>,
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
        .env("PORT", sup.port.load(Ordering::SeqCst).to_string())
        .env("NAHIZU_SHUTDOWN_TOKEN", sup.token.lock().unwrap().clone())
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
                    let quitting = sup.quitting.load(Ordering::SeqCst);
                    append_log(
                        &log_file,
                        format!("--- server terminó (código {:?}: {}) ---", p.code, ports::describe_exit(p.code, quitting)).as_bytes(),
                    );
                    *sup.child.lock().unwrap() = None;
                    if quitting {
                        return;
                    }
                    if p.code == Some(3) {
                        // El puerto estaba ocupado por otro programa: reintentar con el mismo puerto no sirve.
                        *sup.failed.lock().unwrap() = Some(format!(
                            "El puerto {} está ocupado por otro programa. Cerralo o reiniciá la PC.",
                            sup.port.load(Ordering::SeqCst)
                        ));
                        return;
                    }
                    // ¿Se está cayendo en bucle? Se corta para no consumir CPU.
                    {
                        let mut starts = sup.starts.lock().unwrap();
                        let now = Instant::now();
                        starts.retain(|t| now.duration_since(*t) < RESTART_WINDOW);
                        if starts.len() >= MAX_RESTARTS {
                            append_log(&log_file, b"--- el server se cae seguido: dejo de reintentar ---");
                            *sup.failed.lock().unwrap() =
                                Some("El server local se cayó varias veces seguidas. Abrí la carpeta de logs para ver el motivo.".into());
                            return;
                        }
                        starts.push(now);
                    }
                    tokio_sleep(Duration::from_millis(500)).await;
                    if let Err(e) = spawn_server(&app2, sup.clone()) {
                        append_log(&log_file, format!("no pude reiniciar el server: {e}").as_bytes());
                        *sup.failed.lock().unwrap() = Some(format!("No pude reiniciar el server local: {e}"));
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
/// Pide un cierre limpio (el server sale con código 0) y espera hasta `wait`; si no cierra, lo mata. Devuelve `true` si cerró solo.
fn stop_gracefully(sup: &Supervisor, wait: Duration) -> bool {
    sup.quitting.store(true, Ordering::SeqCst); // que el supervisor no lo vuelva a levantar
    if sup.child.lock().unwrap().is_none() {
        return true;
    }
    let token = sup.token.lock().unwrap().clone();
    let asked = ports::request_shutdown(sup.port.load(Ordering::SeqCst), &token);
    if asked {
        let t0 = Instant::now();
        while t0.elapsed() < wait {
            if sup.child.lock().unwrap().is_none() {
                return true;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
    }
    let child = sup.child.lock().unwrap().take();
    if let Some(child) = child {
        let pid = child.pid();
        let _ = child.kill();
        procwait::kill_tree(pid);
    }
    false
}

fn stop_server_and_wait(sup: &Supervisor) -> Result<(), String> {
    stop_gracefully(sup, Duration::from_secs(4));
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

/// Secreto de este arranque (el cierre limpio del server lo exige; no sale de la PC ni llega a la web).
fn random_token() -> String {
    use std::collections::hash_map::RandomState;
    use std::hash::{BuildHasher, Hasher};
    let mut h = RandomState::new().build_hasher();
    h.write_u128(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0));
    h.write_u32(std::process::id());
    format!("{:016x}{:016x}", h.finish(), RandomState::new().build_hasher().finish())
}

fn stop_server(sup: &Supervisor) {
    stop_gracefully(sup, Duration::from_secs(3));
}

/// Estado del server local para la web: puerto, si hay un proceso vivo y por qué falló (si falló).
#[tauri::command]
fn server_status(sup: tauri::State<'_, Arc<Supervisor>>) -> serde_json::Value {
    serde_json::json!({
        "port": sup.port.load(Ordering::SeqCst),
        "running": sup.child.lock().unwrap().is_some(),
        "failed": sup.failed.lock().unwrap().clone(),
    })
}

/// Abre la carpeta de logs en el explorador (el server también lo hace por `/api/diagnostics/open-logs`; esto sirve cuando el server no arrancó).
#[tauri::command]
fn open_log_dir(app: AppHandle) -> Result<(), String> {
    let dir = app.path().app_log_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let cmd = if cfg!(windows) { "explorer" } else if cfg!(target_os = "macos") { "open" } else { "xdg-open" };
    std::process::Command::new(cmd).arg(&dir).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// LAS teclas de la app (hablar, confirmar, descartar): un único conjunto, guardado en `hotkeys.json` y cargado al arrancar. Cambiarlo
/// (`set_hotkeys`) reemplaza todo de una vez: no hay registros sueltos que puedan quedar viejos ni repetidos.
#[derive(Default)]
#[cfg_attr(not(windows), allow(dead_code))]
struct Hotkeys {
    /// El conjunto activo.
    set: Mutex<hotkeys::HotkeySet>,
    /// El motor de combinaciones (apretar/soltar) que alimenta el gancho de Windows.
    matcher: Arc<Mutex<hotkeys::Matcher>>,
    /// Resultado de instalar el gancho de teclado y mouse (`None` = todavía no se intentó).
    hook: Mutex<Option<Result<(), String>>>,
    /// Cuándo se apretó cada atajo (para anotar cuánto duró).
    pressed_at: Arc<Mutex<std::collections::HashMap<String, Instant>>>,
    /// Cuántas teclas/botones crudos vio el gancho desde que arrancó (para saber si recibe algo).
    seen: Arc<std::sync::atomic::AtomicU64>,
    /// Mientras esté en el futuro, la web ve cada tecla cruda (`nahizu-rawkey`) para el diagnóstico «Probar teclado». Nunca se guarda ni se anota.
    probe_until: Arc<Mutex<Option<Instant>>>,
}

/// Estado de la elevación (UAC): ¿la app está elevada?, ¿hay partida abierta y está elevada? Con el juego elevado y la app sin elevar, Windows (UIPI)
/// no deja pasar las teclas globales: la web muestra el aviso con el botón de relanzar.
#[tauri::command]
fn elevation_status(app: AppHandle) -> serde_json::Value {
    let s = elevation::state();
    serde_json::json!({
        "supported": s.supported,
        "elevated": s.elevated,
        "gameRunning": s.game_running,
        "gameElevated": s.game_elevated,
        "needsElevation": elevation::needs_elevation(&s),
        "runAsAdmin": run_as_admin_flag(&app).exists(),
    })
}

/// Relanza la app con permisos de administrador (Windows pregunta). Si el usuario acepta, esta instancia se cierra (el server local con ella) y la nueva
/// espera a que termine; si cancela, no pasa nada.
#[tauri::command]
fn relaunch_elevated(app: AppHandle) -> Result<(), String> {
    elevation::relaunch_elevated()?;
    hotkey_log(&app, "admin · relanzando elevada");
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(300));
        handle.exit(0);
    });
    Ok(())
}

/// El archivo que recuerda «iniciar como administrador»: el instalador lo lee para marcar los accesos directos.
fn run_as_admin_flag(app: &AppHandle) -> std::path::PathBuf {
    app.path().app_config_dir().unwrap_or_else(|_| std::path::PathBuf::from(".")).join("run-as-admin")
}

/// Activa o desactiva «Iniciar como administrador»: guarda la preferencia y marca (o desmarca) los accesos directos que ya existen.
/// Devuelve cuántos accesos directos se actualizaron. No eleva nada por sí solo: eso lo hace `relaunch_elevated`.
#[tauri::command]
fn set_run_as_admin(app: AppHandle, enabled: bool) -> Result<usize, String> {
    let flag = run_as_admin_flag(&app);
    if enabled {
        if let Some(dir) = flag.parent() {
            fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        }
        fs::write(&flag, b"1").map_err(|e| e.to_string())?;
    } else {
        let _ = fs::remove_file(&flag);
    }
    let mut n = 0;
    for p in elevation::shortcut_paths("Nahizu Sensei") {
        if elevation::patch_shortcut(&p, enabled).unwrap_or(false) {
            n += 1;
        }
    }
    hotkey_log(&app, &format!("admin · iniciar como administrador {} ({n} accesos directos)", if enabled { "activado" } else { "desactivado" }));
    Ok(n)
}

/// Una línea en `hotkeys.log` (junto a `server.log`): cada etapa de la tecla para hablar (tecla → grabación → envío → respuesta) y cada registro.
/// Al pasar de ~200 KB se conserva el final (lo más reciente) en vez de borrar todo: la línea de arranque no se pierde de golpe.
fn hotkey_log(app: &AppHandle, line: &str) {
    if let Ok(dir) = app.path().app_log_dir() {
        let _ = fs::create_dir_all(&dir);
        let f = dir.join("hotkeys.log");
        if fs::metadata(&f).map(|m| m.len() > 200_000).unwrap_or(false) {
            if let Ok(bytes) = fs::read(&f) {
                let tail = &bytes[bytes.len() - 100_000..];
                let from = tail.iter().position(|b| *b == b'\n').map(|i| i + 1).unwrap_or(0);
                let _ = fs::write(&f, &tail[from..]);
            }
        }
        let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
        append_log(&f, format!("[{now}] {line}").as_bytes());
    }
}

/// Avisa a la web y anota en `hotkeys.log` lo que hizo un atajo: qué tecla, qué acción disparó, si la app está elevada y qué ventana tiene el foco.
#[cfg_attr(not(windows), allow(dead_code))]
fn emit_hotkey_events(app: &AppHandle, pressed_at: &Mutex<std::collections::HashMap<String, Instant>>, evs: Vec<hotkeys::Ev>) {
    use tauri::Emitter;
    for ev in evs {
        let key = ev.accel.clone();
        if ev.pressed {
            pressed_at.lock().unwrap().insert(key, Instant::now());
            let (exe, title, fg_elev) = match kbhook::foreground() {
                Some(f) => {
                    #[cfg(windows)]
                    let el = elevation::process_elevated(f.pid);
                    #[cfg(not(windows))]
                    let el = None;
                    (f.exe, f.title, el)
                }
                None => (String::new(), String::new(), None),
            };
            let mut line = hotkeys::press_line(&ev.accel, &ev.action, elevation::app_elevated(), &exe, &title, fg_elev);
            if ev.poll {
                line.push_str(" · (sondeo: el gancho no avisó de esta tecla)");
            }
            hotkey_log(app, &line);
        } else {
            let ms = pressed_at.lock().unwrap().remove(&key).map(|t| t.elapsed().as_millis()).unwrap_or(0);
            hotkey_log(app, &hotkeys::release_line(&ev.accel, &ev.action, ms));
        }
        let _ = app.emit(
            "nahizu-hotkey",
            serde_json::json!({ "accel": ev.accel, "action": ev.action, "state": if ev.pressed { "Pressed" } else { "Released" } }),
        );
    }
}

fn hotkeys_file(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("hotkeys.json"))
}

fn load_hotkey_set(app: &AppHandle) -> hotkeys::HotkeySet {
    let mut set = hotkeys::HotkeySet::default();
    let Some(raw) = hotkeys_file(app).and_then(|f| fs::read_to_string(f).ok()) else { return set };
    let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) else { return set };
    for (key, slot) in [("ptt", &mut set.ptt), ("confirm", &mut set.confirm), ("discard", &mut set.discard)] {
        if let Some(t) = v.get(key).and_then(|x| x.as_str()) {
            *slot = t.to_string();
        }
    }
    set
}

fn save_hotkey_set(app: &AppHandle, set: &hotkeys::HotkeySet) {
    if let Some(f) = hotkeys_file(app) {
        if let Some(dir) = f.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let json = serde_json::json!({ "ptt": set.ptt, "confirm": set.confirm, "discard": set.discard });
        let _ = fs::write(f, json.to_string());
    }
}

/// Instala el gancho y arranca el hilo que pasa cada tecla cruda por el motor de atajos (y, con la sonda encendida, se la muestra a la web).
#[cfg_attr(not(windows), allow(dead_code))]
fn install_hook(app: &AppHandle) -> Result<(), String> {
    use tauri::Emitter;
    let st = app.state::<Hotkeys>();
    let rx = kbhook::start()?;
    let (a, m, p, seen, probe) = (app.clone(), st.matcher.clone(), st.pressed_at.clone(), st.seen.clone(), st.probe_until.clone());
    std::thread::Builder::new()
        .name("nahizu-hotkeys".into())
        .spawn(move || {
            // Una sola línea la primera vez que llega algo de cada dispositivo (sin decir qué tecla): así el log dice si el gancho de teclado recibe.
            let (mut kb_seen, mut mouse_seen) = (false, false);
            while let Ok(raw) = rx.recv() {
                seen.fetch_add(1, Ordering::Relaxed);
                let is_mouse = (1..=6).contains(&raw.id);
                if is_mouse && !mouse_seen {
                    mouse_seen = true;
                    hotkey_log(&a, "gancho: llegó el primer evento del mouse");
                } else if !is_mouse && !kb_seen {
                    kb_seen = true;
                    hotkey_log(&a, "gancho: llegó el primer evento del teclado");
                }
                let probing = probe.lock().unwrap().map(|t| Instant::now() < t).unwrap_or(false);
                if probing {
                    let _ = a.emit(
                        "nahizu-rawkey",
                        serde_json::json!({ "code": hotkeys::id_to_code(raw.id), "down": raw.down, "injected": raw.injected, "source": "gancho" }),
                    );
                }
                let evs = m.lock().unwrap().feed(raw.id, raw.down);
                if !evs.is_empty() {
                    emit_hotkey_events(&a, &p, evs);
                }
            }
        })
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Arranque de las teclas (al abrir la app, no recién cuando la web las pide): anota versión y si la app está elevada, carga el conjunto guardado,
/// instala el gancho de bajo nivel de teclado y mouse y deja el resultado en el log y en `hotkeys_status`. Dos hilos: uno pasa cada tecla cruda por el
/// motor de atajos (y, con la sonda encendida, se la muestra a la web) y otro vigila cada ~40 ms (corrige teclas trabadas y sondea el estado real del
/// teclado por si el gancho no recibe nada).
fn start_hotkeys(app: &AppHandle) {
    let st = app.state::<Hotkeys>();
    hotkey_log(
        app,
        &format!("=== Nahizu Sensei v{} · app elevada: {} ===", env!("CARGO_PKG_VERSION"), if elevation::app_elevated() { "sí" } else { "no" }),
    );
    let set = load_hotkey_set(app);
    *st.set.lock().unwrap() = set.clone();
    st.matcher.lock().unwrap().set_bindings(&set.bindings());

    let result = install_hook(app);
    match &result {
        Ok(()) => hotkey_log(app, "gancho instalado: ok"),
        Err(e) => hotkey_log(app, &format!("gancho instalado: ERROR {e} · se usa el sondeo del estado del teclado")),
    }
    *st.hook.lock().unwrap() = Some(result);

    let (a, m, p, probe) = (app.clone(), st.matcher.clone(), st.pressed_at.clone(), st.probe_until.clone());
    let _ = std::thread::Builder::new().name("nahizu-hotkeys-watch".into()).spawn(move || {
        use tauri::Emitter;
        let mut noted = false;
        let mut prev = [false; 256];
        loop {
            std::thread::sleep(Duration::from_millis(40));
            // «Probar teclado»: además del gancho, lo que dice el sistema (estado real de cada tecla), para distinguir «el gancho no recibe» de «no hay teclas».
            if probe.lock().unwrap().map(|t| Instant::now() < t).unwrap_or(false) {
                for vk in 1u32..255 {
                    let now = kbhook::key_is_down(vk);
                    if now != prev[vk as usize] {
                        prev[vk as usize] = now;
                        let _ = a.emit("nahizu-rawkey", serde_json::json!({ "code": hotkeys::id_to_code(vk), "down": now, "injected": false, "source": "sondeo" }));
                    }
                }
            }
            let evs = {
                let mut g = m.lock().unwrap();
                if g.is_empty() { Vec::new() } else { g.tick(&kbhook::key_is_down) }
            };
            // Primera vez que el sondeo ve una tecla que el gancho no anunció: se anota con las llamadas del gancho (si el de teclado está en 0 es que
            // Windows no se lo entrega, p. ej. mientras la ventana de Nahizu tiene el foco; el sondeo cubre ese caso).
            if !noted && evs.iter().any(|e| e.poll && e.pressed) {
                noted = true;
                let (kb, ms) = kbhook::calls();
                hotkey_log(&a, &format!("gancho: el sondeo vio una tecla que el gancho no anunció (llamadas del gancho: teclado {kb}, mouse {ms})"));
            }
            if !evs.is_empty() {
                emit_hotkey_events(&a, &p, evs);
            }
        }
    });
    hotkey_log(app, &format!("teclas activas: {}", describe_bindings(&set)));
}

fn describe_bindings(set: &hotkeys::HotkeySet) -> String {
    let b = set.bindings();
    if b.is_empty() {
        return "ninguna".to_string();
    }
    b.iter().map(|(action, accel)| format!("{action} = {accel}")).collect::<Vec<_>>().join(", ")
}

/// Cambia las teclas de la app: reemplaza TODO el conjunto (hablar, confirmar, descartar) y lo guarda. Lo que estaba apretado se da por soltado.
/// Valida cada una (que se entienda y no se repita) y deja el resultado en `hotkeys.log`. Devuelve, por función, `{accel, action, ok, error, clash,
/// hold, inUse}` (`clash` = por qué choca con el LoL; `hold` = se sabe cuándo se suelta; `inUse` = otro programa también la tiene reservada).
/// Solo observa: nunca bloquea ni envía teclas o clics.
#[tauri::command]
fn set_hotkeys(app: AppHandle, ptt: String, confirm: String, discard: String, state: tauri::State<'_, Hotkeys>) -> Vec<serde_json::Value> {
    let set = hotkeys::HotkeySet { ptt, confirm, discard };
    save_hotkey_set(&app, &set);
    let released = state.matcher.lock().unwrap().set_bindings(&set.bindings());
    emit_hotkey_events(&app, &state.pressed_at, released);
    *state.set.lock().unwrap() = set.clone();
    let hook_err = match state.hook.lock().unwrap().as_ref() {
        Some(Err(e)) => Some(e.clone()),
        _ => None,
    };
    let mut out = Vec::new();
    for (action, accel, problem) in set.problems() {
        let error = problem;
        let mut in_use = false;
        if error.is_none() {
            if let Ok(chord) = hotkeys::parse_accel(&accel) {
                // ¿Otro programa tiene reservada esta combinación? (solo teclado: los botones del mouse no se reservan)
                if let Some(main) = chord.main.filter(|m| !(4..=6).contains(m)) {
                    let vk = if main == hotkeys::NUMPAD_ENTER { 0x0D } else { main };
                    let wmods = (if chord.mods & hotkeys::ALT != 0 { 1 } else { 0 })
                        | (if chord.mods & hotkeys::CTRL != 0 { 2 } else { 0 })
                        | (if chord.mods & hotkeys::SHIFT != 0 { 4 } else { 0 })
                        | (if chord.mods & hotkeys::META != 0 { 8 } else { 0 });
                    in_use = kbhook::probe_registered(wmods, vk) == Err(true);
                }
            }
        }
        let ok = error.is_none();
        let hold = ok && hook_err.is_none();
        let line = match (&error, in_use) {
            (Some(e), _) => hotkeys::log_line(0, &format!("registro {action}"), &accel, Err(e)),
            (None, true) => hotkeys::log_line(0, &format!("registro {action}"), &accel, Err("la usa otro programa (también va a reaccionar ese programa)")),
            (None, false) => hotkeys::log_line(0, &format!("registro {action}"), &accel, Ok(())),
        };
        hotkey_log(&app, line.trim_start_matches("[0] "));
        out.push(serde_json::json!({
            "accel": accel, "action": action, "ok": ok, "error": error, "clash": hotkeys::lol_clash(&accel), "hold": hold, "inUse": in_use,
        }));
    }
    hotkey_log(&app, &format!("teclas activas: {}", describe_bindings(&set)));
    out
}

/// Estado de las teclas para Configuración: versión, si la app está elevada, si el gancho se instaló (o por qué no), cuántas teclas crudas vio y el
/// conjunto activo.
#[tauri::command]
fn hotkeys_status(state: tauri::State<'_, Hotkeys>) -> serde_json::Value {
    let hook = state.hook.lock().unwrap().clone();
    let set = state.set.lock().unwrap().clone();
    serde_json::json!({
        "version": env!("CARGO_PKG_VERSION"),
        "elevated": elevation::app_elevated(),
        "hookOk": matches!(hook, Some(Ok(()))),
        "hookError": match &hook { Some(Err(e)) => Some(e.clone()), _ => None::<String> },
        "seen": state.seen.load(Ordering::Relaxed),
        "hookCalls": { "keyboard": kbhook::calls().0, "mouse": kbhook::calls().1 },
        "set": { "ptt": set.ptt, "confirm": set.confirm, "discard": set.discard },
        "active": set.bindings().into_iter().map(|(action, accel)| serde_json::json!({ "action": action, "accel": accel })).collect::<Vec<_>>(),
    })
}

/// «Probar teclado»: mientras está encendida (se apaga sola a los 60 s) la web ve la última tecla CRUDA que vio el gancho, sea o no un atajo, para
/// saber si el gancho recibe algo. Solo se muestra en pantalla: no se guarda ni se anota en ningún lado.
#[tauri::command]
fn rawkey_probe(app: AppHandle, enabled: bool, state: tauri::State<'_, Hotkeys>) {
    *state.probe_until.lock().unwrap() = if enabled { Some(Instant::now() + Duration::from_secs(60)) } else { None };
    hotkey_log(&app, if enabled { "diagnóstico · «Probar teclado» encendido (60 s)" } else { "diagnóstico · «Probar teclado» apagado" });
}

/// Una etapa de la tecla para hablar que pasa en la web (envío al server, respuesta, errores): va al mismo log.
#[tauri::command]
fn ptt_log(app: AppHandle, stage: String, detail: String) {
    hotkey_log(&app, &format!("voz · {stage}: {detail}"));
}

/// Empieza a grabar el micrófono desde Rust (no depende del foco de la ventana). Devuelve el nombre del dispositivo.
#[tauri::command]
fn mic_start(app: AppHandle, mic: tauri::State<'_, mic::Mic>) -> Result<String, String> {
    match mic.start() {
        Ok(name) => {
            hotkey_log(&app, &format!("voz · grabación empezó con «{name}»"));
            Ok(name)
        }
        Err(e) => {
            hotkey_log(&app, &format!("voz · grabación ERROR {e}"));
            Err(e)
        }
    }
}

/// Termina de grabar y devuelve el WAV (16 kHz mono) en base64, con la duración y el volumen medio (para ver si el micrófono estaba mudo).
#[tauri::command]
fn mic_stop(app: AppHandle, mic: tauri::State<'_, mic::Mic>) -> Result<serde_json::Value, String> {
    use base64::Engine;
    match mic.stop() {
        Ok(c) => {
            hotkey_log(
                &app,
                &format!("voz · grabación terminó: {} ms, {} KB, volumen {:.3}{}", c.ms, c.wav.len() / 1024, c.volume, if c.volume < 0.002 { " (¡SILENCIO: revisá el micrófono!)" } else { "" }),
            );
            Ok(serde_json::json!({
                "wavBase64": base64::engine::general_purpose::STANDARD.encode(&c.wav),
                "ms": c.ms,
                "volume": c.volume,
                "device": c.device,
            }))
        }
        Err(e) => {
            hotkey_log(&app, &format!("voz · grabación ERROR al terminar: {e}"));
            Err(e)
        }
    }
}

pub fn run() {
    // Relanzada como administrador: espera a que la instancia anterior termine (si no, la «instancia única» la tomaría por un segundo Nahizu).
    if let Some(pid) = elevation::parse_wait_pid(&std::env::args().collect::<Vec<_>>()) {
        elevation::wait_for_exit(pid, 15_000);
    }
    let supervisor = Arc::new(Supervisor::default());
    let sup_setup = supervisor.clone();
    let sup_exit = supervisor.clone();
    let exit_install = Arc::new(ExitInstall::default());
    let exit_flag = exit_install.clone();

    let app = tauri::Builder::default()
        .manage(supervisor.clone())
        .manage(exit_install.clone())
        .manage(Hotkeys::default())
        .manage(mic::Mic::default())
        .manage(metawin::MetaWin::default())
        .invoke_handler(tauri::generate_handler![prepare_update, resume_server, set_install_on_exit, server_status, open_log_dir, set_hotkeys, hotkeys_status, metawin::open_meta_window, metawin::set_meta_window_on_top, metawin::open_meta_in_browser, rawkey_probe, ptt_log, mic_start, mic_stop, elevation_status, relaunch_elevated, set_run_as_admin])
        // Una sola instancia: dos servers pelearían por el puerto. Al abrir otra vez, se trae la ventana existente al frente.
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
            // En desarrollo (`pnpm dev` del monorepo) el server ya corre aparte (puerto 4000); en el instalador lo arranca la app
            // con su propio puerto (o uno libre si está ocupado), y la ventana nace sabiendo cuál es.
            let spawn = !cfg!(debug_assertions) || std::env::var("NAHIZU_SPAWN_SERVER").is_ok();
            let port = if spawn { ports::pick_port(ports::OWN_PORT) } else { DEV_PORT };
            start_hotkeys(app.handle());
            metawin::autotest(app.handle());
            sup_setup.port.store(port, Ordering::SeqCst);
            *sup_setup.token.lock().unwrap() = random_token();
            #[allow(unused_mut)]
            let mut main_win = tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::default())
                .title("Nahizu Sensei")
                .inner_size(1280.0, 800.0)
                .min_inner_size(960.0, 600.0)
                .resizable(true)
                .center()
                .initialization_script(format!("window.__NAHIZU_PORT__ = {port};"));
            // Solo para la prueba de CI con la app empaquetada: con `NAHIZU_CDP_PORT` el WebView2 de la ventana principal abre el puerto de
            // depuración local (127.0.0.1) para mirar el catálogo y las imágenes. Sin esa variable de entorno no cambia nada.
            #[cfg(windows)]
            if let Ok(p) = std::env::var("NAHIZU_CDP_PORT") {
                if p.chars().all(|c| c.is_ascii_digit()) && !p.is_empty() {
                    main_win = main_win.additional_browser_args(&format!(
                        "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --remote-debugging-port={p} --remote-allow-origins=*"
                    ));
                }
            }
            main_win.build()?;
            if spawn {
                if let Err(e) = spawn_server(app.handle(), sup_setup.clone()) {
                    eprintln!("Nahizu Sensei: {e}");
                    *sup_setup.failed.lock().unwrap() = Some(e);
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
