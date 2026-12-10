//! Atajos globales: parte pura (sin Tauri ni Windows), para probarla sola: `rustc --test src/hotkeys.rs -o /tmp/hotkeys-tests && /tmp/hotkeys-tests`.
//!
//! Un atajo es un TEXTO (`F9`, `Ctrl+Space`, `Ctrl+IntlBackslash`, `Alt+KeyX`, `Mouse4`, `Ctrl+Alt`): modificadores + UNA tecla o botón del mouse (o solo
//! modificadores). Cualquier tecla vale: no hay lista permitida. El motor (`Matcher`) recibe lo que ve el gancho de bajo nivel de Windows (`kbhook.rs`)
//! y avisa «apretado» cuando se completa la combinación y «soltado» cuando se suelta CUALQUIERA de sus teclas (mantener para hablar con combinaciones).
//! Solo OBSERVA: no bloquea ni envía teclas o clics (regla de Riot), y no guarda ni registra las teclas que no son un atajo.

/// Modificadores como bits.
pub const CTRL: u8 = 1;
pub const ALT: u8 = 2;
pub const SHIFT: u8 = 4;
pub const META: u8 = 8;

/// Identificador de «Enter del teclado numérico» (el mismo VK de Enter, pero extendido).
pub const NUMPAD_ENTER: u32 = 0x10D;

/// Una combinación ya entendida: modificadores exactos + la tecla/botón principal (o `None` = solo modificadores).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Chord {
    pub mods: u8,
    pub main: Option<u32>,
}

/// Tabla de nombres de tecla (`KeyboardEvent.code` de la web) ↔ código de tecla virtual de Windows. Los botones del mouse van como teclas virtuales 4–6.
const NAMED: &[(&str, u32)] = &[
    ("Space", 0x20), ("Enter", 0x0D), ("NumpadEnter", NUMPAD_ENTER), ("Tab", 0x09), ("Backspace", 0x08), ("Escape", 0x1B),
    ("CapsLock", 0x14), ("Insert", 0x2D), ("Delete", 0x2E), ("Home", 0x24), ("End", 0x23), ("PageUp", 0x21), ("PageDown", 0x22),
    ("ArrowLeft", 0x25), ("ArrowUp", 0x26), ("ArrowRight", 0x27), ("ArrowDown", 0x28), ("PrintScreen", 0x2C), ("ScrollLock", 0x91),
    ("Pause", 0x13), ("NumLock", 0x90), ("ContextMenu", 0x5D), ("Backquote", 0xC0), ("Minus", 0xBD), ("Equal", 0xBB),
    ("BracketLeft", 0xDB), ("BracketRight", 0xDD), ("Backslash", 0xDC), ("Semicolon", 0xBA), ("Quote", 0xDE), ("Comma", 0xBC),
    ("Period", 0xBE), ("Slash", 0xBF), ("IntlBackslash", 0xE2), ("NumpadMultiply", 0x6A), ("NumpadAdd", 0x6B),
    ("NumpadSubtract", 0x6D), ("NumpadDecimal", 0x6E), ("NumpadDivide", 0x6F), ("Mouse3", 0x04), ("Mouse4", 0x05), ("Mouse5", 0x06),
];

/// Tecla principal de un nombre (`F9`, `KeyV`, `Digit1`, `Numpad3`, `IntlBackslash`, `Mouse4`…). `None` si no existe.
pub fn code_to_id(code: &str) -> Option<u32> {
    if let Some(&(_, v)) = NAMED.iter().find(|(n, _)| *n == code) {
        return Some(v);
    }
    if let Some(l) = code.strip_prefix("Key") {
        let c = l.chars().next()?;
        if l.len() == 1 && c.is_ascii_uppercase() {
            return Some(c as u32);
        }
    }
    if let Some(d) = code.strip_prefix("Digit") {
        let n: u32 = d.parse().ok().filter(|n| *n <= 9 && d.len() == 1)?;
        return Some(0x30 + n);
    }
    if let Some(d) = code.strip_prefix("Numpad") {
        let n: u32 = d.parse().ok().filter(|n| *n <= 9 && d.len() == 1)?;
        return Some(0x60 + n);
    }
    if let Some(f) = code.strip_prefix('F') {
        let n: u32 = f.parse().ok().filter(|n| (1..=24).contains(n))?;
        if f.len() == n.to_string().len() {
            return Some(0x70 + n - 1);
        }
    }
    None
}

/// Lo contrario: el nombre de una tecla (para el log). Las desconocidas salen como `VK 0x..`.
pub fn id_to_code(id: u32) -> String {
    if let Some(&(n, _)) = NAMED.iter().find(|(_, v)| *v == id) {
        return n.to_string();
    }
    match id {
        0x41..=0x5A => format!("Key{}", char::from_u32(id).unwrap_or('?')),
        0x30..=0x39 => format!("Digit{}", id - 0x30),
        0x60..=0x69 => format!("Numpad{}", id - 0x60),
        0x70..=0x87 => format!("F{}", id - 0x70 + 1),
        _ => format!("VK 0x{id:02X}"),
    }
}

fn modifier_bit(token: &str) -> Option<u8> {
    match token.to_ascii_lowercase().as_str() {
        "ctrl" | "control" | "cmdorctrl" | "commandorcontrol" => Some(CTRL),
        "alt" | "option" | "altgr" => Some(ALT),
        "shift" => Some(SHIFT),
        "meta" | "super" | "win" | "windows" | "cmd" | "command" => Some(META),
        _ => None,
    }
}

/// Entiende un atajo en texto. Error en castellano si no se puede (tecla desconocida, dos teclas principales, vacío).
pub fn parse_accel(accel: &str) -> Result<Chord, String> {
    let mut mods = 0u8;
    let mut main: Option<u32> = None;
    let mut any = false;
    for tok in accel.split('+') {
        let t = tok.trim();
        if t.is_empty() {
            continue;
        }
        any = true;
        if let Some(b) = modifier_bit(t) {
            mods |= b;
        } else if let Some(id) = code_to_id(t) {
            if main.is_some() {
                return Err(format!("«{accel}» tiene más de una tecla principal"));
            }
            main = Some(id);
        } else {
            return Err(format!("no conozco la tecla «{t}»"));
        }
    }
    if !any {
        return Err("el atajo está vacío".to_string());
    }
    Ok(Chord { mods, main })
}

/// El atajo en su forma única (`ctrl+space` → `Ctrl+Space`): para detectar dos funciones con la misma combinación.
pub fn normalize_accel(accel: &str) -> Result<String, String> {
    let c = parse_accel(accel)?;
    let mut parts: Vec<String> = Vec::new();
    for (bit, name) in [(CTRL, "Ctrl"), (ALT, "Alt"), (SHIFT, "Shift"), (META, "Meta")] {
        if c.mods & bit != 0 {
            parts.push(name.to_string());
        }
    }
    if let Some(m) = c.main {
        parts.push(id_to_code(m));
    }
    Ok(parts.join("+"))
}

/// Los pares (acción, atajo) cuyo atajo se repite en otra acción: `[(a, b)]` = «a y b usan la misma combinación».
pub fn duplicates(bindings: &[(String, String)]) -> Vec<(String, String)> {
    let mut out = Vec::new();
    for (i, (la, aa)) in bindings.iter().enumerate() {
        for (lb, ab) in bindings.iter().skip(i + 1) {
            if let (Ok(x), Ok(y)) = (normalize_accel(aa), normalize_accel(ab)) {
                if x == y {
                    out.push((la.clone(), lb.clone()));
                }
            }
        }
    }
    out
}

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

/// La lista sin vacíos ni repetidos (misma combinación aunque esté escrita distinto), en el mismo orden.
pub fn clean(accels: &[String]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for a in accels {
        let t = a.trim();
        if t.is_empty() {
            continue;
        }
        let key = normalize_accel(t).unwrap_or_else(|_| t.to_string());
        if !out.iter().any(|x| normalize_accel(x).unwrap_or_else(|_| x.clone()) == key) {
            out.push(t.to_string());
        }
    }
    out
}

/// Una línea del log de atajos: «registro F9: ok» / «registro F9: ERROR …».
pub fn log_line(unix_secs: u64, what: &str, accel: &str, result: Result<(), &str>) -> String {
    match result {
        Ok(()) => format!("[{unix_secs}] {what} {accel}: ok"),
        Err(e) => format!("[{unix_secs}] {what} {accel}: ERROR {e}"),
    }
}

/// Programas cuyo título de ventana sí se anota en el log (el juego y esta app); de los demás solo el nombre del programa, para no guardar títulos
/// de lo que el usuario tiene abierto (pestañas del navegador, documentos…).
pub fn title_is_loggable(exe: &str) -> bool {
    let e = exe.to_ascii_lowercase();
    e.starts_with("league of legends") || e.starts_with("leagueclient") || e.starts_with("nahizu")
}

/// La línea del log al detectar un atajo: qué tecla, qué acción disparó, si la app está elevada y qué ventana tiene el foco.
/// `fg_elevated`: `Some(true)` = la ventana en foco está elevada; `None` = no se pudo saber. `fg_exe` vacío = Windows no dejó leerlo.
pub fn press_line(accel: &str, action: &str, app_elevated: bool, fg_exe: &str, fg_title: &str, fg_elevated: Option<bool>) -> String {
    let yn = |b: bool| if b { "sí" } else { "no" };
    let focus = if fg_exe.is_empty() {
        "foco: (no se pudo leer: probablemente un programa elevado)".to_string()
    } else if title_is_loggable(fg_exe) && !fg_title.is_empty() {
        let t: String = fg_title.chars().take(50).collect();
        format!("foco: {fg_exe} «{t}»")
    } else {
        format!("foco: {fg_exe}")
    };
    let fge = match fg_elevated {
        Some(b) => format!(" (elevado: {})", yn(b)),
        None => String::new(),
    };
    format!("tecla ↓ {accel} → {action} · app elevada: {} · {focus}{fge}", yn(app_elevated))
}

/// La línea al soltar.
pub fn release_line(accel: &str, action: &str, held_ms: u128) -> String {
    format!("tecla ↑ {accel} → {action} ({held_ms} ms)")
}

/// EL conjunto de teclas de la app: una por función. Es lo único que se escucha (reemplazarlo cambia TODO de una vez; no hay «dueños» sueltos).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HotkeySet {
    pub ptt: String,
    pub confirm: String,
    pub discard: String,
}

impl Default for HotkeySet {
    fn default() -> Self {
        HotkeySet { ptt: "F9".into(), confirm: "F10".into(), discard: "F8".into() }
    }
}

impl HotkeySet {
    /// `(acción, atajo)` en orden fijo: hablar, confirmar, descartar.
    pub fn entries(&self) -> [(&'static str, &str); 3] {
        [("ptt", &self.ptt), ("confirm", &self.confirm), ("discard", &self.discard)]
    }

    /// Los atajos que realmente se escuchan: sin vacíos, sin los que no se entienden y sin repetir combinación (gana el primero en el orden de `entries`).
    pub fn bindings(&self) -> Vec<(String, String)> {
        let mut out: Vec<(String, String)> = Vec::new();
        for (action, accel) in self.entries() {
            let accel = accel.trim();
            let Ok(norm) = normalize_accel(accel) else { continue };
            if out.iter().any(|(_, a)| normalize_accel(a).ok().as_deref() == Some(norm.as_str())) {
                continue;
            }
            out.push((action.to_string(), accel.to_string()));
        }
        out
    }

    /// Por cada función: `None` si anda, o el motivo si no (no se entiende la tecla o la usa otra función).
    pub fn problems(&self) -> Vec<(&'static str, String, Option<String>)> {
        let mut seen: Vec<(String, &'static str)> = Vec::new();
        let mut out = Vec::new();
        for (action, accel) in self.entries() {
            let accel = accel.trim().to_string();
            let problem = if accel.is_empty() {
                Some("No hay tecla asignada.".to_string())
            } else {
                match normalize_accel(&accel) {
                    Err(e) => Some(e),
                    Ok(n) => {
                        if let Some((_, other)) = seen.iter().find(|(x, _)| *x == n) {
                            Some(format!("La misma tecla ya está en «{other}»."))
                        } else {
                            seen.push((n, action));
                            None
                        }
                    }
                }
            };
            out.push((action, accel, problem));
        }
        out
    }
}

/// Lo que cambió: un atajo se apretó o se soltó.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Ev {
    pub accel: String,
    pub action: String,
    pub pressed: bool,
    /// Lo detectó el sondeo del estado real del teclado (no el gancho): el gancho no avisó de esa tecla.
    pub poll: bool,
}

#[derive(Debug, Clone)]
struct Binding {
    accel: String,
    action: String,
    chord: Chord,
    active: bool,
}

/// El motor: recibe cada tecla/botón que ve el sistema (apretado o soltado) y devuelve los atajos que se completaron o se rompieron.
#[derive(Debug, Default)]
pub struct Matcher {
    bindings: Vec<Binding>,
    /// Modificadores físicos apretados (8 bits: Shift/Ctrl/Alt/Win izquierdos y derechos).
    phys: u8,
    /// Teclas y botones apretados que no son modificadores (para ignorar las repeticiones y saber si hay otra tecla en juego).
    down: Vec<u32>,
}

fn phys_bit(id: u32) -> Option<u8> {
    match id {
        0xA0 | 0x10 => Some(0),
        0xA1 => Some(1),
        0xA2 | 0x11 => Some(2),
        0xA3 => Some(3),
        0xA4 | 0x12 => Some(4),
        0xA5 => Some(5),
        0x5B => Some(6),
        0x5C => Some(7),
        _ => None,
    }
}

fn mods_of(phys: u8) -> u8 {
    let mut m = 0;
    if phys & 0b0000_0011 != 0 {
        m |= SHIFT;
    }
    if phys & 0b0000_1100 != 0 {
        m |= CTRL;
    }
    if phys & 0b0011_0000 != 0 {
        m |= ALT;
    }
    if phys & 0b1100_0000 != 0 {
        m |= META;
    }
    m
}

impl Matcher {
    /// Cambia los atajos escuchados (`(acción, atajo)`). Los que siguen igual conservan si estaban apretados. Devuelve el «soltado» de los que
    /// estaban apretados y ya no están (así la voz nunca queda grabando). Los atajos que no se entienden o repiten otro se ignoran.
    pub fn set_bindings(&mut self, list: &[(String, String)]) -> Vec<Ev> {
        let mut next: Vec<Binding> = Vec::new();
        for (action, accel) in list {
            let Ok(chord) = parse_accel(accel) else { continue };
            if next.iter().any(|b| b.chord == chord) {
                continue;
            }
            let active = self.bindings.iter().any(|b| b.active && b.chord == chord && b.accel == *accel);
            next.push(Binding { accel: accel.clone(), action: action.clone(), chord, active });
        }
        let released: Vec<Ev> = self
            .bindings
            .iter()
            .filter(|old| old.active && !next.iter().any(|n| n.active && n.chord == old.chord && n.accel == old.accel))
            .map(|old| Ev { accel: old.accel.clone(), action: old.action.clone(), pressed: false, poll: false })
            .collect();
        self.bindings = next;
        released
    }

    /// Los atajos que se escuchan ahora, `(acción, atajo)`: lo único que hay registrado.
    pub fn bindings(&self) -> Vec<(String, String)> {
        self.bindings.iter().map(|b| (b.action.clone(), b.accel.clone())).collect()
    }

    pub fn any_active(&self) -> bool {
        self.bindings.iter().any(|b| b.active)
    }

    pub fn is_empty(&self) -> bool {
        self.bindings.is_empty()
    }

    fn release_where(&mut self, f: impl Fn(&Binding) -> bool, out: &mut Vec<Ev>) {
        for b in self.bindings.iter_mut().filter(|b| b.active && f(b)) {
            b.active = false;
            out.push(Ev { accel: b.accel.clone(), action: b.action.clone(), pressed: false, poll: false });
        }
    }

    /// Una tecla o botón (`id`: código de tecla virtual; 4–6 = botones del mouse) se apretó (`down`) o se soltó.
    pub fn feed(&mut self, id: u32, down: bool) -> Vec<Ev> {
        let mut out = Vec::new();
        if let Some(bit) = phys_bit(id) {
            if down {
                self.phys |= 1 << bit;
            } else {
                self.phys &= !(1 << bit);
            }
            let mods = mods_of(self.phys);
            if down {
                if self.down.is_empty() {
                    for b in self.bindings.iter_mut().filter(|b| !b.active && b.chord.main.is_none() && b.chord.mods == mods) {
                        b.active = true;
                        out.push(Ev { accel: b.accel.clone(), action: b.action.clone(), pressed: true, poll: false });
                    }
                }
            } else {
                // Se soltó un modificador que la combinación necesitaba: se rompe.
                self.release_where(|b| b.chord.mods & !mods != 0, &mut out);
            }
            return out;
        }
        if down {
            if self.down.contains(&id) {
                return out; // repetición de la tecla mantenida
            }
            self.down.push(id);
            let mods = mods_of(self.phys);
            for b in self.bindings.iter_mut().filter(|b| !b.active && b.chord.main == Some(id) && b.chord.mods == mods) {
                b.active = true;
                out.push(Ev { accel: b.accel.clone(), action: b.action.clone(), pressed: true, poll: false });
            }
        } else {
            self.down.retain(|k| *k != id);
            self.release_where(|b| b.chord.main == Some(id), &mut out);
        }
        out
    }

    /// Una vuelta del vigilante (cada ~40 ms): 1) corrige modificadores o teclas que el gancho dejó «apretados» por haberse perdido el aviso de soltar
    /// (si no, un Alt/Win trabado haría que ningún atajo coincidiera nunca), 2) suelta los atajos cuyas teclas ya no están apretadas y 3) SONDEA:
    /// si las teclas de un atajo están apretadas de verdad y el gancho no avisó, lo da por apretado (así la voz anda aunque el gancho no reciba nada).
    /// `is_down(id)` = estado real de la tecla (`GetAsyncKeyState`).
    pub fn tick(&mut self, is_down: &dyn Fn(u32) -> bool) -> Vec<Ev> {
        const MODS: [(u8, u32); 8] = [(0, 0xA0), (1, 0xA1), (2, 0xA2), (3, 0xA3), (4, 0xA4), (5, 0xA5), (6, 0x5B), (7, 0x5C)];
        // 1) lo trabado
        for (bit, vk) in MODS {
            if self.phys & (1 << bit) != 0 && !is_down(vk) {
                self.phys &= !(1 << bit);
            }
        }
        self.down.retain(|k| is_down(if *k == NUMPAD_ENTER { 0x0D } else { *k }));
        // 2) lo soltado
        let mut out = self.release_stale(is_down);
        // 3) el sondeo
        if self.bindings.is_empty() {
            return out;
        }
        let mut real = 0u8;
        for (bit, vk) in MODS {
            if is_down(vk) {
                real |= 1 << bit;
            }
        }
        let mods = mods_of(real);
        for b in self.bindings.iter_mut() {
            let Some(main) = b.chord.main else { continue };
            if b.active || b.chord.mods != mods || self.down.contains(&main) {
                continue;
            }
            if is_down(if main == NUMPAD_ENTER { 0x0D } else { main }) {
                self.phys = real;
                self.down.push(main);
                b.active = true;
                out.push(Ev { accel: b.accel.clone(), action: b.action.clone(), pressed: true, poll: true });
            }
        }
        out
    }

    /// Red de seguridad: si el sistema dice que una tecla de un atajo apretado ya no está apretada (se perdió el aviso de soltar, por ejemplo al
    /// cambiar el foco), se da por soltada. `is_down(id)` = estado real de esa tecla (`GetAsyncKeyState`).
    pub fn release_stale(&mut self, is_down: &dyn Fn(u32) -> bool) -> Vec<Ev> {
        let mut out = Vec::new();
        if !self.any_active() {
            return out;
        }
        let stale = |b: &Binding| -> bool {
            let main_up = b.chord.main.map(|m| !is_down(if m == NUMPAD_ENTER { 0x0D } else { m })).unwrap_or(false);
            let mod_up = [(CTRL, 0x11u32), (ALT, 0x12), (SHIFT, 0x10)].iter().any(|(bit, vk)| b.chord.mods & bit != 0 && !is_down(*vk))
                || (b.chord.mods & META != 0 && !is_down(0x5B) && !is_down(0x5C));
            main_up || mod_up
        };
        let gone: Vec<(Option<u32>, u8)> = self.bindings.iter().filter(|b| b.active && stale(b)).map(|b| (b.chord.main, b.chord.mods)).collect();
        self.release_where(|b| stale(b), &mut out);
        for (main, mods) in gone {
            if let Some(m) = main {
                self.down.retain(|k| *k != m);
            }
            for (bit, vk, group) in [(CTRL, 0x11u32, 0b0000_1100u8), (ALT, 0x12, 0b0011_0000), (SHIFT, 0x10, 0b0000_0011)] {
                if mods & bit != 0 && !is_down(vk) {
                    self.phys &= !group;
                }
            }
            if mods & META != 0 && !is_down(0x5B) && !is_down(0x5C) {
                self.phys &= !0b1100_0000;
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LCTRL: u32 = 0xA2;
    const RCTRL: u32 = 0xA3;
    const LALT: u32 = 0xA4;
    const LSHIFT: u32 = 0xA0;
    const F9: u32 = 0x78;
    const SPACE: u32 = 0x20;

    fn one(accel: &str) -> Matcher {
        let mut m = Matcher::default();
        m.set_bindings(&[("ptt".to_string(), accel.to_string())]);
        m
    }
    fn names(v: &[Ev]) -> Vec<String> {
        v.iter().map(|e| format!("{}{}", if e.pressed { "↓" } else { "↑" }, e.accel)).collect()
    }

    // ---- teclas libres: cualquier tecla o combinación se entiende ----
    #[test]
    fn cualquier_tecla_o_combinacion_se_entiende() {
        assert_eq!(parse_accel("F9"), Ok(Chord { mods: 0, main: Some(F9) }));
        assert_eq!(parse_accel("Ctrl+Space"), Ok(Chord { mods: CTRL, main: Some(SPACE) }));
        // Ctrl+< del teclado español = IntlBackslash = VK_OEM_102
        assert_eq!(parse_accel("Ctrl+IntlBackslash"), Ok(Chord { mods: CTRL, main: Some(0xE2) }));
        assert_eq!(parse_accel("Alt+KeyX"), Ok(Chord { mods: ALT, main: Some(0x58) }));
        assert_eq!(parse_accel("Mouse4"), Ok(Chord { mods: 0, main: Some(5) }));
        assert_eq!(parse_accel("Mouse5"), Ok(Chord { mods: 0, main: Some(6) }));
        assert_eq!(parse_accel("KeyV"), Ok(Chord { mods: 0, main: Some(0x56) })); // una letra suelta también vale
        assert_eq!(parse_accel("Digit1"), Ok(Chord { mods: 0, main: Some(0x31) }));
        assert_eq!(parse_accel("Ctrl+Shift+Numpad7"), Ok(Chord { mods: CTRL | SHIFT, main: Some(0x67) }));
        assert_eq!(parse_accel("Ctrl+Alt"), Ok(Chord { mods: CTRL | ALT, main: None })); // solo modificadores
        assert_eq!(parse_accel("Shift+Meta+F24"), Ok(Chord { mods: SHIFT | META, main: Some(0x87) }));
        for k in ["Enter", "NumpadEnter", "Backquote", "ArrowUp", "PageDown", "Pause", "Mouse3", "Slash", "Quote"] {
            assert!(parse_accel(k).is_ok(), "{}", k);
        }
        // cada letra, número y tecla F tiene su código
        for c in 'A'..='Z' {
            assert_eq!(code_to_id(&format!("Key{c}")), Some(c as u32));
        }
        for n in 1..=24u32 {
            assert_eq!(code_to_id(&format!("F{n}")), Some(0x70 + n - 1));
        }
    }

    #[test]
    fn lo_que_no_existe_da_error_claro() {
        assert!(parse_accel("").unwrap_err().contains("vacío"));
        assert!(parse_accel("Ctrl+Nada").unwrap_err().contains("Nada"));
        assert!(parse_accel("F9+F10").unwrap_err().contains("más de una"));
        assert!(parse_accel("F25").is_err());
        assert!(parse_accel("F09").is_err());
    }

    #[test]
    fn los_nombres_van_y_vuelven() {
        for c in ["F9", "KeyV", "Digit7", "Numpad3", "Space", "IntlBackslash", "Mouse4", "NumpadEnter", "Backquote"] {
            assert_eq!(id_to_code(code_to_id(c).unwrap()), c);
        }
        assert_eq!(id_to_code(0xFE), "VK 0xFE");
    }

    #[test]
    fn la_misma_combinacion_escrita_distinto_es_la_misma() {
        assert_eq!(normalize_accel("shift+ctrl+KeyV").unwrap(), "Ctrl+Shift+KeyV");
        assert_eq!(normalize_accel("Control+space").unwrap_err(), "no conozco la tecla «space»");
        assert_eq!(normalize_accel("Control+Space").unwrap(), "Ctrl+Space");
        assert_eq!(normalize_accel("Ctrl+IntlBackslash").unwrap(), "Ctrl+IntlBackslash");
    }

    // ---- conflictos: no dos funciones con la misma combinación ----
    #[test]
    fn dos_funciones_con_la_misma_combinacion_se_detectan() {
        let b = |a: &str, k: &str| (a.to_string(), k.to_string());
        assert_eq!(duplicates(&[b("ptt", "Ctrl+Space"), b("confirm", "F10"), b("discard", "ctrl+Space")]), vec![("ptt".to_string(), "discard".to_string())]);
        assert!(duplicates(&[b("ptt", "F9"), b("confirm", "F10"), b("discard", "Ctrl+F9")]).is_empty());
        assert_eq!(duplicates(&[b("ptt", "shift+ctrl+KeyV"), b("confirm", "Ctrl+Shift+KeyV")]).len(), 1);
    }

    #[test]
    fn la_lista_sale_sin_repetidos_ni_vacios() {
        let v = vec!["F9".to_string(), " ".into(), "F9".into(), "F8".into(), "ctrl+KeyV".into(), "Ctrl+KeyV".into()];
        assert_eq!(clean(&v), vec!["F9".to_string(), "F8".to_string(), "ctrl+KeyV".to_string()]);
    }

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
    fn la_linea_del_log_dice_tecla_accion_elevacion_y_foco() {
        let l = press_line("F9", "ptt", false, "League of Legends.exe", "League of Legends (TM) Client", Some(true));
        assert_eq!(l, "tecla ↓ F9 → ptt · app elevada: no · foco: League of Legends.exe «League of Legends (TM) Client» (elevado: sí)");
        let l = press_line("Ctrl+Space", "ptt", true, "chrome.exe", "Mi banco - Chrome", None);
        assert_eq!(l, "tecla ↓ Ctrl+Space → ptt · app elevada: sí · foco: chrome.exe", "el título de otros programas no se guarda");
        assert!(press_line("F10", "confirm", false, "", "", None).contains("no se pudo leer"));
        assert_eq!(release_line("F9", "ptt", 840), "tecla ↑ F9 → ptt (840 ms)");
        assert!(title_is_loggable("Nahizu Sensei.exe") && title_is_loggable("LeagueClientUx.exe") && !title_is_loggable("discord.exe"));
    }

    #[test]
    fn el_log_dice_el_motivo() {
        assert_eq!(log_line(5, "registro", "F9", Ok(())), "[5] registro F9: ok");
        assert!(log_line(5, "registro", "F9", Err("ya en uso")).ends_with("ERROR ya en uso"));
    }

    // ---- detección: apretar y soltar ----
    #[test]
    fn una_tecla_f_avisa_al_apretar_y_al_soltar_y_ignora_la_repeticion() {
        let mut m = one("F9");
        assert_eq!(names(&m.feed(F9, true)), ["↓F9"]);
        assert!(m.feed(F9, true).is_empty(), "la repetición no cuenta");
        assert!(m.feed(F9, true).is_empty());
        assert_eq!(names(&m.feed(F9, false)), ["↑F9"]);
        assert_eq!(names(&m.feed(F9, true)), ["↓F9"], "se puede volver a apretar");
    }

    #[test]
    fn ctrl_espacio_se_suelta_cuando_se_suelta_cualquiera_de_las_dos() {
        // soltando primero la tecla principal
        let mut m = one("Ctrl+Space");
        assert!(m.feed(LCTRL, true).is_empty());
        assert_eq!(names(&m.feed(SPACE, true)), ["↓Ctrl+Space"]);
        assert_eq!(names(&m.feed(SPACE, false)), ["↑Ctrl+Space"]);
        m.feed(LCTRL, false);
        // soltando primero el modificador
        let mut m = one("Ctrl+Space");
        m.feed(RCTRL, true); // la Ctrl derecha también vale
        assert_eq!(names(&m.feed(SPACE, true)), ["↓Ctrl+Space"]);
        assert_eq!(names(&m.feed(RCTRL, false)), ["↑Ctrl+Space"], "soltar Ctrl termina la grabación");
        assert!(m.feed(SPACE, false).is_empty(), "no avisa dos veces");
    }

    #[test]
    fn la_combinacion_de_tres_teclas_se_rompe_con_cualquiera() {
        for release_first in [LCTRL, LALT, 0x58u32] {
            let mut m = one("Ctrl+Alt+KeyX");
            m.feed(LCTRL, true);
            m.feed(LALT, true);
            assert_eq!(names(&m.feed(0x58, true)), ["↓Ctrl+Alt+KeyX"]);
            assert_eq!(names(&m.feed(release_first, false)), ["↑Ctrl+Alt+KeyX"], "soltó {release_first:#x}");
        }
    }

    #[test]
    fn los_modificadores_tienen_que_ser_exactos() {
        let mut m = Matcher::default();
        m.set_bindings(&[("ptt".into(), "F9".into()), ("confirm".into(), "Ctrl+F9".into())]);
        m.feed(LCTRL, true);
        let ev = m.feed(F9, true);
        assert_eq!(names(&ev), ["↓Ctrl+F9"], "con Ctrl apretada es Ctrl+F9, no F9");
        assert_eq!(ev[0].action, "confirm");
        m.feed(F9, false);
        m.feed(LCTRL, false);
        let ev = m.feed(F9, true);
        assert_eq!(names(&ev), ["↓F9"]);
        assert_eq!(ev[0].action, "ptt");
    }

    #[test]
    fn la_tecla_apretada_antes_que_el_modificador_no_dispara() {
        let mut m = one("Ctrl+Space");
        assert!(m.feed(SPACE, true).is_empty());
        assert!(m.feed(LCTRL, true).is_empty());
    }

    #[test]
    fn los_botones_laterales_del_mouse_son_atajos() {
        let mut m = Matcher::default();
        m.set_bindings(&[("ptt".into(), "Mouse4".into()), ("confirm".into(), "Shift+Mouse5".into())]);
        assert_eq!(names(&m.feed(5, true)), ["↓Mouse4"]);
        assert_eq!(names(&m.feed(5, false)), ["↑Mouse4"]);
        m.feed(LSHIFT, true);
        assert_eq!(names(&m.feed(6, true)), ["↓Shift+Mouse5"]);
        assert_eq!(names(&m.feed(LSHIFT, false)), ["↑Shift+Mouse5"]);
    }

    #[test]
    fn la_tecla_ctrl_menor_que_del_teclado_espanol() {
        let mut m = one("Ctrl+IntlBackslash");
        m.feed(LCTRL, true);
        assert_eq!(names(&m.feed(0xE2, true)), ["↓Ctrl+IntlBackslash"]);
        assert_eq!(names(&m.feed(0xE2, false)), ["↑Ctrl+IntlBackslash"]);
    }

    #[test]
    fn solo_modificadores_tambien_vale() {
        let mut m = one("Ctrl+Alt");
        m.feed(LCTRL, true);
        assert_eq!(names(&m.feed(LALT, true)), ["↓Ctrl+Alt"]);
        assert_eq!(names(&m.feed(LALT, false)), ["↑Ctrl+Alt"]);
        // con otra tecla de por medio no cuenta
        m.feed(LCTRL, false);
        m.feed(0x41, true);
        m.feed(LCTRL, true);
        assert!(m.feed(LALT, true).is_empty());
    }

    #[test]
    fn el_enter_del_teclado_numerico_es_otra_tecla() {
        let mut m = Matcher::default();
        m.set_bindings(&[("ptt".into(), "NumpadEnter".into()), ("confirm".into(), "Enter".into())]);
        assert_eq!(names(&m.feed(NUMPAD_ENTER, true)), ["↓NumpadEnter"]);
        m.feed(NUMPAD_ENTER, false);
        assert_eq!(names(&m.feed(0x0D, true)), ["↓Enter"]);
    }

    #[test]
    fn no_avisa_de_teclas_que_no_son_atajos() {
        let mut m = one("F9");
        for id in [0x41, 0x42, 0x20, 0x70, LCTRL] {
            assert!(m.feed(id, true).is_empty());
            assert!(m.feed(id, false).is_empty());
        }
    }

    #[test]
    fn al_cambiar_los_atajos_lo_que_estaba_apretado_se_suelta() {
        let mut m = one("F9");
        m.feed(F9, true);
        // mismo atajo: sigue apretado, sin soltar
        assert!(m.set_bindings(&[("ptt".into(), "F9".into()), ("confirm".into(), "F10".into())]).is_empty());
        assert!(m.any_active());
        // se cambia por otro: se da por soltado (la voz no queda grabando)
        assert_eq!(names(&m.set_bindings(&[("ptt".into(), "F8".into())])), ["↑F9"]);
        assert!(!m.any_active());
    }

    #[test]
    fn dos_dueños_con_la_misma_tecla_avisan_una_sola_vez() {
        let mut m = Matcher::default();
        m.set_bindings(&[("ptt".into(), "F10".into()), ("diag".into(), "F10".into())]);
        assert_eq!(m.feed(0x79, true).len(), 1);
    }

    #[test]
    fn si_se_pierde_el_aviso_de_soltar_la_red_de_seguridad_lo_suelta() {
        let mut m = one("Ctrl+Space");
        m.feed(LCTRL, true);
        m.feed(SPACE, true);
        // el sistema dice que sigue apretada: no se suelta
        assert!(m.release_stale(&|_| true).is_empty());
        // la tecla principal ya no está apretada
        assert_eq!(names(&m.release_stale(&|vk| vk != SPACE)), ["↑Ctrl+Space"]);
        assert!(!m.any_active());
        // y se puede volver a empezar sin que quede estado viejo
        m.feed(LCTRL, true);
        assert_eq!(names(&m.feed(SPACE, true)), ["↓Ctrl+Space"]);
        // un modificador soltado también
        assert_eq!(names(&m.release_stale(&|vk| vk != 0x11)), ["↑Ctrl+Space"]);
    }

    #[test]
    fn cambiar_la_tecla_cinco_veces_deja_un_solo_registro() {
        // Lo que pasaba: F9 era hablar en un registro viejo y confirmar en otro, y F11 quedaba en tres. Ahora hay UN conjunto y cada cambio lo reemplaza.
        let sets = [
            HotkeySet { ptt: "F9".into(), confirm: "F10".into(), discard: "F8".into() },
            HotkeySet { ptt: "F11".into(), confirm: "F9".into(), discard: "F10".into() },
            HotkeySet { ptt: "Ctrl+Backquote".into(), confirm: "F9".into(), discard: "F10".into() },
            HotkeySet { ptt: "F11".into(), confirm: "F10".into(), discard: "F9".into() },
            HotkeySet { ptt: "Mouse4".into(), confirm: "F10".into(), discard: "F8".into() },
        ];
        let mut m = Matcher::default();
        for set in &sets {
            m.set_bindings(&set.bindings());
            assert_eq!(m.bindings(), set.bindings(), "quedó algo del conjunto anterior");
            let accels: Vec<String> = m.bindings().into_iter().map(|(_, a)| a).collect();
            let mut uniq = accels.clone();
            uniq.sort();
            uniq.dedup();
            assert_eq!(uniq.len(), accels.len(), "una tecla repetida: {accels:?}");
            assert!(accels.len() <= 3);
        }
        // Y solo la última sigue viva: F11 (de un conjunto viejo) ya no hace nada.
        assert!(m.feed(0x7A, true).is_empty());
        let ev = m.feed(5, true);
        assert_eq!(ev.len(), 1);
        assert_eq!(ev[0].action, "ptt");
    }

    #[test]
    fn el_conjunto_avisa_de_repetidas_y_de_teclas_que_no_existen() {
        let set = HotkeySet { ptt: "F9".into(), confirm: "F9".into(), discard: "Banana".into() };
        let p = set.problems();
        assert!(p[0].2.is_none());
        assert!(p[1].2.as_deref().unwrap().contains("ptt"));
        assert!(p[2].2.is_some());
        assert_eq!(set.bindings(), vec![("ptt".to_string(), "F9".to_string())]);
    }

    #[test]
    fn un_modificador_trabado_no_deja_los_atajos_muertos() {
        // Se perdió el «soltar Alt»: sin la corrección, F9 pediría «sin modificadores» y no dispararía nunca.
        let mut m = one("F9");
        m.feed(LALT, true);
        assert!(m.feed(F9, true).is_empty(), "con Alt apretado F9 no es F9");
        m.feed(F9, false);
        let nada = |_: u32| false; // el sistema dice que no hay nada apretado
        assert!(m.tick(&nada).is_empty());
        let ev = m.feed(F9, true);
        assert_eq!(names(&ev), vec!["↓F9"], "el Alt fantasma se limpió");
    }

    #[test]
    fn el_sondeo_activa_la_tecla_aunque_el_gancho_no_avise() {
        let mut m = one("F9");
        let f9 = |id: u32| id == F9;
        let ev = m.tick(&f9);
        assert_eq!(ev.len(), 1);
        assert!(ev[0].pressed && ev[0].poll);
        assert!(m.tick(&f9).is_empty(), "no repite mientras sigue apretada");
        assert!(m.feed(F9, true).is_empty(), "si el gancho avisa tarde, no duplica");
        let ev = m.tick(&|_| false);
        assert_eq!(ev.len(), 1);
        assert!(!ev[0].pressed);
    }

    #[test]
    fn el_sondeo_respeta_modificadores_exactos() {
        let mut m = one("Ctrl+Space");
        assert!(m.tick(&|id| id == SPACE).is_empty(), "solo Espacio no es Ctrl+Espacio");
        assert_eq!(m.tick(&|id| id == SPACE || id == LCTRL).len(), 1);
        let mut m2 = one("F9");
        assert!(m2.tick(&|id| id == F9 || id == LSHIFT).is_empty(), "Shift+F9 no es F9");
    }
}
