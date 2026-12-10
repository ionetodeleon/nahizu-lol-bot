//! Teclado y mouse a bajo nivel en Windows (sin Tauri y sin crates: FFI manual, para probarlo solo en CI con teclas REALES sintéticas):
//! `rustc --edition 2021 --test src/kbhook.rs -o /tmp/kbhook-tests && /tmp/kbhook-tests`.
//!
//! POR QUÉ: `RegisterHotKey` (lo que usa el plugin de atajos globales) solo avisa al apretar, no deja usar botones del mouse, rechaza teclas que otro
//! programa ya reservó y no sirve para «mantener» combinaciones. Un gancho `WH_KEYBOARD_LL` / `WH_MOUSE_LL` ve CADA tecla apretada y soltada.
//! Solo OBSERVA: siempre devuelve la tecla al sistema (`CallNextHookEx`), no bloquea nada ni envía teclas o clics. Lo que ve se entrega a
//! `hotkeys::Matcher`, que descarta todo lo que no es un atajo: nunca se guarda ni se registra una tecla que no sea un atajo configurado.
//! Límite de Windows (UIPI): un proceso SIN elevar no recibe teclas mientras una ventana ELEVADA (el LoL) tiene el foco. Por eso existe la opción
//! «Iniciar como administrador».

#[cfg(not(windows))]
use std::sync::mpsc::Receiver;

/// Una tecla o botón que pasó por el sistema. `id` = código de tecla virtual (4–6 = botones del mouse; `0x10D` = Enter del teclado numérico).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RawEvent {
    pub id: u32,
    pub down: bool,
    /// La generó un programa (`SendInput`), no un dispositivo físico.
    pub injected: bool,
}

/// La ventana en primer plano: nombre del programa y título (para el log: si el foco está en el LoL, por ejemplo).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Foreground {
    pub pid: u32,
    pub exe: String,
    pub title: String,
}

#[cfg(windows)]
pub use win::{calls, foreground, key_is_down, probe_registered, start, stop};

#[cfg(windows)]
mod win {
    use super::{Foreground, RawEvent};
    use std::ffi::c_void;
    use std::sync::mpsc::{channel, Receiver, Sender};
    use std::sync::Mutex;

    type Handle = *mut c_void;

    #[repr(C)]
    struct Msg {
        hwnd: isize,
        message: u32,
        wparam: usize,
        lparam: isize,
        time: u32,
        pt_x: i32,
        pt_y: i32,
    }
    #[repr(C)]
    struct KbdLl {
        vk: u32,
        scan: u32,
        flags: u32,
        time: u32,
        extra: usize,
    }
    #[repr(C)]
    struct MouseLl {
        pt_x: i32,
        pt_y: i32,
        data: u32,
        flags: u32,
        time: u32,
        extra: usize,
    }

    type HookProc = unsafe extern "system" fn(i32, usize, isize) -> isize;

    #[link(name = "user32")]
    extern "system" {
        fn SetWindowsHookExW(id: i32, proc_: Option<HookProc>, module: Handle, thread: u32) -> Handle;
        fn UnhookWindowsHookEx(h: Handle) -> i32;
        fn CallNextHookEx(h: Handle, code: i32, w: usize, l: isize) -> isize;
        fn GetMessageW(msg: *mut Msg, hwnd: isize, min: u32, max: u32) -> i32;
        fn PostThreadMessageW(thread: u32, msg: u32, w: usize, l: isize) -> i32;
        fn GetAsyncKeyState(vk: i32) -> i16;
        fn GetForegroundWindow() -> isize;
        fn GetWindowThreadProcessId(hwnd: isize, pid: *mut u32) -> u32;
        fn GetWindowTextW(hwnd: isize, buf: *mut u16, max: i32) -> i32;
        fn RegisterHotKey(hwnd: isize, id: i32, mods: u32, vk: u32) -> i32;
        fn UnregisterHotKey(hwnd: isize, id: i32) -> i32;
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentThreadId() -> u32;
        fn GetModuleHandleW(name: *const u16) -> Handle;
        fn GetLastError() -> u32;
        fn OpenProcess(access: u32, inherit: i32, pid: u32) -> Handle;
        fn CloseHandle(h: Handle) -> i32;
        fn QueryFullProcessImageNameW(h: Handle, flags: u32, buf: *mut u16, len: *mut u32) -> i32;
    }

    const WH_KEYBOARD_LL: i32 = 13;
    const WH_MOUSE_LL: i32 = 14;
    const WM_QUIT: u32 = 0x0012;
    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
    const ERROR_HOTKEY_ALREADY_REGISTERED: u32 = 1409;
    const MOD_NOREPEAT: u32 = 0x4000;

    /// Por acá salen los eventos hacia quien procesa (el gancho solo los encola: Windows lo desengancha si tarda más de ~300 ms).
    static TX: Mutex<Option<Sender<RawEvent>>> = Mutex::new(None);
    /// Hilo del gancho (para pararlo).
    static HOOK_THREAD: Mutex<u32> = Mutex::new(0);

    /// Cuántas veces Windows llamó a cada gancho (aunque el evento no sea una tecla que nos interese): si el de teclado queda en 0 mientras el
    /// sondeo ve teclas apretadas, Windows no lo está llamando (por ejemplo, lo desenganchó).
    static KB_CALLS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    static MOUSE_CALLS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

    /// `(llamadas del gancho de teclado, llamadas del gancho de mouse)` desde que arrancó la app.
    pub fn calls() -> (u64, u64) {
        use std::sync::atomic::Ordering::Relaxed;
        (KB_CALLS.load(Relaxed), MOUSE_CALLS.load(Relaxed))
    }

    fn push(ev: RawEvent) {
        if let Ok(g) = TX.lock() {
            if let Some(tx) = g.as_ref() {
                let _ = tx.send(ev);
            }
        }
    }

    unsafe extern "system" fn kb_proc(code: i32, w: usize, l: isize) -> isize {
        KB_CALLS.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        if code == 0 && l != 0 {
            let k = &*(l as *const KbdLl);
            let down = matches!(w as u32, 0x100 | 0x104);
            let up = matches!(w as u32, 0x101 | 0x105);
            if (down || up) && k.vk != 0xE7 {
                // 0xE7 = VK_PACKET (texto de un IME): no es una tecla
                let id = if k.vk == 0x0D && k.flags & 1 != 0 { 0x10D } else { k.vk };
                push(RawEvent { id, down, injected: k.flags & 0x10 != 0 });
            }
        }
        CallNextHookEx(std::ptr::null_mut(), code, w, l)
    }

    unsafe extern "system" fn mouse_proc(code: i32, w: usize, l: isize) -> isize {
        if code == 0 && l != 0 {
            let m = w as u32;
            if !matches!(m, 0x200) {
                MOUSE_CALLS.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            }
            // El movimiento del mouse es lo más frecuente: se descarta primero.
            if matches!(m, 0x207 | 0x208 | 0x20B | 0x20C) {
                let d = &*(l as *const MouseLl);
                let down = matches!(m, 0x207 | 0x20B);
                let id = match m {
                    0x207 | 0x208 => Some(4), // botón del medio
                    _ => match (d.data >> 16) & 0xFFFF {
                        1 => Some(5), // lateral 1 («atrás»)
                        2 => Some(6), // lateral 2 («adelante»)
                        _ => None,
                    },
                };
                if let Some(id) = id {
                    push(RawEvent { id, down, injected: d.flags & 1 != 0 });
                }
            }
        }
        CallNextHookEx(std::ptr::null_mut(), code, w, l)
    }

    /// Instala los ganchos de teclado y mouse en un hilo propio y devuelve por dónde llegan los eventos. Solo se puede tener uno a la vez.
    pub fn start() -> Result<Receiver<RawEvent>, String> {
        {
            let mut t = HOOK_THREAD.lock().unwrap();
            if *t != 0 {
                return Err("el gancho ya está instalado".to_string());
            }
            *t = u32::MAX; // reservado mientras arranca
        }
        let (tx, rx) = channel::<RawEvent>();
        *TX.lock().unwrap() = Some(tx);
        let (ready_tx, ready_rx) = channel::<Result<u32, String>>();
        std::thread::Builder::new()
            .name("nahizu-kbhook".into())
            .spawn(move || unsafe {
                let module = GetModuleHandleW(std::ptr::null());
                let kb = SetWindowsHookExW(WH_KEYBOARD_LL, Some(kb_proc), module, 0);
                if kb.is_null() {
                    let _ = ready_tx.send(Err(format!("Windows no dejó instalar el gancho de teclado (error {})", GetLastError())));
                    return;
                }
                let ms = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_proc), module, 0);
                let _ = ready_tx.send(Ok(GetCurrentThreadId()));
                let mut msg: Msg = std::mem::zeroed();
                while GetMessageW(&mut msg, 0, 0, 0) > 0 {}
                UnhookWindowsHookEx(kb);
                if !ms.is_null() {
                    UnhookWindowsHookEx(ms);
                }
            })
            .map_err(|e| e.to_string())?;
        match ready_rx.recv_timeout(std::time::Duration::from_secs(5)) {
            Ok(Ok(tid)) => {
                *HOOK_THREAD.lock().unwrap() = tid;
                Ok(rx)
            }
            Ok(Err(e)) => {
                *HOOK_THREAD.lock().unwrap() = 0;
                *TX.lock().unwrap() = None;
                Err(e)
            }
            Err(_) => {
                *HOOK_THREAD.lock().unwrap() = 0;
                *TX.lock().unwrap() = None;
                Err("el gancho no arrancó a tiempo".to_string())
            }
        }
    }

    /// Para el gancho (el receptor deja de recibir).
    pub fn stop() {
        let tid = std::mem::replace(&mut *HOOK_THREAD.lock().unwrap(), 0);
        *TX.lock().unwrap() = None;
        if tid != 0 && tid != u32::MAX {
            unsafe {
                PostThreadMessageW(tid, WM_QUIT, 0, 0);
            }
        }
    }

    /// ¿Sigue apretada esa tecla de verdad? (estado del sistema; solo lectura). Los botones del mouse son las teclas virtuales 4–6.
    pub fn key_is_down(id: u32) -> bool {
        let vk = if id == 0x10D { 0x0D } else { id };
        unsafe { (GetAsyncKeyState(vk as i32) as u16 & 0x8000) != 0 }
    }

    /// La ventana en primer plano (si hay y si Windows deja saber de qué programa es: con un programa elevado y nosotros sin elevar, el nombre no se puede leer).
    pub fn foreground() -> Option<Foreground> {
        unsafe {
            let hwnd = GetForegroundWindow();
            if hwnd == 0 {
                return None;
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, &mut pid);
            let mut tbuf = [0u16; 160];
            let tn = GetWindowTextW(hwnd, tbuf.as_mut_ptr(), tbuf.len() as i32).max(0) as usize;
            let title = String::from_utf16_lossy(&tbuf[..tn.min(tbuf.len())]);
            let mut exe = String::new();
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if !h.is_null() {
                let mut buf = [0u16; 520];
                let mut len = buf.len() as u32;
                if QueryFullProcessImageNameW(h, 0, buf.as_mut_ptr(), &mut len) != 0 {
                    let full = String::from_utf16_lossy(&buf[..len as usize]);
                    exe = full.rsplit(['\\', '/']).next().unwrap_or("").to_string();
                }
                CloseHandle(h);
            }
            Some(Foreground { pid, exe, title })
        }
    }

    /// ¿Otro programa tiene reservada ya esa combinación como atajo global? (se intenta reservarla un instante y se suelta). `mods`: 1 Alt, 2 Ctrl,
    /// 4 Shift, 8 Win (los de Windows). `Err(true)` = la usa otro programa; `Err(false)` = no se pudo probar por otra razón.
    pub fn probe_registered(mods: u32, vk: u32) -> Result<(), bool> {
        unsafe {
            let id = 0x4E48; // «NH»
            if RegisterHotKey(0, id, mods | MOD_NOREPEAT, vk) != 0 {
                UnregisterHotKey(0, id);
                Ok(())
            } else {
                Err(GetLastError() == ERROR_HOTKEY_ALREADY_REGISTERED)
            }
        }
    }

    // ---- SendInput: solo para probar con teclas sintéticas reales ----
    #[repr(C)]
    #[derive(Clone, Copy)]
    struct KeybdInput {
        vk: u16,
        scan: u16,
        flags: u32,
        time: u32,
        extra: usize,
    }
    #[repr(C)]
    #[derive(Clone, Copy)]
    struct MouseInput {
        dx: i32,
        dy: i32,
        data: u32,
        flags: u32,
        time: u32,
        extra: usize,
    }
    #[repr(C)]
    union InputUnion {
        ki: KeybdInput,
        mi: MouseInput,
    }
    #[repr(C)]
    struct Input {
        kind: u32,
        u: InputUnion,
    }
    #[link(name = "user32")]
    extern "system" {
        fn SendInput(n: u32, inputs: *const Input, size: i32) -> u32;
    }

    /// Envía una tecla (o botón lateral/medio del mouse) sintética. Solo para pruebas.
    #[allow(dead_code)]
    pub fn send_test_key(id: u32, down: bool) -> bool {
        unsafe {
            let input = if (4..=6).contains(&id) {
                let (flags, data) = match (id, down) {
                    (4, true) => (0x0020, 0),
                    (4, false) => (0x0040, 0),
                    (5, true) => (0x0080, 1),
                    (5, false) => (0x0100, 1),
                    (6, true) => (0x0080, 2),
                    (_, _) => (0x0100, 2),
                };
                Input { kind: 0, u: InputUnion { mi: MouseInput { dx: 0, dy: 0, data, flags, time: 0, extra: 0 } } }
            } else {
                let vk = if id == 0x10D { 0x0D } else { id };
                let mut flags = if down { 0 } else { 2 };
                if matches!(vk, 0x25..=0x28 | 0x21..=0x24 | 0x2D | 0x2E) || id == 0x10D {
                    flags |= 1; // tecla extendida
                }
                Input { kind: 1, u: InputUnion { ki: KeybdInput { vk: vk as u16, scan: 0, flags, time: 0, extra: 0 } } }
            };
            SendInput(1, &input, std::mem::size_of::<Input>() as i32) == 1
        }
    }
}

#[cfg(windows)]
#[allow(unused_imports)]
pub use win::send_test_key;

#[cfg(not(windows))]
pub fn start() -> Result<Receiver<RawEvent>, String> {
    Err("Solo existe en Windows".to_string())
}
#[cfg(not(windows))]
pub fn stop() {}
#[cfg(not(windows))]
pub fn calls() -> (u64, u64) {
    (0, 0)
}
#[cfg(not(windows))]
pub fn key_is_down(_id: u32) -> bool {
    false
}
#[cfg(not(windows))]
pub fn foreground() -> Option<Foreground> {
    None
}
#[cfg(not(windows))]
pub fn probe_registered(_mods: u32, _vk: u32) -> Result<(), bool> {
    Ok(())
}

#[cfg(test)]
mod tests {
    #[cfg(windows)]
    use super::*;
    #[cfg(windows)]
    use std::time::Duration;

    /// Windows de verdad: con el gancho instalado, una F9 REAL (sintética) llega apretada y soltada, una combinación llega entera con el modificador
    /// primero, y los botones laterales del mouse también. Si esto falla en CI, el gancho no ve teclas en esa máquina.
    #[cfg(windows)]
    #[test]
    fn el_gancho_ve_teclas_combinaciones_y_botones_del_mouse_de_verdad() {
        let rx = start().expect("no se pudo instalar el gancho");
        let next = |what: &str| rx.recv_timeout(Duration::from_secs(4)).unwrap_or_else(|_| panic!("el gancho no vio: {what}"));
        // F9 sola
        assert!(send_test_key(0x78, true));
        let e = next("F9 ↓");
        assert_eq!((e.id, e.down, e.injected), (0x78, true, true));
        assert!(send_test_key(0x78, false));
        let e = next("F9 ↑");
        assert_eq!((e.id, e.down), (0x78, false));
        // Ctrl+Espacio (Ctrl primero) y se suelta en el orden contrario
        for (id, down) in [(0xA2u32, true), (0x20, true), (0x20, false), (0xA2, false)] {
            assert!(send_test_key(id, down));
            let e = next(&format!("{id:#x} {down}"));
            assert_eq!((e.id, e.down), (id, down));
        }
        // Ctrl+< del teclado español (VK_OEM_102)
        assert!(send_test_key(0xE2, true));
        assert_eq!(next("OEM_102 ↓").id, 0xE2);
        assert!(send_test_key(0xE2, false));
        next("OEM_102 ↑");
        // botones laterales del mouse
        for id in [5u32, 6, 4] {
            assert!(send_test_key(id, true));
            let e = next(&format!("mouse {id} ↓"));
            assert_eq!((e.id, e.down), (id, true));
            assert!(send_test_key(id, false));
            let e = next(&format!("mouse {id} ↑"));
            assert_eq!((e.id, e.down), (id, false));
        }
        // la F9 SIGUE llegando al sistema (el gancho no la bloquea): el estado de la tecla cambia
        assert!(send_test_key(0x78, true));
        next("F9 ↓ (estado)");
        assert!(key_is_down(0x78), "el gancho se tragó la tecla: debía solo observar");
        assert!(send_test_key(0x78, false));
        next("F9 ↑ (estado)");
        std::thread::sleep(Duration::from_millis(50));
        assert!(!key_is_down(0x78));
        stop();
    }

    #[cfg(windows)]
    #[test]
    fn la_ventana_en_primer_plano_se_puede_leer_sin_romper() {
        // En CI puede no haber ventana: solo se pide que no falle y que, si hay, tenga un pid.
        if let Some(f) = foreground() {
            assert!(f.pid > 0);
        }
    }

    /// Windows de verdad: si otro programa ya reservó la combinación, se sabe («Esta tecla la usa otro programa»); si está libre, no.
    #[cfg(windows)]
    #[test]
    fn se_sabe_si_otro_programa_ya_usa_la_tecla() {
        #[link(name = "user32")]
        extern "system" {
            fn RegisterHotKey(hwnd: isize, id: i32, modifiers: u32, vk: u32) -> i32;
            fn UnregisterHotKey(hwnd: isize, id: i32) -> i32;
        }
        const VK_F7: u32 = 0x76;
        assert_eq!(probe_registered(0, VK_F7), Ok(()), "F7 debía estar libre");
        unsafe {
            assert_eq!(RegisterHotKey(0, 7001, 0x4000, VK_F7), 1);
            assert_eq!(probe_registered(0, VK_F7), Err(true), "otro programa la tenía y no se avisó");
            // con otra combinación sigue libre
            assert_eq!(probe_registered(2, VK_F7), Ok(()));
            UnregisterHotKey(0, 7001);
        }
        assert_eq!(probe_registered(0, VK_F7), Ok(()), "no quedó libre al soltar");
    }

    #[cfg(not(windows))]
    #[test]
    fn fuera_de_windows_no_hay_gancho_y_no_rompe() {
        assert!(super::start().is_err());
        assert!(super::foreground().is_none());
        assert_eq!(super::probe_registered(0, 0x78), Ok(()));
    }
}
