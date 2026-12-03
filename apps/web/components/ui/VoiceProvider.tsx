'use client';

import { setNoticeMs } from '@/lib/noticeTiming';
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
  NoticeBudget,
  VoiceSettings,
  type Notice,
  type NoticeModes,
  type Visible,
  pickVoice,
  speakable,
  type VoiceMessage,
} from '@lolcoach/shared';

const KEY = 'nahizu:voice';

interface VoiceApi {
  settings: VoiceSettings;
  set: (patch: Partial<VoiceSettings>) => void;
  /** Encola un aviso de voz (pasa por el presupuesto de avisos: prioridad, 1 cada N segundos y modo pelea). */
  say: (m: VoiceMessage) => void;
  /** Aviso con texto para la pantalla (y la voz, según cómo esté configurado ese tipo). */
  notify: (n: Notice) => void;
  /** El aviso que hay que mostrar ahora (uno solo). */
  visible: Visible | null;
  dismiss: () => void;
  /** El mouse está sobre el aviso visible: no se va hasta que lo saque. */
  holdNotice: () => void;
  releaseNotice: () => void;
  /** Muertes de campeones de la Live API (hora de juego en segundos) para detectar peleas. */
  noteKills: (killTimes: readonly number[], gameTime: number) => void;
  /** Hay una pelea en curso: solo pasa lo crítico. */
  fight: boolean;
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
  notify: () => {},
  visible: null,
  dismiss: () => {},
  holdNotice: () => {},
  releaseNotice: () => {},
  noteKills: () => {},
  fight: false,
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
  const budget = useRef(new NoticeBudget());
  const [visible, setVisible] = useState<Visible | null>(null);
  const [fight, setFight] = useState(false);
  const lastKill = useRef(-1);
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
        budget.current.clear();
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

  const notify = useCallback((n: Notice) => {
    budget.current.push(n, Date.now());
  }, []);
  const say = useCallback(
    (m: VoiceMessage) =>
      notify({ kind: m.event, key: m.key, text: m.text, voice: m.text, priority: m.priority }),
    [notify],
  );
  const noteKills = useCallback((times: readonly number[], gameTime: number) => {
    const now = Date.now();
    for (const t of times) {
      if (t <= lastKill.current) continue;
      lastKill.current = t;
      // Hora de juego → reloj real: una muerte de hace 3 s de juego cuenta como de hace 3 s.
      budget.current.noteKill(now - Math.max(0, gameTime - t) * 1000);
    }
  }, []);

  // Los modos por tipo y el intervalo de voz vienen de los ajustes (lo viejo `events: false` equivale a «apagado»).
  useEffect(() => {
    const legacy: NoticeModes = {};
    for (const [k, on] of Object.entries(settings.events)) if (on === false) legacy[k] = 'off';
    budget.current.setModes({ ...legacy, ...settings.modes }, settings.enabled);
    budget.current.setVoiceGapMs(settings.gapSec * 1000);
    budget.current.setShowMs(settings.noticeSec * 1000);
    setNoticeMs(settings.noticeSec * 1000);
  }, [settings]);

  // Cada medio segundo el presupuesto decide qué se ve y qué se dice (como mucho 1 visible y 1 de voz cada N segundos).
  useEffect(() => {
    const t = setInterval(() => {
      const r = budget.current.tick(Date.now());
      setVisible((v) => (v?.key === r.visible?.key && v?.text === r.visible?.text ? v : r.visible));
      setFight((f) => (f === budget.current.inFight ? f : budget.current.inFight));
      if (r.speak && supported) speak(r.speak.text);
    }, 500);
    return () => clearInterval(t);
  }, [supported, speak]);

  const api = useMemo<VoiceApi>(
    () => ({
      settings,
      set,
      say,
      notify,
      visible,
      dismiss: () => {
        budget.current.dismiss();
        setVisible(null);
      },
      noteKills,
      holdNotice: () => budget.current.pause(Date.now()),
      releaseNotice: () => budget.current.resume(Date.now()),
      fight,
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
    [settings, set, say, notify, visible, noteKills, fight, speak, voices, supported, blocked],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
