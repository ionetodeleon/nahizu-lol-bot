'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DEFAULT_VOICE,
  VoiceQueue,
  VoiceSettings,
  pickVoice,
  speakable,
  type VoiceMessage,
} from '@lolcoach/shared';

const KEY = 'nahizu:voice';

interface VoiceApi {
  settings: VoiceSettings;
  set: (patch: Partial<VoiceSettings>) => void;
  /** Encola un aviso (respeta el ajuste general y el del evento, y el anti-spam). */
  say: (m: VoiceMessage) => void;
  test: () => void;
  /** Voces en español disponibles en este navegador. */
  voices: SpeechSynthesisVoice[];
  supported: boolean;
  /** El navegador bloqueó el audio hasta que toques algo. */
  blocked: boolean;
  unlock: () => void;
}

const NOOP: VoiceApi = {
  settings: DEFAULT_VOICE,
  set: () => {},
  say: () => {},
  test: () => {},
  voices: [],
  supported: false,
  blocked: false,
  unlock: () => {},
};
const Ctx = createContext<VoiceApi>(NOOP);
export const useVoice = (): VoiceApi => useContext(Ctx);

const read = (): VoiceSettings => {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? VoiceSettings.parse(JSON.parse(raw)) : DEFAULT_VOICE;
  } catch {
    return DEFAULT_VOICE;
  }
};

/**
 * Avisos por voz (Web Speech API del navegador: gratis, sin servicios externos). Apagado por defecto. Los ajustes quedan en ESTE dispositivo.
 * Cola con anti-spam (ver `VoiceQueue`): sin repetir en 60 s, un aviso cada 8 s como mucho y los viejos se descartan.
 */
export function VoiceProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<VoiceSettings>(DEFAULT_VOICE);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [blocked, setBlocked] = useState(false);
  const queue = useRef(new VoiceQueue());
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const ref = useRef(settings);
  ref.current = settings;

  useEffect(() => setSettings(read()), []);
  useEffect(() => {
    if (!supported) return;
    const load = () =>
      setVoices(window.speechSynthesis.getVoices().filter((v) => /^es/i.test(v.lang)));
    load();
    window.speechSynthesis.addEventListener('voiceschanged', load);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', load);
  }, [supported]);

  const set = useCallback((patch: Partial<VoiceSettings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* sin almacenamiento: queda en memoria */
      }
      if (patch.enabled === false) {
        queue.current.clear();
        window.speechSynthesis?.cancel();
      }
      return next;
    });
  }, []);

  const speak = useCallback(
    (text: string) => {
      if (!supported) return;
      const s = ref.current;
      const u = new SpeechSynthesisUtterance(speakable(text));
      u.lang = 'es-MX';
      const v = pickVoice(window.speechSynthesis.getVoices(), s.voice);
      if (v) {
        u.voice = v;
        u.lang = v.lang;
      }
      u.volume = s.volume;
      u.rate = s.rate;
      u.onerror = (e) => {
        if (e.error === 'not-allowed') setBlocked(true);
      };
      u.onstart = () => setBlocked(false);
      window.speechSynthesis.speak(u);
    },
    [supported],
  );

  const say = useCallback((m: VoiceMessage) => {
    const s = ref.current;
    if (!s.enabled || s.events[m.event] === false) return;
    queue.current.push(m, Date.now());
  }, []);

  // Cada segundo se mira si toca decir algo (nunca más de uno cada 8 s).
  useEffect(() => {
    if (!supported || !settings.enabled) return;
    const t = setInterval(() => {
      const n = queue.current.next(Date.now());
      if (n) speak(n.text);
    }, 1000);
    return () => clearInterval(t);
  }, [supported, settings.enabled, speak]);

  const api = useMemo<VoiceApi>(
    () => ({
      settings,
      set,
      say,
      test: () => speak('Voz de prueba de Nahizu Sensei. Así te voy a avisar.'),
      voices,
      supported,
      blocked,
      // Un click del usuario habilita el audio en los navegadores que lo bloquean hasta que tocás algo.
      unlock: () => {
        if (supported) window.speechSynthesis.speak(new SpeechSynthesisUtterance(' '));
        setBlocked(false);
      },
    }),
    [settings, set, say, speak, voices, supported, blocked],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
