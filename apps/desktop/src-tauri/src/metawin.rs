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

/// ¿Puede la ventana NAVEGAR a esta dirección? Más amplio que `url_allowed` porque los sitios redirigen: `about:blank` (carga inicial), http→https,
/// sin www→www y el desafío de Cloudflare (`challenges.cloudflare.com`, `/cdn-cgi/`). Lo que queda afuera (un enlace a otro sitio) va al navegador.
pub fn nav_allowed(u: &Url) -> bool {
    if u.scheme() == "about" {
        return u.as_str() == "about:blank";
    }
    if !matches!(u.scheme(), "https" | "http") || !u.username().is_empty() {
        return false;
    }
    let Some(h) = u.host_str().map(|h| h.to_ascii_lowercase()) else { return false };
    HOSTS.contains(&h.as_str()) || h == "cloudflare.com" || h.ends_with(".cloudflare.com")
}

/// Una línea en `meta-window.log` (junto a `hotkeys.log`): cada navegación (permitida o rechazada), cada carga, cada título y cada error.
pub fn meta_log(app: &AppHandle, line: &str) {
    use std::io::Write;
    let Ok(dir) = app.path().app_log_dir() else { return };
    let _ = fs::create_dir_all(&dir);
    let f = dir.join("meta-window.log");
    if fs::metadata(&f).map(|m| m.len() > 200_000).unwrap_or(false) {
        let _ = fs::remove_file(&f);
    }
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    if let Ok(mut file) = fs::OpenOptions::new().create(true).append(true).open(f) {
        let _ = writeln!(file, "[{now}] {line}");
    }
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
    /// Posición y tamaño que llegan en los eventos de la ventana: así al cerrar no hace falta preguntarle nada a la ventana (eso, dentro del
    /// manejador de cierre, es lo que puede trabar el cierre en Windows).
    pos: Mutex<Option<(i32, i32)>>,
    size: Mutex<Option<(u32, u32)>>,
    /// La página ya mandó un título (para la autoprueba de CI).
    pub titled: AtomicBool,
}

fn geometry_file(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("meta-window.json"))
}

/// Guarda lo último que se supo de la ventana. NO toca la ventana (solo memoria y disco): puede llamarse desde el manejador de cierre.
fn save_geometry(app: &AppHandle) {
    let st = app.state::<MetaWin>();
    let (Some((x, y)), Some((w, h))) = (*st.pos.lock().unwrap(), *st.size.lock().unwrap()) else { return };
    let g = Geometry { x, y, w, h };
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

/// Abre (o reutiliza) la ventana en `url`. `always_on_top`: «Siempre visible». Es `async` a propósito: en Windows, crear una ventana desde un
/// comando síncrono (que corre en el hilo principal) puede trabarse y dejar la ventana en blanco.
#[tauri::command]
pub async fn open_meta_window(app: AppHandle, url: String, always_on_top: bool) -> Result<(), String> {
    open_impl(&app, &url, always_on_top)
}

/// Prueba en CI con la app empaquetada: si `NAHIZU_META_TEST_URLS` trae direcciones (separadas por coma), las abre una tras otra (solo MetaSRC/U.GG)
/// y deja en `meta-window.log` qué pasó con cada una. Sin esa variable no hace nada.
pub fn autotest(app: &AppHandle) {
    let Ok(list) = std::env::var("NAHIZU_META_TEST_URLS") else { return };
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(4));
        for u in list.split(',').map(str::trim).filter(|u| !u.is_empty()) {
            meta_log(&app, &format!("autoprueba: abro {u}"));
            app.state::<MetaWin>().titled.store(false, Ordering::SeqCst);
            if let Err(e) = open_impl(&app, u, false) {
                meta_log(&app, &format!("autoprueba: ERROR {e}"));
                continue;
            }
            // Con `NAHIZU_META_TEST_GAP_MS` (prueba de cierre) se espera un tiempo fijo, haya cargado o no; si no, hasta que la página tenga título.
            if let Some(gap) = std::env::var("NAHIZU_META_TEST_GAP_MS").ok().and_then(|v| v.parse::<u64>().ok()) {
                std::thread::sleep(Duration::from_millis(gap));
                continue;
            }
            let t0 = Instant::now();
            while t0.elapsed() < Duration::from_secs(45) && !app.state::<MetaWin>().titled.load(Ordering::SeqCst) && !app.state::<MetaWin>().loaded.load(Ordering::SeqCst) {
                std::thread::sleep(Duration::from_millis(250));
            }
        }
        meta_log(&app, "autoprueba: fin");
    });
}

fn open_impl(app: &AppHandle, url: &str, always_on_top: bool) -> Result<(), String> {
    let target = match parse_allowed(url) {
        Ok(t) => t,
        Err(e) => {
            meta_log(app, &format!("abrir RECHAZADO {url} · {e}"));
            return Err(e);
        }
    };
    let state = app.state::<MetaWin>();
    state.loaded.store(false, Ordering::SeqCst);
    let gen = state.generation.fetch_add(1, Ordering::SeqCst) + 1;
    status(app, "loading");

    if let Some(w) = app.get_webview_window(LABEL) {
        meta_log(app, &format!("reutilizo la ventana → {target}"));
        let _ = w.set_always_on_top(always_on_top);
        let _ = w.unminimize();
        let _ = w.show();
        w.navigate(target).map_err(|e| e.to_string())?;
        let _ = w.set_focus();
    } else {
        meta_log(app, &format!("creo la ventana con WebviewUrl::External({target})"));
        let handle_new = app.clone();
        let handle_nav = app.clone();
        let handle_load = app.clone();
        let loaded = state.loaded.clone();
        let started = Instant::now();
        let mut b = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(target))
            .title("MetaSRC / U.GG · Nahizu Sensei")
            .always_on_top(always_on_top)
            .min_inner_size(480.0, 360.0)
            // Herramientas de desarrollo solo en las compilaciones de debug.
            .devtools(cfg!(debug_assertions))
            .on_navigation(move |u| {
                let ok = nav_allowed(u);
                meta_log(&handle_nav, &format!("navegación {} {}", if ok { "PERMITIDA" } else { "RECHAZADA (se abre en el navegador)" }, u));
                if !ok {
                    // Un enlace a otro sitio va al navegador del sistema y esta ventana no se mueve.
                    open_in_system_browser(u.as_str());
                }
                ok
            })
            .on_new_window(move |u, _| {
                let ok = nav_allowed(&u) && u.scheme() != "about";
                meta_log(&handle_new, &format!("ventana nueva pedida {} {}", if ok { "→ misma ventana" } else { "→ navegador" }, u));
                if ok {
                    if let Some(w) = handle_new.get_webview_window(LABEL) {
                        let _ = w.navigate(u);
                    }
                } else {
                    open_in_system_browser(u.as_str());
                }
                NewWindowResponse::Deny
            })
            .on_document_title_changed(|w, title| {
                meta_log(w.app_handle(), &format!("título «{title}»"));
                if !title.trim().is_empty() {
                    w.app_handle().state::<MetaWin>().titled.store(true, Ordering::SeqCst);
                }
            })
            .on_page_load(move |w, p| {
                let ev = match p.event() {
                    PageLoadEvent::Started => "empezó",
                    PageLoadEvent::Finished => "terminó",
                };
                meta_log(&handle_load, &format!("carga {ev}: {} (+{} ms)", p.url(), started.elapsed().as_millis()));
                if matches!(p.event(), PageLoadEvent::Finished) {
                    loaded.store(true, Ordering::SeqCst);
                    status(&handle_load, "loaded");
                    let _ = w;
                }
            });
        // Carpeta de datos de WebView2 propia: sin cookies ni caché compartidas con la ventana principal.
        if let Ok(d) = app.path().app_local_data_dir() {
            b = b.data_directory(d.join("meta-webview"));
        }
        let saved = geometry_file(app).and_then(|f| fs::read_to_string(f).ok()).and_then(|r| parse_geometry(&r));
        b = match saved {
            Some(g) => b.inner_size(g.w as f64, g.h as f64).position(g.x as f64, g.y as f64),
            None => b.inner_size(1100.0, 800.0).center(),
        };
        let win = b.build().map_err(|e| {
            meta_log(app, &format!("no se pudo crear la ventana: {e}"));
            e.to_string()
        })?;
        meta_log(app, "ventana creada");
        #[cfg(windows)]
        log_navigation_errors(app, &win);
        #[cfg(windows)]
        close_on_escape(app, &win);
        let app2 = app.clone();
        win.on_window_event(move |ev| match ev {
            WindowEvent::Moved(p) => {
                let st = app2.state::<MetaWin>();
                *st.pos.lock().unwrap() = Some((p.x, p.y));
                remember(&app2);
            }
            WindowEvent::Resized(sz) => {
                let st = app2.state::<MetaWin>();
                *st.size.lock().unwrap() = Some((sz.width, sz.height));
                remember(&app2);
            }
            // El cierre NUNCA se frena ni espera nada: se guarda en otro hilo lo que ya se sabe y la ventana se destruye.
            WindowEvent::CloseRequested { .. } => {
                meta_log(&app2, "cierre pedido (X, Alt+F4 o Esc)");
                let a = app2.clone();
                std::thread::spawn(move || save_geometry(&a));
            }
            WindowEvent::Destroyed => {
                meta_log(&app2, "ventana cerrada");
                let st = app2.state::<MetaWin>();
                st.loaded.store(true, Ordering::SeqCst);
                status(&app2, "closed");
            }
            _ => {}
        });
    }

    // Si en 15 s no terminó de cargar, la ventana principal ofrece «Abrir en el navegador».
    let (app3, loaded, cur) = (app.clone(), state.loaded.clone(), gen);
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(15));
        if !loaded.load(Ordering::SeqCst) && app3.state::<MetaWin>().generation.load(Ordering::SeqCst) == cur {
            meta_log(&app3, "a los 15 s sigue sin terminar de cargar");
            status(&app3, "timeout");
        }
    });
    Ok(())
}

/// Windows: anota el resultado de cada navegación de WebView2 (éxito o el código de error: sin conexión, certificado, bloqueo…).
#[cfg(windows)]
fn log_navigation_errors(app: &AppHandle, win: &tauri::WebviewWindow) {
    let app = app.clone();
    let _ = win.with_webview(move |wv| unsafe {
        use webview2_com::NavigationCompletedEventHandler;
        let Ok(core) = wv.controller().CoreWebView2() else { return };
        let mut token = Default::default();
        let handler = NavigationCompletedEventHandler::create(Box::new(move |_, args| {
            if let Some(a) = args {
                let (mut ok, mut status) = (Default::default(), Default::default());
                let _ = a.IsSuccess(&mut ok);
                let _ = a.WebErrorStatus(&mut status);
                meta_log(&app, &format!("navegación completada · éxito: {} · código de error WebView2: {}", ok.as_bool(), status.0));
            }
            Ok(())
        }));
        let _ = core.add_NavigationCompleted(&handler, &mut token);
    });
}

/// Guarda la posición y el tamaño, como mucho cada 800 ms y en otro hilo.
fn remember(app: &AppHandle) {
    let st = app.state::<MetaWin>();
    let mut last = st.last_save.lock().unwrap();
    if last.map(|t| t.elapsed() > Duration::from_millis(800)).unwrap_or(true) {
        *last = Some(Instant::now());
        let a = app.clone();
        std::thread::spawn(move || save_geometry(&a));
    }
}

/// Windows: Esc cierra la ventana, aunque la página no haya cargado. Es una tecla de la propia ventana (WebView2 la avisa antes que la página);
/// no se inyecta nada en la página ni se lee su contenido.
#[cfg(windows)]
fn close_on_escape(app: &AppHandle, win: &tauri::WebviewWindow) {
    let app = app.clone();
    let _ = win.with_webview(move |wv| unsafe {
        use webview2_com::AcceleratorKeyPressedEventHandler;
        let mut token = Default::default();
        let handler = AcceleratorKeyPressedEventHandler::create(Box::new(move |_, args| {
            if let Some(a) = args {
                let (mut kind, mut vk) = (Default::default(), 0u32);
                let _ = a.KeyEventKind(&mut kind);
                let _ = a.VirtualKey(&mut vk);
                // 0 = tecla abajo, 2 = tecla de sistema abajo (con Alt apretada). Esc y Alt+F4 cierran SIEMPRE, aunque la página no haya cargado.
                let down = kind.0 == 0 || kind.0 == 2;
                let esc = vk == 0x1B && down;
                let alt_f4 = vk == 0x73 && kind.0 == 2;
                if esc || alt_f4 {
                    let _ = a.SetHandled(true);
                    let app2 = app.clone();
                    std::thread::spawn(move || {
                        meta_log(&app2, if esc { "Esc: cierro la ventana" } else { "Alt+F4: cierro la ventana" });
                        if let Some(w) = app2.get_webview_window(LABEL) {
                            let _ = w.close();
                        }
                    });
                }
            }
            Ok(())
        }));
        let _ = wv.controller().add_AcceleratorKeyPressed(&handler, &mut token);
    });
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
    fn la_navegacion_deja_pasar_redirecciones_y_el_desafio_de_cloudflare_pero_no_otros_sitios() {
        let n = |s: &str| nav_allowed(&Url::parse(s).unwrap());
        assert!(n("about:blank"), "carga inicial");
        assert!(n("http://metasrc.com/lol"), "http→https lo redirige el sitio");
        assert!(n("https://metasrc.com/lol/build/ahri"), "sin www");
        assert!(n("https://www.u.gg/lol/champions/ahri/build"));
        assert!(n("https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/b/orchestrate"));
        assert!(n("https://www.metasrc.com/cdn-cgi/l/chk_jschl?x=1"));
        assert!(!n("about:srcdoc"));
        assert!(!n("https://google.com/"));
        assert!(!n("https://cloudflare.com.evil.com/"));
        assert!(!n("https://evilcloudflare.com/"));
        assert!(!n("https://user@u.gg/"));
        assert!(!n("file:///C:/x"));
        assert!(!n("javascript:alert(1)"));
    }

    #[test]
    fn la_geometria_guardada_solo_vale_si_es_razonable() {
        assert_eq!(parse_geometry(r#"{"x":100,"y":50,"w":1100,"h":800}"#), Some(Geometry { x: 100, y: 50, w: 1100, h: 800 }));
        assert_eq!(parse_geometry(r#"{"x":-32000,"y":-32000,"w":1100,"h":800}"#), None, "minimizada");
        assert_eq!(parse_geometry(r#"{"x":0,"y":0,"w":10,"h":10}"#), None);
        assert_eq!(parse_geometry("basura"), None);
    }
}
