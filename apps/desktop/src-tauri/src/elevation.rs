//! Elevación (UAC) en Windows, sin Tauri y sin crates (FFI manual) para probarla sola en CI:
//! `rustc --test src/elevation.rs -o /tmp/elevation-tests && /tmp/elevation-tests`.
//!
//! PROBLEMA: el juego corre elevado y Windows (UIPI) no deja que un proceso SIN elevar reciba/lea teclas globales mientras el juego está en foco.
//! Por eso el push-to-talk anda si Nahizu se ejecuta «como administrador». Esto detecta el estado, relanza la app elevada y marca los accesos
//! directos con «Ejecutar como administrador» (si el usuario lo eligió). NO es requisito del manifiesto: sigue siendo opcional.
//! Los procesos hijos (el server local: `node.exe`, sidecar) heredan la elevación de la app, y el instalador del updater también.

use std::path::{Path, PathBuf};

/// Foto del estado: ¿esta app está elevada?, ¿hay un juego corriendo?, ¿está elevado? (`None` = no se pudo saber).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ElevationState {
    pub supported: bool,
    pub elevated: bool,
    pub game_running: bool,
    pub game_elevated: Option<bool>,
}

/// Nombre del proceso de la partida (no el cliente): es donde hace falta que las teclas lleguen.
pub const GAME_EXE: &str = "League of Legends.exe";
/// Argumento con el que se relanza la app elevada: espera a que el proceso viejo termine (si no, la «instancia única» lo confundiría con un segundo Nahizu).
pub const WAIT_ARG: &str = "--relaunch-wait=";

/// `--relaunch-wait=1234` → `Some(1234)`.
pub fn parse_wait_pid(args: &[String]) -> Option<u32> {
    args.iter().find_map(|a| a.strip_prefix(WAIT_ARG)).and_then(|n| n.trim().parse().ok())
}

/// Prende o apaga «Ejecutar como administrador» (`SLDF_RUNAS_USER`, bit 13 de `LinkFlags`: byte 0x15, valor 0x20) en los bytes de un `.lnk`.
/// `false` si no parece un acceso directo (cabecera de 0x4C bytes).
pub fn set_runas_flag(bytes: &mut [u8], on: bool) -> bool {
    if bytes.len() < 0x4C || bytes[0..4] != [0x4C, 0, 0, 0] {
        return false;
    }
    if on {
        bytes[0x15] |= 0x20;
    } else {
        bytes[0x15] &= !0x20;
    }
    true
}

/// ¿El `.lnk` ya tiene «Ejecutar como administrador»?
pub fn has_runas_flag(bytes: &[u8]) -> bool {
    bytes.len() >= 0x4C && bytes[0..4] == [0x4C, 0, 0, 0] && bytes[0x15] & 0x20 != 0
}

/// Cambia el flag de un acceso directo en disco. `Ok(false)` si no existe o no es un `.lnk`.
pub fn patch_shortcut(path: &Path, on: bool) -> std::io::Result<bool> {
    if !path.exists() {
        return Ok(false);
    }
    let mut b = std::fs::read(path)?;
    if !set_runas_flag(&mut b, on) {
        return Ok(false);
    }
    std::fs::write(path, b)?;
    Ok(true)
}

/// Dónde están los accesos directos que crea el instalador (menú Inicio y escritorio, también con el escritorio en OneDrive).
pub fn shortcut_paths(product: &str) -> Vec<PathBuf> {
    let file = format!("{product}.lnk");
    let mut v = Vec::new();
    if let Ok(appdata) = std::env::var("APPDATA") {
        v.push(PathBuf::from(&appdata).join("Microsoft/Windows/Start Menu/Programs").join(&file));
        v.push(PathBuf::from(&appdata).join("Microsoft/Windows/Start Menu/Programs").join(product).join(&file));
    }
    if let Ok(home) = std::env::var("USERPROFILE") {
        v.push(PathBuf::from(&home).join("Desktop").join(&file));
        v.push(PathBuf::from(&home).join("OneDrive/Desktop").join(&file));
    }
    v
}

#[cfg(windows)]
mod win {
    use std::ffi::c_void;
    type Handle = *mut c_void;

    #[repr(C)]
    struct TokenElevation {
        token_is_elevated: u32,
    }
    #[repr(C)]
    struct ProcessEntry32W {
        size: u32,
        usage: u32,
        pid: u32,
        heap: usize,
        module: u32,
        threads: u32,
        parent: u32,
        pri: i32,
        flags: u32,
        exe: [u16; 260],
    }
    #[repr(C)]
    struct ShellExecuteInfoW {
        size: u32,
        mask: u32,
        hwnd: Handle,
        verb: *const u16,
        file: *const u16,
        params: *const u16,
        dir: *const u16,
        show: i32,
        inst: Handle,
        id_list: *mut c_void,
        class: *const u16,
        key: Handle,
        hot_key: u32,
        icon: Handle,
        process: Handle,
    }

    #[link(name = "advapi32")]
    extern "system" {
        fn OpenProcessToken(process: Handle, access: u32, token: *mut Handle) -> i32;
        fn GetTokenInformation(token: Handle, class: u32, info: *mut c_void, len: u32, ret: *mut u32) -> i32;
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentProcess() -> Handle;
        fn GetCurrentProcessId() -> u32;
        fn OpenProcess(access: u32, inherit: i32, pid: u32) -> Handle;
        fn CloseHandle(h: Handle) -> i32;
        fn GetLastError() -> u32;
        fn CreateToolhelp32Snapshot(flags: u32, pid: u32) -> Handle;
        fn Process32FirstW(snap: Handle, e: *mut ProcessEntry32W) -> i32;
        fn Process32NextW(snap: Handle, e: *mut ProcessEntry32W) -> i32;
        fn WaitForSingleObject(h: Handle, ms: u32) -> u32;
    }
    #[link(name = "shell32")]
    extern "system" {
        fn ShellExecuteExW(info: *mut ShellExecuteInfoW) -> i32;
    }

    const TOKEN_QUERY: u32 = 0x0008;
    const TOKEN_ELEVATION: u32 = 20;
    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
    const SYNCHRONIZE: u32 = 0x0010_0000;
    const TH32CS_SNAPPROCESS: u32 = 2;
    const ERROR_ACCESS_DENIED: u32 = 5;
    const ERROR_CANCELLED: u32 = 1223;

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn token_elevated(token: Handle) -> Option<bool> {
        let mut e = TokenElevation { token_is_elevated: 0 };
        let mut ret = 0u32;
        let ok = unsafe { GetTokenInformation(token, TOKEN_ELEVATION, &mut e as *mut _ as *mut c_void, std::mem::size_of::<TokenElevation>() as u32, &mut ret) };
        if ok != 0 { Some(e.token_is_elevated != 0) } else { None }
    }

    pub fn current_elevated() -> bool {
        unsafe {
            let mut tok: Handle = std::ptr::null_mut();
            if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut tok) == 0 {
                return false;
            }
            let r = token_elevated(tok).unwrap_or(false);
            CloseHandle(tok);
            r
        }
    }

    pub fn current_pid() -> u32 {
        unsafe { GetCurrentProcessId() }
    }

    /// ¿Está elevado ese proceso? Si estamos SIN elevar y Windows niega el acceso, es justamente porque el otro está elevado.
    pub fn process_elevated(pid: u32) -> Option<bool> {
        unsafe {
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if h.is_null() {
                return if GetLastError() == ERROR_ACCESS_DENIED { Some(true) } else { None };
            }
            let mut tok: Handle = std::ptr::null_mut();
            let r = if OpenProcessToken(h, TOKEN_QUERY, &mut tok) != 0 {
                let r = token_elevated(tok);
                CloseHandle(tok);
                r
            } else if GetLastError() == ERROR_ACCESS_DENIED {
                Some(true)
            } else {
                None
            };
            CloseHandle(h);
            r
        }
    }

    /// PID del primer proceso con ese nombre de ejecutable (sin distinguir mayúsculas).
    pub fn find_pid(exe: &str) -> Option<u32> {
        unsafe {
            let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if snap as isize == -1 || snap.is_null() {
                return None;
            }
            let mut e: ProcessEntry32W = std::mem::zeroed();
            e.size = std::mem::size_of::<ProcessEntry32W>() as u32;
            let mut found = None;
            let mut ok = Process32FirstW(snap, &mut e);
            while ok != 0 {
                let len = e.exe.iter().position(|&c| c == 0).unwrap_or(e.exe.len());
                if String::from_utf16_lossy(&e.exe[..len]).eq_ignore_ascii_case(exe) {
                    found = Some(e.pid);
                    break;
                }
                ok = Process32NextW(snap, &mut e);
            }
            CloseHandle(snap);
            found
        }
    }

    /// Espera (hasta `ms`) a que termine un proceso. Si ya no existe, vuelve al instante.
    pub fn wait_exit(pid: u32, ms: u32) {
        unsafe {
            let h = OpenProcess(SYNCHRONIZE, 0, pid);
            if !h.is_null() {
                WaitForSingleObject(h, ms);
                CloseHandle(h);
            }
        }
    }

    /// Lanza `exe` con el verbo `runas` (pide el permiso de Windows). `Err("cancelado")` si el usuario dice que no.
    pub fn runas(exe: &str, params: &str) -> Result<(), String> {
        let verb = wide("runas");
        let file = wide(exe);
        let par = wide(params);
        let mut info: ShellExecuteInfoW = unsafe { std::mem::zeroed() };
        info.size = std::mem::size_of::<ShellExecuteInfoW>() as u32;
        info.verb = verb.as_ptr();
        info.file = file.as_ptr();
        info.params = par.as_ptr();
        info.show = 1;
        let ok = unsafe { ShellExecuteExW(&mut info) };
        if ok != 0 {
            return Ok(());
        }
        let code = unsafe { GetLastError() };
        Err(if code == ERROR_CANCELLED { "cancelado".to_string() } else { format!("Windows devolvió el error {code}") })
    }
}

/// Estado actual. Fuera de Windows no aplica (`supported: false`).
pub fn state() -> ElevationState {
    #[cfg(windows)]
    {
        let pid = win::find_pid(GAME_EXE);
        ElevationState {
            supported: true,
            elevated: win::current_elevated(),
            game_running: pid.is_some(),
            game_elevated: pid.and_then(win::process_elevated),
        }
    }
    #[cfg(not(windows))]
    {
        ElevationState { supported: false, elevated: false, game_running: false, game_elevated: None }
    }
}

/// ¿Esta app está elevada? (para el log de atajos)
pub fn app_elevated() -> bool {
    #[cfg(windows)]
    {
        win::current_elevated()
    }
    #[cfg(not(windows))]
    {
        false
    }
}

/// ¿El juego está elevado y nosotros no? (el caso en que el push-to-talk no llega).
pub fn needs_elevation(s: &ElevationState) -> bool {
    s.supported && !s.elevated && s.game_elevated == Some(true)
}

/// Espera a que termine el proceso `pid` (para el relanzamiento elevado). No hace nada fuera de Windows.
pub fn wait_for_exit(pid: u32, ms: u32) {
    #[cfg(windows)]
    win::wait_exit(pid, ms);
    #[cfg(not(windows))]
    let _ = (pid, ms);
}

/// Relanza este mismo programa con permisos de administrador (aparece el aviso de Windows). El que llama debe cerrar la app si devuelve `Ok`.
pub fn relaunch_elevated() -> Result<(), String> {
    #[cfg(windows)]
    {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        win::runas(&exe.to_string_lossy(), &format!("{WAIT_ARG}{}", win::current_pid()))
    }
    #[cfg(not(windows))]
    Err("Solo existe en Windows".to_string())
}

/// PID de este proceso y estado de elevación de uno cualquiera (para probar que los hijos heredan la elevación).
#[cfg(windows)]
pub fn process_elevated(pid: u32) -> Option<bool> {
    win::process_elevated(pid)
}
#[cfg(windows)]
pub fn find_pid(exe: &str) -> Option<u32> {
    win::find_pid(exe)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lnk() -> Vec<u8> {
        let mut b = vec![0u8; 0x4C];
        b[0] = 0x4C;
        b[0x14] = 0x81; // flags de un acceso directo común
        b
    }

    #[test]
    fn el_pid_de_espera_se_lee_de_los_argumentos() {
        let a = |v: &[&str]| v.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(parse_wait_pid(&a(&["app.exe", "--relaunch-wait=4242"])), Some(4242));
        assert_eq!(parse_wait_pid(&a(&["app.exe"])), None);
        assert_eq!(parse_wait_pid(&a(&["app.exe", "--relaunch-wait=abc"])), None);
    }

    #[test]
    fn el_flag_de_administrador_se_prende_y_se_apaga_sin_tocar_el_resto() {
        let mut b = lnk();
        assert!(!has_runas_flag(&b));
        assert!(set_runas_flag(&mut b, true));
        assert!(has_runas_flag(&b));
        assert_eq!(b[0x14], 0x81); // los otros flags quedan
        assert!(set_runas_flag(&mut b, false));
        assert!(!has_runas_flag(&b));
        assert_eq!(b, lnk());
    }

    #[test]
    fn no_toca_archivos_que_no_son_accesos_directos() {
        let mut corto = vec![1u8; 10];
        assert!(!set_runas_flag(&mut corto, true));
        let mut otro = vec![0u8; 0x4C];
        assert!(!set_runas_flag(&mut otro, true));
        assert_eq!(otro, vec![0u8; 0x4C]);
    }

    #[test]
    fn parchear_en_disco_y_sin_archivo() {
        let dir = std::env::temp_dir().join(format!("nahizu-elev-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let p = dir.join("x.lnk");
        assert_eq!(patch_shortcut(&p, true).unwrap(), false); // no existe
        std::fs::write(&p, lnk()).unwrap();
        assert!(patch_shortcut(&p, true).unwrap());
        assert!(has_runas_flag(&std::fs::read(&p).unwrap()));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn necesita_elevar_solo_si_el_juego_esta_elevado_y_la_app_no() {
        let s = |sup, el, run, g| ElevationState { supported: sup, elevated: el, game_running: run, game_elevated: g };
        assert!(needs_elevation(&s(true, false, true, Some(true))));
        assert!(!needs_elevation(&s(true, true, true, Some(true)))); // ya está elevada
        assert!(!needs_elevation(&s(true, false, true, Some(false)))); // el juego no está elevado
        assert!(!needs_elevation(&s(true, false, false, None))); // sin juego
        assert!(!needs_elevation(&s(false, false, true, Some(true)))); // no es Windows
    }

    /// Solo en Windows: el estado real. Los hijos (el server local) heredan la elevación de la app, igual que el instalador del updater.
    #[cfg(windows)]
    #[test]
    fn en_windows_el_estado_propio_y_los_hijos_son_coherentes() {
        let me = std::process::id();
        let own = process_elevated(me);
        assert_eq!(own, Some(current()), "el estado leído por pid coincide con el del token propio");
        // Un hijo (como `node.exe`, el sidecar) hereda la elevación.
        let mut child = std::process::Command::new("cmd").args(["/c", "ping -n 4 127.0.0.1 >nul"]).spawn().unwrap();
        assert_eq!(process_elevated(child.id()), own, "el hijo tiene la misma elevación que la app");
        assert!(find_pid("cmd.exe").is_some());
        let _ = child.kill();
        assert!(find_pid("proceso-que-no-existe.exe").is_none());
        // Estado completo sin juego abierto.
        let s = state();
        assert!(s.supported && !s.game_running && s.game_elevated.is_none());
        assert!(!needs_elevation(&s));
    }

    #[cfg(windows)]
    fn current() -> bool {
        state().elevated
    }

    /// Solo en Windows, con un acceso directo real creado por el shell (`NAHIZU_TEST_LNK`): se marca y sigue siendo un acceso directo válido.
    #[cfg(windows)]
    #[test]
    fn en_windows_un_acceso_directo_real_se_marca() {
        let Ok(p) = std::env::var("NAHIZU_TEST_LNK") else { return };
        let p = std::path::PathBuf::from(p);
        assert!(!has_runas_flag(&std::fs::read(&p).unwrap()));
        assert!(patch_shortcut(&p, true).unwrap());
        assert!(has_runas_flag(&std::fs::read(&p).unwrap()));
    }
}
