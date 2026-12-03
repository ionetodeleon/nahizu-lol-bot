import { z } from 'zod';
import { NoticeModes } from './notices';

/** Qué eventos hablan (cada uno se puede activar o desactivar). */
export const VOICE_EVENTS = [
  'item',
  'afford',
  'power',
  'objectives',
  'skill',
  'peaks',
  'timers',
  'assistant',
] as const;
export type VoiceEvent = (typeof VOICE_EVENTS)[number];

export const VOICE_EVENT_LABEL: Record<VoiceEvent, string> = {
  item: 'Cambia el próximo ítem',
  afford: 'Ya te alcanza para el ítem',
  power: 'Cambia la ventana de poder',
  objectives: 'Dragón, barón e inhibidores por aparecer',
  skill: 'Habilidad para subir',
  peaks: 'Picos de poder enemigos',
  timers: 'Vuelve un hechizo enemigo que anotaste',
  assistant: 'Leer en voz alta las respuestas del asistente',
};

/** Ajustes de voz: viven en este dispositivo (cada uno tiene sus propias voces). Apagado por defecto. */
export const VoiceSettings = z.object({
  enabled: z.boolean().default(false),
  /** `voiceURI` de la voz elegida; vacío = la mejor en español. */
  voice: z.string().default(''),
  volume: z.number().min(0).max(1).default(1),
  rate: z.number().min(0.6).max(1.6).default(1.05),
  events: z.record(z.string(), z.boolean()).default({
    item: true,
    afford: true,
    power: true,
    objectives: true,
    skill: false,
    peaks: false,
    timers: true,
    assistant: false,
  }),
  /** Cómo se avisa cada tipo (pantalla, voz, ambos, apagado). Lo que falta usa el valor por defecto del tipo (v4-3). */
  modes: NoticeModes.default({}),
  /** Mínimo entre dos avisos de voz (segundos). */
  gapSec: z.number().min(3).max(30).default(8),
  /** Cuánto dura un aviso temporal en pantalla (segundos). Pasar el mouse encima lo pausa. */
  noticeSec: z.number().min(1).max(15).default(3),
});
export type VoiceSettings = z.infer<typeof VoiceSettings>;
export const DEFAULT_VOICE: VoiceSettings = VoiceSettings.parse({});

export interface VoiceMessage {
  /** Qué evento lo generó (para el ajuste por evento). */
  event: VoiceEvent;
  /** Clave de «lo mismo»: no se repite un aviso con la misma clave en `repeatMs`. */
  key: string;
  text: string;
  /** Más alto = se dice antes (2 = urgente). */
  priority: 0 | 1 | 2;
}

export interface VoiceQueueOptions {
  /** Mínimo entre un aviso y el siguiente. */
  minGapMs?: number;
  /** No repetir la misma clave antes de esto. */
  repeatMs?: number;
  /** Un aviso más viejo que esto se descarta (ya no vale). */
  maxAgeMs?: number;
  /** Máximo de avisos esperando. */
  max?: number;
}

interface Queued extends VoiceMessage {
  at: number;
}

/**
 * Cola de avisos por voz con anti-spam: sin repetir la misma clave en 60 s, como mucho un aviso cada 8 s, prioridad primero, y los viejos
 * (más de 20 s) se descartan si se acumulan. Pura: el reloj se pasa de afuera.
 */
export class VoiceQueue {
  private readonly q: Queued[] = [];
  private readonly spokenAt = new Map<string, number>();
  private lastAt = -Infinity;
  private readonly o: Required<VoiceQueueOptions>;

  constructor(o: VoiceQueueOptions = {}) {
    this.o = { minGapMs: 8000, repeatMs: 60_000, maxAgeMs: 20_000, max: 5, ...o };
  }

  get size(): number {
    return this.q.length;
  }

  /** Agrega un aviso (o reemplaza el que ya esperaba con la misma clave). Devuelve `false` si se descartó por repetido. */
  push(m: VoiceMessage, now: number): boolean {
    const last = this.spokenAt.get(m.key);
    if (last !== undefined && now - last < this.o.repeatMs) return false;
    const i = this.q.findIndex((x) => x.key === m.key);
    if (i >= 0) this.q.splice(i, 1);
    this.q.push({ ...m, at: now });
    this.q.sort((a, b) => b.priority - a.priority || a.at - b.at);
    while (this.q.length > this.o.max) {
      // Se saca el de menor prioridad (y entre iguales, el más viejo).
      let drop = this.q.length - 1;
      for (let k = this.q.length - 1; k >= 0; k--)
        if (this.q[k]!.priority < this.q[drop]!.priority) drop = k;
      this.q.splice(drop, 1);
    }
    return true;
  }

  /** El próximo aviso para decir ahora, o `null` si todavía no toca (o no hay). */
  next(now: number): VoiceMessage | null {
    for (let k = this.q.length - 1; k >= 0; k--)
      if (now - this.q[k]!.at > this.o.maxAgeMs) this.q.splice(k, 1);
    if (this.q.length === 0 || now - this.lastAt < this.o.minGapMs) return null;
    const m = this.q.shift()!;
    this.lastAt = now;
    this.spokenAt.set(m.key, now);
    return { event: m.event, key: m.key, text: m.text, priority: m.priority };
  }

  clear(): void {
    this.q.length = 0;
  }
}

/** Texto para hablar: corto y sin símbolos que el sintetizador lee mal («≈», «·», «%», «→»…). */
export function speakable(text: string): string {
  return text
    .replace(/%/g, ' por ciento')
    .replace(/[≈~]/g, ' unos ')
    .replace(/[→›»·•▸●✓✕⚠]/g, ',')
    .replace(/#\w+/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*(,\s*)+/g, ', ')
    .trim()
    .slice(0, 160);
}

/** Elige la mejor voz en español: la elegida, si no es-419/es-MX/es-US y por último cualquier es-*. */
export function pickVoice<T extends { voiceURI: string; lang: string }>(
  voices: readonly T[],
  wanted: string,
): T | null {
  if (wanted) {
    const w = voices.find((v) => v.voiceURI === wanted);
    if (w) return w;
  }
  const rank = (v: T) => {
    const l = v.lang.replace('_', '-').toLowerCase();
    if (l === 'es-419') return 0;
    if (l === 'es-mx') return 1;
    if (l === 'es-us') return 2;
    if (l.startsWith('es')) return 3;
    return 9;
  };
  const best = [...voices].sort((a, b) => rank(a) - rank(b))[0];
  return best && rank(best) < 9 ? best : null;
}
