//! Audio de la tecla para hablar: parte pura (sin Tauri ni micrófono) para probarla sola: `rustc --test src/recorder.rs -o /tmp/rec && /tmp/rec`.
//! La captura real (cpal, solo Windows) vive en `mic.rs`; acá están la mezcla a mono, el remuestreo a 16 kHz y el WAV que se manda al server.

/// Frecuencia a la que se manda la voz (suficiente para Whisper y liviana).
pub const TARGET_RATE: u32 = 16_000;

/// Promedia los canales de a grupos de `channels` muestras.
pub fn to_mono(samples: &[f32], channels: usize) -> Vec<f32> {
    if channels <= 1 {
        return samples.to_vec();
    }
    samples.chunks(channels).map(|c| c.iter().sum::<f32>() / c.len() as f32).collect()
}

/// Remuestreo lineal simple (voz: alcanza).
pub fn resample(samples: &[f32], from: u32, to: u32) -> Vec<f32> {
    if from == to || samples.is_empty() || from == 0 {
        return samples.to_vec();
    }
    let ratio = from as f64 / to as f64;
    let n = (samples.len() as f64 / ratio).floor() as usize;
    (0..n)
        .map(|i| {
            let pos = i as f64 * ratio;
            let a = pos.floor() as usize;
            let b = (a + 1).min(samples.len() - 1);
            let t = (pos - a as f64) as f32;
            samples[a] * (1.0 - t) + samples[b] * t
        })
        .collect()
}

/// Volumen medio (0–1): si da ~0 el micrófono está mudo o es el equivocado, y se escribe en el log.
pub fn rms(samples: &[f32]) -> f32 {
    if samples.is_empty() {
        return 0.0;
    }
    (samples.iter().map(|s| s * s).sum::<f32>() / samples.len() as f32).sqrt()
}

/// WAV PCM de 16 bits, mono.
pub fn wav16(samples: &[f32], rate: u32) -> Vec<u8> {
    let data_len = (samples.len() * 2) as u32;
    let mut out = Vec::with_capacity(44 + samples.len() * 2);
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36 + data_len).to_le_bytes());
    out.extend_from_slice(b"WAVEfmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes()); // PCM
    out.extend_from_slice(&1u16.to_le_bytes()); // mono
    out.extend_from_slice(&rate.to_le_bytes());
    out.extend_from_slice(&(rate * 2).to_le_bytes());
    out.extend_from_slice(&2u16.to_le_bytes());
    out.extend_from_slice(&16u16.to_le_bytes());
    out.extend_from_slice(b"data");
    out.extend_from_slice(&data_len.to_le_bytes());
    for s in samples {
        out.extend_from_slice(&((s.clamp(-1.0, 1.0) * 32767.0) as i16).to_le_bytes());
    }
    out
}

/// De lo capturado (cualquier canal/frecuencia) al WAV de 16 kHz mono que se envía.
pub fn encode_capture(samples: &[f32], channels: usize, rate: u32) -> Vec<u8> {
    wav16(&resample(&to_mono(samples, channels), rate, TARGET_RATE), TARGET_RATE)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mezcla_a_mono_y_remuestrea() {
        assert_eq!(to_mono(&[1.0, 0.0, 0.5, 0.5], 2), vec![0.5, 0.5]);
        let r = resample(&vec![0.0; 48_000], 48_000, 16_000);
        assert_eq!(r.len(), 16_000);
        assert_eq!(resample(&[0.1, 0.2], 16_000, 16_000), vec![0.1, 0.2]);
    }

    #[test]
    fn el_wav_tiene_cabecera_y_tamano_correctos() {
        let w = wav16(&[0.0, 0.5, -0.5], 16_000);
        assert_eq!(&w[0..4], b"RIFF");
        assert_eq!(&w[8..12], b"WAVE");
        assert_eq!(w.len(), 44 + 6);
        assert_eq!(u32::from_le_bytes(w[40..44].try_into().unwrap()), 6);
        assert_eq!(u32::from_le_bytes(w[24..28].try_into().unwrap()), 16_000);
    }

    #[test]
    fn un_segundo_a_48k_estereo_da_un_wav_de_16k() {
        let w = encode_capture(&vec![0.1; 96_000], 2, 48_000);
        assert_eq!(w.len(), 44 + 16_000 * 2);
    }

    #[test]
    fn el_volumen_distingue_silencio_de_voz() {
        assert_eq!(rms(&[0.0; 100]), 0.0);
        assert!(rms(&[0.5; 100]) > 0.4);
    }
}
