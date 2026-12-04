//! Atajos globales: parte pura (sin Tauri), para probarla sola: `rustc --test src/hotkeys.rs -o /tmp/hotkeys-tests && /tmp/hotkeys-tests`.
//! El registro real lo hace `lib.rs` con el plugin `global-shortcut`; acá viven la limpieza de la lista, el aviso de choque con teclas del LoL
//! y la línea del log (`hotkeys.log`), para que si una tecla no anda quede escrito POR QUÉ.

/// Teclas con las que el LoL ya hace algo (o que Windows usa): se avisa, no se bloquea.
pub fn lol_clash(accel: &str) -> Option<&'static str> {
    let a = accel.trim();
    match a {
        "F1" | "F2" | "F3" | "F4" | "F5" => Some("el LoL usa F1–F5 para elegir aliados"),
        "Tab" => Some("el LoL usa Tab para el marcador"),
        "Escape" => Some("el LoL usa Esc para el menú"),
        "Enter" => Some("el LoL usa Enter para el chat"),
        "F12" => Some("F12 suele ser captura de Steam/GeForce y herramientas de desarrollo"),
        _ => {
            let up = a.to_ascii_uppercase();
            let ctrl_skill = ["CTRL+KEYQ", "CTRL+KEYW", "CTRL+KEYE", "CTRL+KEYR", "CTRL+DIGIT1", "CTRL+DIGIT2", "CTRL+DIGIT3", "CTRL+DIGIT4"];
            if ctrl_skill.contains(&up.as_str()) {
                Some("el LoL usa Ctrl+Q/W/E/R y Ctrl+1–4 para subir habilidades")
            } else {
                None
            }
        }
    }
}

/// Código de tecla virtual de Windows para saber si sigue apretada (`GetAsyncKeyState`): solo las teclas F (F1–F24), que son las que usamos para hablar.
/// Con modificadores (`Ctrl+F9`) cuenta la tecla principal. `None` = no se puede saber cuándo se suelta (entonces se usa el modo alternar).
pub fn vk_for(accel: &str) -> Option<u32> {
    let key = accel.rsplit('+').next()?.trim();
    let n: u32 = key.strip_prefix('F')?.parse().ok()?;
    if (1..=24).contains(&n) {
        Some(0x70 + n - 1)
    } else {
        None
    }
}

/// La lista sin vacíos ni repetidos, en el mismo orden.
pub fn clean(accels: &[String]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for a in accels {
        let t = a.trim();
        if !t.is_empty() && !out.iter().any(|x| x == t) {
            out.push(t.to_string());
        }
    }
    out
}

/// Una línea del log de atajos: «2026-… registro F9: ok» / «registro F9: ERROR …».
pub fn log_line(unix_secs: u64, what: &str, accel: &str, result: Result<(), &str>) -> String {
    match result {
        Ok(()) => format!("[{unix_secs}] {what} {accel}: ok"),
        Err(e) => format!("[{unix_secs}] {what} {accel}: ERROR {e}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn f1_a_f5_chocan_con_el_lol_y_f9_no() {
        assert!(lol_clash("F1").is_some());
        assert!(lol_clash("F5").is_some());
        assert!(lol_clash("F9").is_none());
        assert!(lol_clash("F8").is_none());
        assert!(lol_clash("Ctrl+KeyQ").is_some());
        assert!(lol_clash("Ctrl+Shift+KeyV").is_none());
    }

    #[test]
    fn las_teclas_f_tienen_codigo_virtual() {
        assert_eq!(vk_for("F9"), Some(0x78));
        assert_eq!(vk_for("F1"), Some(0x70));
        assert_eq!(vk_for("Ctrl+F9"), Some(0x78));
        assert_eq!(vk_for("F24"), Some(0x87));
        assert_eq!(vk_for("F25"), None);
        assert_eq!(vk_for("Ctrl+KeyV"), None);
    }

    #[test]
    fn la_lista_sale_sin_repetidos_ni_vacios() {
        let v = vec!["F9".to_string(), " ".into(), "F9".into(), "F8".into()];
        assert_eq!(clean(&v), vec!["F9".to_string(), "F8".to_string()]);
    }

    #[test]
    fn el_log_dice_el_motivo() {
        assert_eq!(log_line(5, "registro", "F9", Ok(())), "[5] registro F9: ok");
        assert!(log_line(5, "registro", "F9", Err("ya en uso")).ends_with("ERROR ya en uso"));
    }

    /// En Windows, de verdad: `RegisterHotKey` (lo que usa el plugin por debajo) acepta F9 y rechaza registrarla dos veces. Si esto falla en CI,
    /// el sistema no deja registrar atajos globales en esa máquina.
    #[cfg(windows)]
    #[test]
    fn windows_registra_y_rechaza_un_atajo_global_repetido() {
        #[link(name = "user32")]
        extern "system" {
            fn RegisterHotKey(hwnd: isize, id: i32, modifiers: u32, vk: u32) -> i32;
            fn UnregisterHotKey(hwnd: isize, id: i32) -> i32;
        }
        const MOD_NOREPEAT: u32 = 0x4000;
        const VK_F9: u32 = 0x78;
        unsafe {
            assert_eq!(RegisterHotKey(0, 7001, MOD_NOREPEAT, VK_F9), 1, "F9 no se pudo registrar");
            assert_eq!(RegisterHotKey(0, 7002, MOD_NOREPEAT, VK_F9), 0, "F9 repetida debía fallar");
            UnregisterHotKey(0, 7001);
            assert_eq!(RegisterHotKey(0, 7003, MOD_NOREPEAT, VK_F9), 1, "F9 no quedó libre al desregistrar");
            UnregisterHotKey(0, 7003);
        }
    }
}
