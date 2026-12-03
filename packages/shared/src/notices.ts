import { z } from 'zod';
import type { GameEvent } from './game';

/**
 * Presupuesto de avisos (v4-3): un único orquestador decide QUÉ se muestra y QUÉ se dice y CUÁNDO, para todos los avisos (habilidad,
 * compra, objetivos, timers de hechizos, poder, visión, IA…). Reglas:
 *  - Prioridad: crítico > importante > info.
 *  - Como máximo 1 aviso visible a la vez y 1 de voz cada `voiceGapSec` (8 s por defecto).
 *  - Los de baja prioridad se AGRUPAN (varios «info» esperando salen juntos) o se descartan si quedaron viejos.
 *  - Modo «pelea»: con varias muertes en pocos segundos solo pasa lo crítico hasta que termina.
 *  - Cada tipo de aviso: visual, voz, ambos o apagado.
 * Es puro: el reloj (`now`, ms) se pasa de afuera, así se prueba con escenarios de mucho tráfico.
 */
export type NoticePriority = 0 | 1 | 2; // info | importante | crítico
export const PRIORITY_LABEL = ['info', 'importante', 'crítico'] as const;

export const NOTICE_MODES = ['visual', 'voice', 'both', 'off'] as const;
export type NoticeMode = (typeof NOTICE_MODES)[number];
export const NOTICE_MODE_LABEL: Record<NoticeMode, string> = {
  visual: 'Solo pantalla',
  voice: 'Solo voz',
  both: 'Pantalla y voz',
  off: 'Apagado',
};

/** Tipos de aviso: prioridad por defecto y cómo se avisa por defecto (lo de hoy: voz para los eventos, pantalla para los avisos de la build). */
export const NOTICE_KINDS = {
  objectives: { label: 'Dragón, barón e inhibidores por aparecer', priority: 2, mode: 'voice' },
  assistant: { label: 'Respuestas del asistente', priority: 2, mode: 'voice' },
  timers: { label: 'Vuelve un hechizo enemigo que anotaste', priority: 1, mode: 'voice' },
  item: { label: 'Cambia el próximo ítem', priority: 1, mode: 'voice' },
  afford: { label: 'Ya te alcanza para el ítem', priority: 1, mode: 'voice' },
  power: { label: 'Cambia la ventana de poder', priority: 1, mode: 'voice' },
  skill: { label: 'Habilidad para subir', priority: 0, mode: 'off' },
  peaks: { label: 'Picos de poder enemigos', priority: 0, mode: 'off' },
  buy: {
    label: 'Avisos de la build (venta, botas, excepciones, «Para vos»)',
    priority: 1,
    mode: 'visual',
  },
  vision: { label: 'Visión (Guardián de control y amuleto)', priority: 0, mode: 'visual' },
  ai: { label: 'Estado de la IA', priority: 0, mode: 'visual' },
} as const satisfies Record<string, { label: string; priority: NoticePriority; mode: NoticeMode }>;
export type NoticeKind = keyof typeof NOTICE_KINDS;
export const NOTICE_KIND_LIST = Object.keys(NOTICE_KINDS) as NoticeKind[];

export const NoticeModes = z.record(z.string(), z.enum(NOTICE_MODES));
export type NoticeModes = z.infer<typeof NoticeModes>;

export interface Notice {
  kind: NoticeKind;
  /** Clave de «lo mismo»: no se repite en `repeatMs`; un aviso nuevo con la misma clave reemplaza al que esperaba. */
  key: string;
  /** Texto para la pantalla. */
  text: string;
  /** Texto para la voz (si no, el mismo). */
  voice?: string;
  /** Pisa la prioridad del tipo. */
  priority?: NoticePriority;
}

interface Item extends Notice {
  prio: NoticePriority;
  at: number;
}

export interface BudgetOptions {
  /** Mínimo entre dos avisos de voz. */
  voiceGapMs?: number;
  /** Tiempo mínimo en pantalla antes de ceder el lugar (por prioridad). */
  minShowMs?: readonly [number, number, number];
  /** Tiempo máximo en pantalla (por prioridad). */
  maxShowMs?: readonly [number, number, number];
  /** Un aviso que espera más que esto ya no vale y se descarta (por prioridad). */
  staleMs?: readonly [number, number, number];
  repeatMs?: number;
  /** Pelea: muertes necesarias dentro de la ventana, y cuánto silencio la termina. */
  fightKills?: number;
  fightWindowMs?: number;
  fightQuietMs?: number;
  /** Máximo de avisos esperando. */
  max?: number;
}

export interface BudgetStats {
  shown: number;
  spoken: number;
  grouped: number;
  dropped: { stale: number; off: number; repeated: number; overflow: number; fight: number };
}

export interface Visible {
  kind: NoticeKind | 'group';
  key: string;
  text: string;
  priority: NoticePriority;
  /** Cuántos avisos agrupa (1 = uno solo). */
  count: number;
}

export class NoticeBudget {
  private readonly o: Required<BudgetOptions>;
  private modes: NoticeModes = {};
  private voiceOn = true;
  private visQ: Item[] = [];
  private voiceQ: Item[] = [];
  private cur: (Visible & { since: number }) | null = null;
  private lastVoiceAt = -Infinity;
  private readonly seen = new Map<string, number>();
  private kills: number[] = [];
  private fight = false;
  private pausedAt: number | null = null;
  private lastKillAt = -Infinity;
  readonly stats: BudgetStats = {
    shown: 0,
    spoken: 0,
    grouped: 0,
    dropped: { stale: 0, off: 0, repeated: 0, overflow: 0, fight: 0 },
  };

  constructor(o: BudgetOptions = {}) {
    this.o = {
      voiceGapMs: 8000,
      minShowMs: [5000, 8000, 12_000],
      maxShowMs: [8000, 12_000, 16_000],
      staleMs: [25_000, 60_000, 120_000],
      repeatMs: 60_000,
      fightKills: 2,
      fightWindowMs: 10_000,
      fightQuietMs: 8000,
      max: 12,
      ...o,
    };
  }

  setModes(modes: NoticeModes, voiceOn = true): void {
    this.modes = modes;
    this.voiceOn = voiceOn;
  }
  /** Cuánto se queda un aviso en pantalla (todas las prioridades) antes de cederle el lugar o irse. */
  setShowMs(ms: number): void {
    const v = Math.max(1000, ms);
    this.o.minShowMs = [v, v, v];
    this.o.maxShowMs = [v, v, v];
  }
  /** El mouse está encima del aviso: no envejece ni se cambia hasta `resume`. */
  pause(now: number): void {
    if (this.pausedAt === null) this.pausedAt = now;
  }
  resume(now: number): void {
    if (this.pausedAt !== null && this.cur) this.cur.since += now - this.pausedAt;
    this.pausedAt = null;
  }
  setVoiceGapMs(ms: number): void {
    this.o.voiceGapMs = Math.max(2000, ms);
  }

  modeOf(kind: NoticeKind): NoticeMode {
    const m = (this.modes[kind] as NoticeMode | undefined) ?? NOTICE_KINDS[kind].mode;
    // Sin voz activada, «ambos» se queda en pantalla y «solo voz» no muestra nada.
    if (!this.voiceOn) return m === 'both' ? 'visual' : m === 'voice' ? 'off' : m;
    return m;
  }

  get inFight(): boolean {
    return this.fight;
  }
  get current(): Visible | null {
    return this.cur ? { ...this.cur } : null;
  }
  get waiting(): { visual: number; voice: number } {
    return { visual: this.visQ.length, voice: this.voiceQ.length };
  }

  /** Marca una muerte (de cualquiera) a la hora `now`. Con varias seguidas empieza la pelea. */
  noteKill(now: number): void {
    this.kills = this.kills.filter((t) => now - t <= this.o.fightWindowMs);
    this.kills.push(now);
    this.lastKillAt = now;
    if (!this.fight && this.kills.length >= this.o.fightKills) {
      this.fight = true;
      // Lo que no es crítico se aparta: ni se muestra ni se dice durante la pelea (vuelve si sigue vigente al terminar).
      if (this.cur && this.cur.priority < 2) this.cur = null;
    }
  }

  /** Agrega un aviso. Devuelve `false` si se descartó (apagado o repetido). */
  push(n: Notice, now: number): boolean {
    const mode = this.modeOf(n.kind);
    if (mode === 'off') {
      this.stats.dropped.off++;
      return false;
    }
    const last = this.seen.get(n.key);
    if (last !== undefined && now - last < this.o.repeatMs) {
      this.stats.dropped.repeated++;
      return false;
    }
    this.seen.set(n.key, now);
    const prio = n.priority ?? NOTICE_KINDS[n.kind].priority;
    const item: Item = { ...n, prio, at: now };
    if (mode === 'visual' || mode === 'both') this.enqueue(this.visQ, item);
    if (mode === 'voice' || mode === 'both') this.enqueue(this.voiceQ, item);
    return true;
  }

  private enqueue(q: Item[], item: Item): void {
    const i = q.findIndex((x) => x.key === item.key);
    if (i >= 0) q.splice(i, 1);
    q.push(item);
    q.sort((a, b) => b.prio - a.prio || a.at - b.at);
    while (q.length > this.o.max) {
      let drop = q.length - 1;
      for (let k = q.length - 1; k >= 0; k--) if (q[k]!.prio < q[drop]!.prio) drop = k;
      q.splice(drop, 1);
      this.stats.dropped.overflow++;
    }
  }

  private expire(q: Item[], now: number): void {
    for (let k = q.length - 1; k >= 0; k--)
      if (now - q[k]!.at > this.o.staleMs[q[k]!.prio]) {
        q.splice(k, 1);
        this.stats.dropped.stale++;
      }
  }

  /**
   * Avanza el reloj. Devuelve lo que hay que mostrar (o `null`) y, si toca, lo que hay que decir ahora.
   * `speak` es como mucho uno cada `voiceGapMs`.
   */
  tick(now: number): {
    visible: Visible | null;
    speak: { text: string; key: string; kind: NoticeKind } | null;
  } {
    // ¿Terminó la pelea?
    if (this.fight && now - this.lastKillAt > this.o.fightQuietMs) {
      this.fight = false;
      this.kills = [];
    }
    this.expire(this.visQ, now);
    this.expire(this.voiceQ, now);
    const allowed = (it: Item) => !this.fight || it.prio === 2;

    // Pantalla: 1 aviso a la vez.
    if (this.cur && this.pausedAt === null) {
      const age = now - this.cur.since;
      const ceded = age >= this.o.maxShowMs[this.cur.priority];
      const top = this.visQ.find(allowed);
      const preempt = !!top && top.prio > this.cur.priority;
      const polite = !!top && age >= this.o.minShowMs[this.cur.priority];
      if (ceded || preempt || polite) this.cur = null;
    }
    if (!this.cur) {
      const ready = this.visQ.filter(allowed);
      if (ready.length > 0) {
        const top = ready[0]!;
        // Varios «info» juntos salen agrupados en un solo aviso.
        const infos = top.prio === 0 ? ready.filter((x) => x.prio === 0) : [top];
        const group = infos.length > 1;
        const text = group
          ? `${infos
              .slice(0, 3)
              .map((x) => x.text)
              .join(' · ')}${infos.length > 3 ? ` · +${infos.length - 3} más` : ''}`
          : top.text;
        this.cur = {
          kind: group ? 'group' : top.kind,
          key: group ? infos.map((x) => x.key).join('+') : top.key,
          text,
          priority: top.prio,
          count: infos.length,
          since: now,
        };
        for (const x of infos) this.visQ.splice(this.visQ.indexOf(x), 1);
        this.stats.shown++;
        if (group) this.stats.grouped += infos.length;
      }
    }

    // Voz: 1 cada `voiceGapMs`.
    let speak: { text: string; key: string; kind: NoticeKind } | null = null;
    if (now - this.lastVoiceAt >= this.o.voiceGapMs) {
      const next = this.voiceQ.find(allowed);
      if (next) {
        this.voiceQ.splice(this.voiceQ.indexOf(next), 1);
        this.lastVoiceAt = now;
        this.stats.spoken++;
        speak = { text: next.voice ?? next.text, key: next.key, kind: next.kind };
      }
    }
    return { visible: this.cur ? { ...this.cur } : null, speak };
  }

  /** Cierra el aviso visible (el usuario lo descartó). */
  dismiss(): void {
    this.cur = null;
  }

  clear(): void {
    this.visQ = [];
    this.voiceQ = [];
    this.cur = null;
    this.kills = [];
    this.fight = false;
  }
}

/** Muertes de campeones (de cualquiera) en los eventos de la Live API, con su hora de juego en segundos. */
export function killTimes(events: readonly GameEvent[]): number[] {
  return events.filter((e) => e.name === 'ChampionKill').map((e) => e.time);
}
