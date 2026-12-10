//! Sonda de diagnóstico para CI (no forma parte de la app): instala el gancho de teclado y mouse, cuenta lo que llega durante N segundos y lo imprime.
//! `rustc --edition 2021 src/hookprobe.rs -o hookprobe.exe && hookprobe.exe 12`. Sirve para separar «el gancho no ve teclas de otro proceso» de
//! «el gancho falla dentro de la app empaquetada».
#![allow(dead_code)]
#[path = "kbhook.rs"]
mod kbhook;

fn main() {
    let secs: u64 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(10);
    let rx = match kbhook::start() {
        Ok(rx) => rx,
        Err(e) => {
            println!("hookprobe: ERROR {e}");
            return;
        }
    };
    println!("hookprobe: listo");
    let t0 = std::time::Instant::now();
    let (mut kb, mut ms) = (0u32, 0u32);
    while t0.elapsed() < std::time::Duration::from_secs(secs) {
        if let Ok(e) = rx.recv_timeout(std::time::Duration::from_millis(100)) {
            if (1..=6).contains(&e.id) {
                ms += 1;
            } else {
                kb += 1;
            }
        }
    }
    let (ckb, cms) = kbhook::calls();
    println!("hookprobe: teclado={kb} mouse={ms} llamadas(teclado={ckb}, mouse={cms})");
}
