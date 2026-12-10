//! Prueba de punta a punta en Windows (solo CI): teclas REALES sintéticas → gancho de bajo nivel → motor de atajos → «apretado»/«soltado».
//! `rustc --edition 2021 --test src/hotkeys_e2e.rs -o /tmp/hotkeys-e2e && /tmp/hotkeys-e2e` (no forma parte del programa).
#![allow(dead_code)]

#[path = "hotkeys.rs"]
mod hotkeys;
#[path = "kbhook.rs"]
mod kbhook;

#[cfg(windows)]
mod e2e {
    use super::{hotkeys, kbhook};
    use std::time::{Duration, Instant};

    /// Mismo bucle que usa la app: eventos del gancho → motor; devuelve lo que avisó el motor hasta que llegan `n` avisos.
    fn run(m: &mut hotkeys::Matcher, rx: &std::sync::mpsc::Receiver<kbhook::RawEvent>, n: usize) -> Vec<String> {
        let mut out = Vec::new();
        let t0 = Instant::now();
        while out.len() < n && t0.elapsed() < Duration::from_secs(5) {
            if let Ok(e) = rx.recv_timeout(Duration::from_millis(100)) {
                for ev in m.feed(e.id, e.down) {
                    out.push(format!("{}{}:{}", if ev.pressed { "↓" } else { "↑" }, ev.accel, ev.action));
                }
            }
        }
        out
    }

    /// Lo que avisa el motor hasta que pasa un rato sin eventos (para comprobar que NO avisa).
    fn quiet(m: &mut hotkeys::Matcher, rx: &std::sync::mpsc::Receiver<kbhook::RawEvent>) -> Vec<String> {
        let mut out = Vec::new();
        while let Ok(e) = rx.recv_timeout(Duration::from_millis(400)) {
            for ev in m.feed(e.id, e.down) {
                out.push(format!("{}{}:{}", if ev.pressed { "↓" } else { "↑" }, ev.accel, ev.action));
            }
        }
        out
    }

    fn send(keys: &[(u32, bool)]) {
        for (id, down) in keys {
            assert!(kbhook::send_test_key(*id, *down), "SendInput falló con {id:#x}");
        }
    }

    #[test]
    fn de_punta_a_punta_teclas_combinaciones_y_mouse() {
        let rx = kbhook::start().expect("gancho");
        let mut m = hotkeys::Matcher::default();
        m.set_bindings(&[
            ("ptt".into(), "Ctrl+Space".into()),
            ("confirm".into(), "F10".into()),
            ("discard".into(), "Mouse4".into()),
            ("extra".into(), "Ctrl+IntlBackslash".into()),
        ]);

        // F10 sola: avisa al apretar y al soltar
        send(&[(0x79, true), (0x79, false)]);
        assert_eq!(run(&mut m, &rx, 2), ["↓F10:confirm", "↑F10:confirm"]);

        // Ctrl+Espacio mantenido: se suelta al soltar CUALQUIERA (primero el modificador)
        send(&[(0xA2, true), (0x20, true), (0xA2, false), (0x20, false)]);
        assert_eq!(run(&mut m, &rx, 2), ["↓Ctrl+Space:ptt", "↑Ctrl+Space:ptt"]);
        // y al revés (primero la tecla principal)
        send(&[(0xA2, true), (0x20, true), (0x20, false), (0xA2, false)]);
        assert_eq!(run(&mut m, &rx, 2), ["↓Ctrl+Space:ptt", "↑Ctrl+Space:ptt"]);

        // Ctrl+< del teclado español
        send(&[(0xA2, true), (0xE2, true), (0xE2, false), (0xA2, false)]);
        assert_eq!(run(&mut m, &rx, 2), ["↓Ctrl+IntlBackslash:extra", "↑Ctrl+IntlBackslash:extra"]);

        // botón lateral del mouse
        send(&[(5, true), (5, false)]);
        assert_eq!(run(&mut m, &rx, 2), ["↓Mouse4:discard", "↑Mouse4:discard"]);

        // una tecla que no es atajo no avisa de nada
        send(&[(0x41, true), (0x41, false)]);
        assert!(quiet(&mut m, &rx).is_empty());

        // la red de seguridad: si el estado real de la tecla dice «suelta», se da por soltada
        send(&[(0xA2, true), (0x20, true)]);
        assert_eq!(run(&mut m, &rx, 1), ["↓Ctrl+Space:ptt"]);
        send(&[(0x20, false), (0xA2, false)]);
        std::thread::sleep(Duration::from_millis(100));
        let stale = m.release_stale(&|id| kbhook::key_is_down(id));
        // el gancho ya avisó el soltar; la red de seguridad no repite nada
        let _ = quiet(&mut m, &rx);
        assert!(stale.is_empty() || !m.any_active());
        assert!(!m.any_active());
        kbhook::stop();
    }

    /// Sin gancho (como si Windows no lo dejara instalar): el sondeo del estado real del teclado igual detecta la tecla apretada y soltada.
    #[test]
    fn el_sondeo_anda_sin_gancho() {
        let mut m = hotkeys::Matcher::default();
        m.set_bindings(&[("ptt".to_string(), "F9".to_string())]);
        assert!(m.tick(&|id| kbhook::key_is_down(id)).is_empty());
        assert!(kbhook::send_test_key(0x78, true));
        std::thread::sleep(Duration::from_millis(100));
        let down = m.tick(&|id| kbhook::key_is_down(id));
        assert_eq!(down.len(), 1, "el sondeo no vio F9 apretada");
        assert!(down[0].pressed && down[0].poll);
        assert!(kbhook::send_test_key(0x78, false));
        std::thread::sleep(Duration::from_millis(100));
        let up = m.tick(&|id| kbhook::key_is_down(id));
        assert_eq!(up.len(), 1, "el sondeo no vio F9 soltada");
        assert!(!up[0].pressed);
    }
}
