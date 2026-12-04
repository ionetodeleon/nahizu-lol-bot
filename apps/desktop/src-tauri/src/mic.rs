//! Micrófono desde Rust (cpal, WASAPI en Windows): graba SOLO mientras se mantiene/alterna la tecla para hablar. Así no depende de que la ventana
//! tenga el foco (el webview pausa el audio y los temporizadores cuando la ventana está en segundo plano con el juego al frente).
//! Nada del sistema ni de Discord: solo el micrófono predeterminado del usuario.

pub struct Captured {
    /// WAV 16 kHz mono listo para mandar al server.
    pub wav: Vec<u8>,
    pub ms: u64,
    pub volume: f32,
    pub device: String,
}

#[cfg(windows)]
mod imp {
    use super::Captured;
    use crate::recorder;
    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    use cpal::SampleFormat;
    use std::sync::mpsc::{channel, Sender};
    use std::sync::{Arc, Mutex};
    use std::time::{Duration, Instant};

    /// Tope de una grabación: si la tecla queda trabada, no se graba para siempre.
    const MAX_SECS: u64 = 60;

    type Done = std::sync::mpsc::Receiver<Result<Captured, String>>;
    #[derive(Default)]
    pub struct Mic {
        active: Mutex<Option<(Sender<()>, Done)>>,
    }

    impl Mic {
        pub fn start(&self) -> Result<String, String> {
            let mut slot = self.active.lock().map_err(|e| e.to_string())?;
            if slot.is_some() {
                return Err("ya se está grabando".into());
            }
            let (stop_tx, stop_rx) = channel::<()>();
            let (ready_tx, ready_rx) = channel::<Result<String, String>>();
            let (done_tx, done_rx) = channel::<Result<Captured, String>>();
            std::thread::spawn(move || {
                let host = cpal::default_host();
                let Some(device) = host.default_input_device() else {
                    let _ = ready_tx.send(Err("No hay micrófono predeterminado en Windows.".into()));
                    return;
                };
                let name = device.name().unwrap_or_else(|_| "micrófono".into());
                let cfg = match device.default_input_config() {
                    Ok(c) => c,
                    Err(e) => {
                        let _ = ready_tx.send(Err(format!("No pude abrir «{name}»: {e}")));
                        return;
                    }
                };
                let channels = cfg.channels() as usize;
                let rate = cfg.sample_rate().0;
                let buf: Arc<Mutex<Vec<f32>>> = Arc::new(Mutex::new(Vec::new()));
                let sink = buf.clone();
                let err_fn = |e| eprintln!("error del micrófono: {e}");
                let stream_cfg: cpal::StreamConfig = cfg.clone().into();
                let stream = match cfg.sample_format() {
                    SampleFormat::F32 => device.build_input_stream(
                        &stream_cfg,
                        move |d: &[f32], _| sink.lock().unwrap().extend_from_slice(d),
                        err_fn,
                        None,
                    ),
                    SampleFormat::I16 => device.build_input_stream(
                        &stream_cfg,
                        move |d: &[i16], _| {
                            sink.lock().unwrap().extend(d.iter().map(|s| *s as f32 / 32768.0))
                        },
                        err_fn,
                        None,
                    ),
                    SampleFormat::U16 => device.build_input_stream(
                        &stream_cfg,
                        move |d: &[u16], _| {
                            sink.lock().unwrap().extend(d.iter().map(|s| (*s as f32 - 32768.0) / 32768.0))
                        },
                        err_fn,
                        None,
                    ),
                    other => {
                        let _ = ready_tx.send(Err(format!("Formato de audio no soportado: {other:?}")));
                        return;
                    }
                };
                let stream = match stream {
                    Ok(s) => s,
                    Err(e) => {
                        let _ = ready_tx.send(Err(format!("No pude abrir «{name}»: {e}")));
                        return;
                    }
                };
                if let Err(e) = stream.play() {
                    let _ = ready_tx.send(Err(format!("No pude empezar a grabar con «{name}»: {e}")));
                    return;
                }
                let started = Instant::now();
                let _ = ready_tx.send(Ok(name.clone()));
                // Espera la orden de parar (o el tope).
                let _ = stop_rx.recv_timeout(Duration::from_secs(MAX_SECS));
                drop(stream);
                let samples = buf.lock().unwrap().clone();
                let mono = recorder::to_mono(&samples, channels);
                let volume = recorder::rms(&mono);
                let wav = recorder::encode_capture(&samples, channels, rate);
                let _ = done_tx.send(Ok(Captured { wav, ms: started.elapsed().as_millis() as u64, volume, device: name }));
            });
            match ready_rx.recv_timeout(Duration::from_secs(5)) {
                Ok(Ok(name)) => {
                    *slot = Some((stop_tx, done_rx));
                    Ok(name)
                }
                Ok(Err(e)) => Err(e),
                Err(_) => Err("El micrófono no respondió.".into()),
            }
        }

        pub fn stop(&self) -> Result<Captured, String> {
            let (tx, rx) = self.active.lock().map_err(|e| e.to_string())?.take().ok_or("no se estaba grabando")?;
            let _ = tx.send(());
            rx.recv_timeout(Duration::from_secs(5)).map_err(|_| "No pude cerrar la grabación.".to_string())?
        }
    }
}

#[cfg(not(windows))]
mod imp {
    use super::Captured;
    #[derive(Default)]
    pub struct Mic;
    impl Mic {
        pub fn start(&self) -> Result<String, String> {
            Err("La grabación nativa del micrófono es solo de Windows.".into())
        }
        pub fn stop(&self) -> Result<Captured, String> {
            Err("La grabación nativa del micrófono es solo de Windows.".into())
        }
    }
}

pub use imp::Mic;
