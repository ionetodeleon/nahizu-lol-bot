//! Ventana de consulta de MetaSRC y U.GG: UNA ventana de Tauri, reutilizable, que solo carga la página.
//! - Sin capabilities (ninguna lista la etiqueta `meta-site`): no tiene acceso al IPC de Tauri, ni comandos ni eventos.
//! - Solo puede navegar a MetaSRC y U.GG; cualquier otro enlace se abre en el navegador del sistema.
//! - Esta app no lee ni inyecta nada en la página (no hay `initialization_script` ni `eval`): solo la muestra.
use std::fs;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::{AppHandle, Emitter, Manager, Url, WebviewUrl, WebviewWindowBuilder, WindowEvent};

/// Etiqueta de la ventana. Ninguna capability puede nombrarla (hay un test que lo comprueba).
pub const LABEL: &str = "meta-site";
const HOSTS: [&str; 4] = ["metasrc.com", "www.metasrc.com", "u.gg", "www.u.gg"];

/// ¿Se puede cargar esta dirección en la ventana? Solo https y solo esos dos sitios.
pub fn url_allowed(u: &Url) -> bool {
    u.scheme() == "https" && u.username().is_empty() && u.host_str().map(|h| HOSTS.contains(&h.to_ascii_lowercase().as_str())).unwrap_or(false)
}

pub fn parse_allowed(url: &str) -> Result<Url, String> {
    let u = Url::parse(url).map_err(|_| "La dirección no es válida.".to_string())?;
    if url_allowed(&u) { Ok(u) } else { Err("Solo se pueden abrir MetaSRC y U.GG en esta ventana.".to_string()) }
}

/// Abre una dirección en el navegador del sistema (sin pasar por una shell: la dirección va como argumento).
pub fn open_in_system_browser(url: &str) {
    if !matches!(Url::parse(url).map(|u| u.scheme().to_string()).as_deref(), Ok("https") | Ok("http")) {
        return;
    }
    let cmd = if cfg!(windows) { "explorer" } else if cfg!(target_os = "macos") { "open" } else { "xdg-open" };
    let _ = std::process::Command::new(cmd).arg(url).spawn();
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Geometry {
    pub x: i32,
    pub y: i32,
    pub w: u32,
    pub h: u32,
}

/// Lo guardado solo vale si es razonable (tamaño mínimo y una posición que no sea la de una ventana minimizada: -32000).
pub fn sane(g: Geometry) -> bool {
    g.w >= 480 && g.h >= 360 && g.w <= 8000 && g.h <= 6000 && g.x > -4000 && g.y > -4000 && g.x < 12000 && g.y < 12000
}

fn parse_geometry(raw: &str) -> Option<Geometry> {
    let v: serde_json::Value = serde_json::from_str(raw).ok()?;
    let n = |k: &str| v.get(k).and_then(|x| x.as_i64());
    let g = Geometry { x: n("x")? as i32, y: n("y")? as i32, w: n("w")? as u32, h: n("h")? as u32 };
    sane(g).then_some(g)
}

#[derive(Default)]
pub struct MetaWin {
    generation: AtomicU64,
    loaded: Arc<AtomicBool>,
    last_save: Mutex<Option<Instant>>,
}

fn geometry_file(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("meta-window.json"))
}

fn save_geometry(app: &AppHandle) {
    let Some(w) = app.get_webview_window(LABEL) else { return };
    if w.is_minimized().unwrap_or(false) {
        return;
    }
    let (Ok(p), Ok(s)) = (w.outer_position(), w.inner_size()) else { return };
    let g = Geometry { x: p.x, y: p.y, w: s.width, h: s.height };
    if !sane(g) {
        return;
    }
    if let Some(f) = geometry_file(app) {
        if let Some(dir) = f.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let _ = fs::write(f, serde_json::json!({ "x": g.x, "y": g.y, "w": g.w, "h": g.h }).to_string());
    }
}

fn status(app: &AppHandle, state: &str) {
    // Solo a la ventana principal: la de MetaSRC/U.GG no puede escuchar eventos.
    let _ = app.emit_to("main", "meta-site-status", serde_json::json!({ "state": state }));
}

/// Abre (o reutiliza) la ventana en `url`. `always_on_top`: «Siempre visible».
#[tauri::command]
pub fn open_meta_window(app: AppHandle, url: String, always_on_top: bool, state: tauri::State<'_, MetaWin>) -> Result<(), String> {
    let target = parse_allowed(&url)?;
    state.loaded.store(false, Ordering::SeqCst);
    let gen = state.generation.fetch_add(1, Ordering::SeqCst) + 1;
    status(&app, "loading");

    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.set_always_on_top(always_on_top);
        let _ = w.unminimize();
        let _ = w.show();
        w.navigate(target).map_err(|e| e.to_string())?;
        let _ = w.set_focus();
    } else {
        let handle_new = app.clone();
        let handle_load = app.clone();
        let loaded = state.loaded.clone();
        let mut b = WebviewWindowBuilder::new(&app, LABEL, WebviewUrl::External(target))
            .title("MetaSRC / U.GG · Nahizu Sensei")
            .always_on_top(always_on_top)
            .min_inner_size(480.0, 360.0)
            .on_navigation(move |u| {
                if url_allowed(u) {
                    true
                } else {
                    // Cualquier otro enlace va al navegador del sistema y esta ventana no se mueve.
                    open_in_system_browser(u.as_str());
                    false
                }
            })
            .on_new_window(move |u, _| {
                if url_allowed(&u) {
                    if let Some(w) = handle_new.get_webview_window(LABEL) {
                        let _ = w.navigate(u);
                    }
                } else {
                    open_in_system_browser(u.as_str());
                }
                NewWindowResponse::Deny
            })
            .on_page_load(move |_, p| {
                if matches!(p.event(), PageLoadEvent::Finished) {
                    loaded.store(true, Ordering::SeqCst);
                    status(&handle_load, "loaded");
                }
            });
        let saved = geometry_file(&app).and_then(|f| fs::read_to_string(f).ok()).and_then(|r| parse_geometry(&r));
        b = match saved {
            Some(g) => b.inner_size(g.w as f64, g.h as f64).position(g.x as f64, g.y as f64),
            None => b.inner_size(1100.0, 800.0).center(),
        };
        let win = b.build().map_err(|e| e.to_string())?;
        let app2 = app.clone();
        win.on_window_event(move |ev| match ev {
            WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
                let st = app2.state::<MetaWin>();
                let mut last = st.last_save.lock().unwrap();
                if last.map(|t| t.elapsed() > Duration::from_millis(800)).unwrap_or(true) {
                    *last = Some(Instant::now());
                    save_geometry(&app2);
                }
            }
            WindowEvent::CloseRequested { .. } => save_geometry(&app2),
            _ => {}
        });
    }

    // Si en 15 s no terminó de cargar, la ventana principal ofrece «Abrir en el navegador».
    let (app3, loaded, cur) = (app.clone(), state.loaded.clone(), gen);
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(15));
        if !loaded.load(Ordering::SeqCst) && app3.state::<MetaWin>().generation.load(Ordering::SeqCst) == cur {
            status(&app3, "timeout");
        }
    });
    Ok(())
}

/// «Siempre visible» con la ventana ya abierta.
#[tauri::command]
pub fn set_meta_window_on_top(app: AppHandle, enabled: bool) {
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.set_always_on_top(enabled);
    }
}

/// Respaldo «Abrir en el navegador»: solo MetaSRC y U.GG.
#[tauri::command]
pub fn open_meta_in_browser(url: String) -> Result<(), String> {
    let u = parse_allowed(&url)?;
    open_in_system_browser(u.as_str());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ok(s: &str) -> bool {
        parse_allowed(s).is_ok()
    }

    #[test]
    fn solo_metasrc_y_ugg_por_https() {
        assert!(ok("https://www.metasrc.com/lol/build/kaisa/adc"));
        assert!(ok("https://metasrc.com/lol/build/leesin/jungle"));
        assert!(ok("https://u.gg/lol/champions/wukong/build/top"));
        assert!(ok("https://www.u.gg/lol/champions/nunu/build/jungle"));
        assert!(!ok("http://u.gg/lol/champions/nunu/build"), "sin https no");
        assert!(!ok("https://evil.com/?u=https://u.gg/"));
        assert!(!ok("https://u.gg.evil.com/lol"));
        assert!(!ok("https://evilu.gg/lol"));
        assert!(!ok("https://metasrc.com@evil.com/"));
        assert!(!ok("https://user:pw@u.gg/lol"));
        assert!(!ok("file:///C:/Windows/win.ini"));
        assert!(!ok("tauri://localhost/"));
        assert!(!ok("javascript:alert(1)"));
        assert!(!ok("no es una dirección"));
    }

    #[test]
    fn la_geometria_guardada_solo_vale_si_es_razonable() {
        assert_eq!(parse_geometry(r#"{"x":100,"y":50,"w":1100,"h":800}"#), Some(Geometry { x: 100, y: 50, w: 1100, h: 800 }));
        assert_eq!(parse_geometry(r#"{"x":-32000,"y":-32000,"w":1100,"h":800}"#), None, "minimizada");
        assert_eq!(parse_geometry(r#"{"x":0,"y":0,"w":10,"h":10}"#), None);
        assert_eq!(parse_geometry("basura"), None);
    }
}
