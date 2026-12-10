'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_HOTKEYS,
  accelFromEvent,
  accelFromMouse,
  effectiveHotkeys,
  normalizeAccel,
  type Hotkeys,
} from './hotkeys';
import { registerGlobalHotkeys } from './globalHotkeys';
import { isTauri } from './tauri';

export type { Hotkeys };
export { DEFAULT_HOTKEYS };
const KEY = 'nahizu:hotkeys';
const SOUND_KEY = 'nahizu:ptt-sound';
const MODE_KEY = 'nahizu:ptt-mode';

/** Cómo se usa la tecla para hablar en la app de escritorio: `toggle` = una vez empieza y otra vez termina (no depende de detectar cuándo se suelta); `hold` = mantener apretada. */
export type PttMode = 'toggle' | 'hold';
export function readPttMode(): PttMode {
  try {
    // Por defecto se mantiene apretada (el motor de atajos sabe cuándo se suelta cualquier tecla o combinación); «alternar» solo si el usuario lo eligió.
    return localStorage.getItem(MODE_KEY) === 'toggle' ? 'toggle' : 'hold';
  } catch {
    return 'hold';
  }
}
export function savePttMode(m: PttMode): void {
  try {
    localStorage.setItem(MODE_KEY, m);
    window.dispatchEvent(new Event('nahizu:hotkeys'));
  } catch {
    /* sin almacenamiento */
  }
}

/** Una etapa de la voz al log de la app (`hotkeys.log`): tecla → grabación → envío → respuesta. Sin app de escritorio no hace nada. */
export async function pttLog(stage: string, detail: string): Promise<void> {
  if (!isTauri()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('ptt_log', { stage, detail });
  } catch {
    /* el log nunca debe romper la voz */
  }
}

/** Un WAV en base64 (lo que devuelve la grabación de Rust) como Blob. */
function wavBlob(b64: string): Blob {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: 'audio/wav' });
}

/** Los atajos guardados ya saneados (cualquier tecla vale; dos funciones no pueden compartir combinación). */
export function readHotkeys(): Hotkeys {
  try {
    return effectiveHotkeys(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Hotkeys>);
  } catch {
    return DEFAULT_HOTKEYS;
  }
}
export function saveHotkeys(h: Hotkeys): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(h));
    window.dispatchEvent(new Event('nahizu:hotkeys'));
  } catch {
    /* sin almacenamiento */
  }
}

/** ¿Suenan los tonos al empezar y terminar de escuchar? (por defecto sí) */
export function readPttSound(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
}
export function savePttSound(on: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
  } catch {
    /* sin almacenamiento */
  }
}

let cueCtx: AudioContext | null = null;
/** Tono corto (WebAudio, sin archivos): sube al empezar a escuchar, baja al terminar. */
export function playPttCue(kind: 'start' | 'stop'): void {
  if (!readPttSound()) return;
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    cueCtx ??= new Ctor();
    const c = cueCtx;
    void c.resume();
    const osc = c.createOscillator();
    const gain = c.createGain();
    const [from, to] = kind === 'start' ? [520, 780] : [780, 460];
    osc.type = 'sine';
    osc.frequency.setValueAtTime(from, c.currentTime);
    osc.frequency.exponentialRampToValueAtTime(to, c.currentTime + 0.09);
    gain.gain.setValueAtTime(0.0001, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.1, c.currentTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.14);
    osc.connect(gain).connect(c.destination);
    osc.start();
    osc.stop(c.currentTime + 0.16);
  } catch {
    /* sin audio: no pasa nada */
  }
}

/**
 * Fuente de teclas. En la app de escritorio son atajos GLOBALES del sistema (valen con el juego en primer plano; ver `registerGlobalHotkeys`).
 * En el navegador (y en el simulador) son eventos de la ventana, mientras tiene el foco. Los dos hablan en «aceleradores» (`F9`, `Ctrl+KeyV`).
 */
export interface HotkeySource {
  /** `accels`: los atajos a escuchar (la fuente global los registra en el sistema). `onFail`: una tecla que no se pudo registrar. */
  subscribe(
    onDown: (accel: string) => void,
    onUp: (accel: string) => void,
    accels?: readonly string[],
    onFail?: (accel: string, error: string) => void,
    /** La función de cada atajo (`ptt`, `confirm`…), para el log de la app de escritorio. */
    labels?: readonly string[],
  ): () => void;
}

const typingTarget = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null;
  return (
    !!t &&
    (t.tagName === 'INPUT' ||
      t.tagName === 'TEXTAREA' ||
      t.tagName === 'SELECT' ||
      t.isContentEditable)
  );
};

export const windowHotkeys: HotkeySource = {
  subscribe(onDown, onUp) {
    const down = (e: KeyboardEvent) => {
      const accel = accelFromEvent(e);
      if (accel && !e.repeat && !typingTarget(e)) onDown(accel);
    };
    const up = (e: KeyboardEvent) => {
      const accel = accelFromEvent(e);
      if (accel) onUp(accel);
      // Soltar un modificador antes que la tecla: se da por soltada igual.
      else onUp('*');
    };
    const mdown = (e: MouseEvent) => {
      const accel = accelFromMouse(e.button, e);
      if (accel) onDown(accel);
    };
    const mup = (e: MouseEvent) => {
      const accel = accelFromMouse(e.button, e);
      if (accel) onUp(accel);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('mousedown', mdown);
    window.addEventListener('mouseup', mup);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('mousedown', mdown);
      window.removeEventListener('mouseup', mup);
    };
  },
};

/** Cada suscripción tiene su propio «dueño» en Rust: dos pantallas con las mismas teclas no se pisan al cerrarse. */
let ownerSeq = 0;

/** Atajos globales del sistema (solo en la app de escritorio). */
export const globalHotkeys: HotkeySource = {
  subscribe(onDown, onUp, accels = [], onFail = () => {}, labels = []) {
    let handle: { dispose: () => void } | null = null;
    let cancelled = false;
    void registerGlobalHotkeys(
      `${accels.join('|')}#${++ownerSeq}`,
      accels,
      onDown,
      onUp,
      onFail,
      undefined,
      labels,
    ).then((h) => {
      if (cancelled) h.dispose();
      else handle = h;
    });
    return () => {
      cancelled = true;
      handle?.dispose();
    };
  },
};

/** La fuente que corresponde: global en la app de escritorio, de la ventana en el navegador. */
export const defaultHotkeySource = (): HotkeySource => (isTauri() ? globalHotkeys : windowHotkeys);

/** Reconocimiento de voz del navegador (no está en los tipos DOM de TypeScript). */
interface SpeechRec {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type SpeechRecCtor = new () => SpeechRec;

export type SttState = 'idle' | 'recording' | 'transcribing';

/**
 * Tecla para hablar: mientras se mantiene apretada se graba SOLO el micrófono del usuario (nada del sistema ni de Discord); al soltar, el audio
 * va al server local (Whisper en el proveedor de IA, en español) y vuelve el texto. Si no hay IA configurada, usa el reconocimiento del navegador (es-419).
 */
export function usePushToTalk(o: {
  /** Segundos de partida al apretar la tecla (el momento en que habló). */
  gameTime: () => number;
  onTranscript: (text: string, spokeAtGameTime: number) => void;
  onError: (message: string) => void;
  /** ¿Hay IA (Whisper) disponible en el server? */
  serverStt: boolean;
  source?: HotkeySource;
}) {
  const source = o.source ?? defaultHotkeySource();
  const [state, setState] = useState<SttState>('idle');
  const [hotkeys, setHotkeys] = useState<Hotkeys>(DEFAULT_HOTKEYS);
  const rec = useRef<{ mr: MediaRecorder; chunks: Blob[]; at: number; stream: MediaStream } | null>(
    null,
  );
  const ocr = useRef<{ stop: () => void; at: number } | null>(null);
  /** Grabación hecha por Rust (no depende del foco de la ventana). */
  const native = useRef<{ at: number } | null>(null);
  const [mode, setMode] = useState<PttMode>('toggle');
  const cb = useRef(o);
  cb.current = o;

  useEffect(() => {
    const read = () => {
      setHotkeys(readHotkeys());
      setMode(readPttMode());
    };
    read();
    window.addEventListener('nahizu:hotkeys', read);
    return () => window.removeEventListener('nahizu:hotkeys', read);
  }, []);

  const send = useCallback(async (blob: Blob, at: number) => {
    setState('transcribing');
    const t0 = Date.now();
    void pttLog('envío', `${Math.round(blob.size / 1024)} KB (${blob.type}) al server`);
    try {
      const { SERVER_URL } = await import('./config');
      const res = await fetch(`${SERVER_URL}/api/stt`, {
        method: 'POST',
        headers: { 'Content-Type': blob.type || 'audio/webm' },
        body: blob,
      });
      const json = (await res.json()) as { text?: string; error?: string };
      if (!res.ok) throw new Error(json.error ?? 'No pude pasar tu voz a texto.');
      void pttLog('respuesta', `${Date.now() - t0} ms · «${(json.text ?? '').slice(0, 60)}»`);
      if (json.text?.trim()) cb.current.onTranscript(json.text.trim(), at);
      else cb.current.onError('No te escuché. Mantené apretada la tecla mientras hablás.');
    } catch (err) {
      void pttLog('respuesta ERROR', err instanceof Error ? err.message : String(err));
      cb.current.onError(err instanceof Error ? err.message : 'No pude pasar tu voz a texto.');
    } finally {
      setState('idle');
    }
  }, []);

  const start = useCallback(async () => {
    if (rec.current || ocr.current || native.current) return;
    const at = cb.current.gameTime();
    // App de escritorio: el micrófono lo graba Rust (el webview pausa el audio cuando la ventana no tiene el foco, con el juego al frente).
    if (isTauri() && cb.current.serverStt) {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke<string>('mic_start');
        native.current = { at };
        setState('recording');
        playPttCue('start');
        return;
      } catch (err) {
        void pttLog(
          'grabación nativa no disponible',
          `${String(err)} · uso el micrófono del webview`,
        );
      }
    }
    if (!cb.current.serverStt) {
      // Sin Whisper: reconocimiento del navegador.
      const w = window as unknown as {
        SpeechRecognition?: SpeechRecCtor;
        webkitSpeechRecognition?: SpeechRecCtor;
      };
      const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
      if (!Ctor)
        return cb.current.onError(
          'Este navegador no entiende voz y no hay IA configurada: escribí la pregunta.',
        );
      const r = new Ctor();
      r.lang = 'es-419';
      r.interimResults = false;
      r.onresult = (e) => {
        const text = e.results[0]?.[0]?.transcript;
        if (text) cb.current.onTranscript(text, at);
      };
      r.onerror = () => cb.current.onError('No te escuché. Probá de nuevo.');
      r.onend = () => {
        ocr.current = null;
        setState('idle');
      };
      ocr.current = { stop: () => r.stop(), at };
      setState('recording');
      playPttCue('start');
      r.start();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      const mr = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const cur = rec.current;
        rec.current = null;
        if (cur) void send(new Blob(cur.chunks, { type: mr.mimeType || 'audio/webm' }), cur.at);
      };
      rec.current = { mr, chunks, at, stream };
      mr.start();
      setState('recording');
      playPttCue('start');
    } catch {
      cb.current.onError(
        'No pude usar el micrófono. Revisá el permiso del navegador (solo se usa mientras mantenés apretada la tecla).',
      );
    }
  }, [send]);

  const stop = useCallback(() => {
    if (native.current) {
      const { at } = native.current;
      native.current = null;
      playPttCue('stop');
      setState('transcribing');
      void (async () => {
        try {
          const { invoke } = await import('@tauri-apps/api/core');
          const r = await invoke<{ wavBase64: string; ms: number; volume: number }>('mic_stop');
          if (r.volume < 0.002) {
            setState('idle');
            cb.current.onError(
              'El micrófono grabó en silencio. Revisá en Windows que sea el micrófono predeterminado y que no esté silenciado.',
            );
            return;
          }
          await send(wavBlob(r.wavBase64), at);
        } catch (err) {
          setState('idle');
          cb.current.onError(`No pude grabar tu voz: ${String(err)}`);
        }
      })();
      return;
    }
    if (rec.current?.mr.state === 'recording') {
      rec.current.mr.stop();
      playPttCue('stop');
    }
    if (ocr.current) {
      ocr.current.stop();
      playPttCue('stop');
    }
  }, []);

  useEffect(
    () =>
      source.subscribe(
        (accel) => {
          if (normalizeAccel(accel) !== normalizeAccel(hotkeys.ptt)) return;
          // Modo alternar (app de escritorio): una vez empieza, otra vez termina. Mantener solo si el sistema avisa cuándo se suelta.
          if (isTauri() && mode === 'toggle') {
            if (rec.current || ocr.current || native.current) stop();
            else void start();
          } else void start();
        },
        (accel) => {
          if (isTauri() && mode === 'toggle') return;
          if (accel === '*' || normalizeAccel(accel) === normalizeAccel(hotkeys.ptt)) stop();
        },
        [hotkeys.ptt],
        (accel, error) =>
          cb.current.onError(
            `No pude escuchar la tecla ${accel} para hablar con el juego abierto (${error}). Elegí otra en Configuración → Teclas de voz.`,
          ),
        ['ptt'],
      ),
    [source, hotkeys.ptt, start, stop, mode],
  );
  return { state, hotkeys, start, stop, mode };
}
