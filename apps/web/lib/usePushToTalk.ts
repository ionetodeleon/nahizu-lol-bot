'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface Hotkeys {
  /** Mantené apretada para hablar. */
  ptt: string;
  /** Confirma el hechizo pendiente (pregunta). */
  confirm: string;
  /** Descarta el pendiente. */
  discard: string;
}
export const DEFAULT_HOTKEYS: Hotkeys = { ptt: 'KeyV', confirm: 'KeyY', discard: 'KeyN' };
const KEY = 'nahizu:hotkeys';

export function readHotkeys(): Hotkeys {
  try {
    return {
      ...DEFAULT_HOTKEYS,
      ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Hotkeys>),
    };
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

/**
 * Fuente de teclas. En el navegador (y en la app, mientras la ventana tiene el foco) son eventos de la ventana. La tecla GLOBAL real (con el
 * juego en primer plano) llega con el plugin de atajos globales de Tauri: solo hay que implementar esta misma interfaz y cambiar la fuente.
 */
export interface HotkeySource {
  subscribe(onDown: (code: string) => void, onUp: (code: string) => void): () => void;
}
export const windowHotkeys: HotkeySource = {
  subscribe(onDown, onUp) {
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return (
        !!t &&
        (t.tagName === 'INPUT' ||
          t.tagName === 'TEXTAREA' ||
          t.tagName === 'SELECT' ||
          t.isContentEditable)
      );
    };
    const down = (e: KeyboardEvent) =>
      !e.repeat && !typing(e) && !e.ctrlKey && !e.metaKey && !e.altKey && onDown(e.code);
    const up = (e: KeyboardEvent) => onUp(e.code);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  },
};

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
  const { source = windowHotkeys } = o;
  const [state, setState] = useState<SttState>('idle');
  const [hotkeys, setHotkeys] = useState<Hotkeys>(DEFAULT_HOTKEYS);
  const rec = useRef<{ mr: MediaRecorder; chunks: Blob[]; at: number; stream: MediaStream } | null>(
    null,
  );
  const ocr = useRef<{ stop: () => void; at: number } | null>(null);
  const cb = useRef(o);
  cb.current = o;

  useEffect(() => {
    const read = () => setHotkeys(readHotkeys());
    read();
    window.addEventListener('nahizu:hotkeys', read);
    return () => window.removeEventListener('nahizu:hotkeys', read);
  }, []);

  const send = useCallback(async (blob: Blob, at: number) => {
    setState('transcribing');
    try {
      const { SERVER_URL } = await import('./config');
      const res = await fetch(`${SERVER_URL}/api/stt`, {
        method: 'POST',
        headers: { 'Content-Type': blob.type || 'audio/webm' },
        body: blob,
      });
      const json = (await res.json()) as { text?: string; error?: string };
      if (!res.ok) throw new Error(json.error ?? 'No pude pasar tu voz a texto.');
      if (json.text?.trim()) cb.current.onTranscript(json.text.trim(), at);
      else cb.current.onError('No te escuché. Mantené apretada la tecla mientras hablás.');
    } catch (err) {
      cb.current.onError(err instanceof Error ? err.message : 'No pude pasar tu voz a texto.');
    } finally {
      setState('idle');
    }
  }, []);

  const start = useCallback(async () => {
    if (rec.current || ocr.current) return;
    const at = cb.current.gameTime();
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
    } catch {
      cb.current.onError(
        'No pude usar el micrófono. Revisá el permiso del navegador (solo se usa mientras mantenés apretada la tecla).',
      );
    }
  }, [send]);

  const stop = useCallback(() => {
    if (rec.current?.mr.state === 'recording') rec.current.mr.stop();
    if (ocr.current) ocr.current.stop();
  }, []);

  useEffect(
    () =>
      source.subscribe(
        (code) => code === hotkeys.ptt && void start(),
        (code) => code === hotkeys.ptt && stop(),
      ),
    [source, hotkeys.ptt, start, stop],
  );
  return { state, hotkeys, start, stop };
}
