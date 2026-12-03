//! Puerto del server local y cierre limpio. Solo `std` (se prueba sola: `rustc --test src/ports.rs -o /tmp/ports-tests && /tmp/ports-tests`).

use std::io::{Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::time::Duration;

/// Puerto propio de la app instalada (distinto del 4000 de desarrollo, que suele estar ocupado por `pnpm dev`).
pub const OWN_PORT: u16 = 4417;

/// ¿Se puede abrir el puerto en 127.0.0.1?
pub fn is_free(port: u16) -> bool {
    TcpListener::bind((Ipv4Addr::LOCALHOST, port)).is_ok()
}

/// El puerto propio si está libre; si no, uno libre que elige el sistema.
pub fn pick_port(preferred: u16) -> u16 {
    if is_free(preferred) {
        return preferred;
    }
    TcpListener::bind((Ipv4Addr::LOCALHOST, 0))
        .and_then(|l| l.local_addr())
        .map(|a| a.port())
        .unwrap_or(preferred)
}

/// Le pide al server un cierre limpio (`POST /api/shutdown` con el secreto de este arranque). `true` si contestó 200.
pub fn request_shutdown(port: u16, token: &str) -> bool {
    let addr = SocketAddr::from((Ipv4Addr::LOCALHOST, port));
    let Ok(mut s) = TcpStream::connect_timeout(&addr, Duration::from_millis(800)) else {
        return false;
    };
    let _ = s.set_read_timeout(Some(Duration::from_secs(2)));
    let _ = s.set_write_timeout(Some(Duration::from_secs(2)));
    let req = format!(
        "POST /api/shutdown HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nx-nahizu-shutdown: {token}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
    );
    if s.write_all(req.as_bytes()).is_err() {
        return false;
    }
    let mut buf = String::new();
    let _ = s.read_to_string(&mut buf);
    buf.starts_with("HTTP/1.1 200")
}

/// Cómo terminó el server, para el log: distingue un cierre normal de una caída.
pub fn describe_exit(code: Option<i32>, quitting: bool) -> &'static str {
    match (code, quitting) {
        (Some(0), true) => "cierre normal",
        (_, true) => "cerrado por la app",
        (Some(0), false) => "terminó solo (se reinicia)",
        (Some(3), false) => "caída: el puerto estaba ocupado",
        (_, false) => "caída inesperada",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn elige_otro_puerto_si_el_preferido_esta_ocupado() {
        let l = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let busy = l.local_addr().unwrap().port();
        assert!(!is_free(busy));
        let p = pick_port(busy);
        assert_ne!(p, busy);
        assert!(is_free(p));
        drop(l);
        assert_eq!(pick_port(busy), busy); // libre otra vez: usa el preferido
    }

    #[test]
    fn distingue_cierre_normal_de_caida() {
        assert_eq!(describe_exit(Some(0), true), "cierre normal");
        assert_eq!(describe_exit(Some(1), true), "cerrado por la app");
        assert_eq!(describe_exit(Some(1), false), "caída inesperada");
        assert_eq!(describe_exit(Some(3), false), "caída: el puerto estaba ocupado");
        assert_eq!(describe_exit(None, false), "caída inesperada");
    }

    #[test]
    fn sin_server_el_pedido_de_cierre_devuelve_false() {
        let l = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = l.local_addr().unwrap().port();
        drop(l);
        assert!(!request_shutdown(port, "x"));
    }
}
