import { z } from 'zod';
import { count } from './plural';

/** Lo que la app vio de la partida mientras se jugaba (todo sale de la Live API y del registro de recomendaciones; nada oculto). */
export const GameSample = z.object({
  t: z.number(),
  cs: z.number(),
  gold: z.number(),
  level: z.number().int(),
  kills: z.number().int(),
  deaths: z.number().int(),
  assists: z.number().int(),
});
export type GameSample = z.infer<typeof GameSample>;

export const GameRecord = z.object({
  gameKey: z.string(),
  championId: z.number().int().nullable(),
  championName: z.string(),
  role: z.string(),
  win: z.boolean().nullable(),
  durationSec: z.number(),
  samples: z.array(GameSample),
  /** Compras propias con el oro que había justo antes. */
  purchases: z.array(z.object({ t: z.number(), itemId: z.number().int(), gold: z.number() })),
  /** Muertes con el oro que tenía sin gastar. */
  deaths: z.array(z.object({ t: z.number(), gold: z.number() })),
  /** Mejor racha de asesinatos seguidos que hice (Live API `Multikill`): 2 doble … 5 pentakill. 0 = ninguna. */
  multikill: z.number().int().default(0),
  /** Tuve un Guardián de control en el inventario en algún momento de la partida. */
  controlWard: z.boolean().default(false),
  /** Lo que se recomendó (cada cambio), con su motivo. */
  recs: z.array(z.object({ at: z.number(), nextItem: z.number().int(), reason: z.string() })),
});
export type GameRecord = z.infer<typeof GameRecord>;

export const ERROR_TYPES = [
  'gold_death',
  'early_deaths',
  'late_buy',
  'low_cs',
  'off_build',
] as const;
export const ErrorType = z.enum(ERROR_TYPES);
export type ErrorType = z.infer<typeof ErrorType>;

/** Nombre corto de cada tipo de error (para el progreso entre partidas). */
export const ERROR_LABEL: Record<ErrorType, string> = {
  gold_death: 'Muertes con +1,500 de oro sin gastar',
  early_deaths: 'Muertes antes del minuto 15',
  late_buy: 'Compras tardías (oro parado)',
  low_cs: 'Partidas con farmeo bajo la referencia',
  off_build: 'Compras fuera de lo recomendado',
};
/** Consejo de foco por tipo ("Foco: gastá el oro antes de pelear"). */
export const ERROR_FOCUS: Record<ErrorType, string> = {
  gold_death: 'Gastá el oro antes de pelear: volvé a base antes de arriesgarte con +1,500 encima.',
  early_deaths: 'Jugá más seguro los primeros 15 minutos: una muerte temprana pesa mucho.',
  late_buy: 'Comprá apenas te alcance: el oro parado no te hace más fuerte.',
  low_cs: 'Concentrate en el farmeo: apuntá a la referencia de CS por minuto de tu liga.',
  off_build: 'Seguí la build recomendada salvo que la partida pida otra cosa.',
};

export const Finding = z.object({
  kind: z.enum(['good', 'bad']),
  type: ErrorType.nullable(),
  /** Minuto de la partida al que se refiere (null si es de toda la partida). */
  minute: z.number().int().nullable(),
  text: z.string(),
});
export type Finding = z.infer<typeof Finding>;

export const PostGameAnalysis = z.object({
  gameKey: z.string(),
  championName: z.string(),
  role: z.string(),
  win: z.boolean().nullable(),
  durationSec: z.number(),
  kda: z.object({ kills: z.number().int(), deaths: z.number().int(), assists: z.number().int() }),
  metrics: z.object({
    cs10: z.number().nullable(),
    cs10Ref: z.number().nullable(),
    csPerMin: z.number().nullable(),
    csPerMinRef: z.number().nullable(),
    refLabel: z.string().nullable(),
    deathsBefore15: z.number().int(),
    deathsWithGold: z.number().int(),
    lateBuys: z.number().int(),
    /** Compras completas que coinciden con lo recomendado en ese momento (0–1); null si no hubo. */
    adherence: z.number().nullable(),
  }),
  /** Máximo 3 puntos accionables, solo con hechos medidos. */
  points: z.array(Finding).max(3),
  good: z.array(Finding),
  bad: z.array(Finding),
  /** Modo aprendizaje: por qué convenía cada compra (y lo recomendado que no se compró). */
  learning: z.array(
    z.object({
      minute: z.number().int(),
      itemId: z.number().int(),
      bought: z.boolean(),
      text: z.string(),
    }),
  ),
  /** Para el gráfico: CS y oro por minuto contra la referencia. */
  series: z.array(
    z.object({
      minute: z.number(),
      cs: z.number(),
      csRef: z.number().nullable(),
      gold: z.number(),
    }),
  ),
  /** Mejor racha de asesinatos (2–5), para la tarjeta de fin de partida. */
  multikill: z.number().int().default(0),
  /** Compré un Guardián de control en la partida (objetivos semanales). */
  controlWard: z.boolean().default(false),
  errors: z.record(z.string(), z.number()).default({}),
  recommended: z.array(z.number().int()),
  built: z.array(z.number().int()),
});
export type PostGameAnalysis = z.infer<typeof PostGameAnalysis>;

export interface AnalyzeOptions {
  /** CS por minuto de referencia del rol (liga o aproximada). */
  ref?: { csPerMin: number; label: string } | null;
  itemName: (id: number) => string;
  /** Solo se consideran "compras completas" los ítems que devuelve true (legendarios y botas; no pociones ni componentes). */
  isCompleted: (id: number) => boolean;
}

const minute = (t: number) => Math.floor(t / 60);
const fmt = (n: number) => (Math.round(n * 10) / 10).toLocaleString('es-AR');
const GOLD_DEATH = 1500;
const IDLE_GOLD = 1300;
const IDLE_SEC = 90;

/**
 * Análisis post-partida: hechos medidos (CS contra la referencia, muertes con oro encima, compras tardías, qué tanto se siguió la build) y, para cada
 * compra, por qué convenía en ese momento según el motivo que registró el motor. Todo determinístico: no hay nada que inventar.
 */
export function analyzeGame(g: GameRecord, o: AnalyzeOptions): PostGameAnalysis {
  const last = g.samples.at(-1);
  const at = (t: number) => [...g.samples].reverse().find((s) => s.t <= t) ?? g.samples[0];
  const durMin = Math.max(1, (last?.t ?? g.durationSec) / 60);
  const ref = o.ref ?? null;
  const cs10s = g.samples.find((s) => s.t >= 600) ?? null;
  const cs10 = cs10s ? Math.round(cs10s.cs) : null;
  const csPerMin = last ? Math.round((last.cs / durMin) * 10) / 10 : null;
  const cs10Ref = ref ? Math.round(ref.csPerMin * 10 * 0.95) : null; // aproximación: el farmeo arranca un poco más lento

  const deathsBefore15 = g.deaths.filter((d) => d.t < 900).length;
  const goldDeaths = g.deaths.filter((d) => d.gold >= GOLD_DEATH);

  // Oro parado: tramos seguidos con mucho oro sin comprar.
  const idle: number[] = [];
  let runStart: number | null = null;
  for (const s of g.samples) {
    const spent = g.purchases.some((p) => p.t > (runStart ?? s.t) && p.t <= s.t);
    if (s.gold >= IDLE_GOLD && !spent) {
      runStart ??= s.t;
      if (s.t - runStart >= IDLE_SEC && idle.at(-1) !== runStart) idle.push(runStart);
    } else runStart = null;
  }

  // Compras completas contra lo recomendado en ese momento.
  const completed = g.purchases.filter((p) => o.isCompleted(p.itemId));
  const recAt = (t: number) => [...g.recs].reverse().find((r) => r.at <= t + 5);
  const matched = completed.filter((p) => {
    const r = recAt(p.t);
    return r && r.nextItem === p.itemId;
  });
  const adherence =
    completed.length > 0 ? Math.round((matched.length / completed.length) * 100) / 100 : null;
  const deviations = completed.filter((p) => !matched.includes(p));

  const good: Finding[] = [];
  const bad: Finding[] = [];
  const add = (f: Finding) => (f.kind === 'good' ? good : bad).push(f);

  for (const d of goldDeaths.slice(0, 2))
    add({
      kind: 'bad',
      type: 'gold_death',
      minute: minute(d.t),
      text: `Min ${minute(d.t)}: moriste con ${Math.round(d.gold).toLocaleString('es-AR')} de oro sin gastar. Volvé a base antes de pelear con tanto encima.`,
    });
  if (deathsBefore15 >= 3)
    add({
      kind: 'bad',
      type: 'early_deaths',
      minute: minute(g.deaths[2]!.t),
      text: `Moriste ${count(deathsBefore15, 'vez', 'veces')} antes del minuto 15: una ventaja temprana del rival se hace difícil de remontar.`,
    });
  else if (deathsBefore15 === 0 && durMin >= 15)
    add({
      kind: 'good',
      type: null,
      minute: 15,
      text: 'Ninguna muerte antes del minuto 15: línea muy sólida.',
    });
  for (const t of idle.slice(0, 2))
    add({
      kind: 'bad',
      type: 'late_buy',
      minute: minute(t),
      text: `Min ${minute(t)}: tuviste más de ${IDLE_GOLD.toLocaleString('es-AR')} de oro parado por más de ${IDLE_SEC} s sin comprar.`,
    });
  if (csPerMin !== null && ref) {
    if (csPerMin < ref.csPerMin * 0.85)
      add({
        kind: 'bad',
        type: 'low_cs',
        minute: null,
        text: `Farmeaste ${fmt(csPerMin)} CS/min contra ${fmt(ref.csPerMin)} de la referencia (${ref.label}).`,
      });
    else if (csPerMin >= ref.csPerMin * 0.98)
      add({
        kind: 'good',
        type: null,
        minute: null,
        text: `Buen farmeo: ${fmt(csPerMin)} CS/min contra ${fmt(ref.csPerMin)} de la referencia (${ref.label}).`,
      });
  }
  if (cs10 !== null && cs10Ref !== null && cs10 >= cs10Ref)
    add({
      kind: 'good',
      type: null,
      minute: 10,
      text: `Min 10: ${cs10} CS, por encima de lo esperado (${cs10Ref}).`,
    });
  for (const p of deviations.slice(0, 2)) {
    const r = recAt(p.t);
    if (r)
      add({
        kind: 'bad',
        type: 'off_build',
        minute: minute(p.t),
        text: `Min ${minute(p.t)}: compraste ${o.itemName(p.itemId)} y la recomendación era ${o.itemName(r.nextItem)}.`,
      });
  }
  if (adherence !== null && adherence >= 0.7)
    add({
      kind: 'good',
      type: null,
      minute: null,
      text: `Seguiste la build: ${Math.round(adherence * 100)} % de tus ítems completos eran los recomendados.`,
    });
  if (g.win === true && g.deaths.length <= 3 && last)
    add({
      kind: 'good',
      type: null,
      minute: null,
      text: `Ganaste con solo ${g.deaths.length} ${g.deaths.length === 1 ? 'muerte' : 'muertes'}.`,
    });

  // Modo aprendizaje: por qué cada compra completa, y lo recomendado que no se compró.
  const learning: PostGameAnalysis['learning'] = [];
  for (const p of completed) {
    const r = recAt(p.t);
    const m = minute(p.t);
    learning.push({
      minute: m,
      itemId: p.itemId,
      bought: true,
      text:
        r && r.nextItem === p.itemId
          ? `Min ${m} · ${o.itemName(p.itemId)}: ${r.reason}`
          : r
            ? `Min ${m} · ${o.itemName(p.itemId)}: no era lo recomendado; la app proponía ${o.itemName(r.nextItem)} porque ${lowerFirst(r.reason)}`
            : `Min ${m} · ${o.itemName(p.itemId)}: sin recomendación registrada en ese momento.`,
    });
  }
  const builtIds = new Set(g.purchases.map((p) => p.itemId));
  for (const r of g.recs) {
    if (builtIds.has(r.nextItem) || !o.isCompleted(r.nextItem)) continue;
    if (learning.some((l) => l.itemId === r.nextItem)) continue;
    learning.push({
      minute: minute(r.at),
      itemId: r.nextItem,
      bought: false,
      text: `Min ${minute(r.at)} · ${o.itemName(r.nextItem)} (no lo compraste): ${r.reason}`,
    });
  }
  learning.sort((a, b) => a.minute - b.minute);

  const errors: Record<string, number> = {
    gold_death: goldDeaths.length,
    early_deaths: deathsBefore15 >= 3 ? deathsBefore15 : 0,
    late_buy: idle.length,
    low_cs: csPerMin !== null && ref && csPerMin < ref.csPerMin * 0.85 ? 1 : 0,
    off_build: deviations.length,
  };
  const ORDER: Array<ErrorType | null> = [
    'gold_death',
    'early_deaths',
    'late_buy',
    'low_cs',
    'off_build',
  ];
  const worst = ORDER.flatMap((t) => bad.filter((b) => b.type === t).slice(0, 1));
  const points = [...worst, ...bad.filter((b) => !worst.includes(b)), ...good].slice(0, 3);

  // Serie por minuto (CS y oro) contra la referencia de CS.
  const series: PostGameAnalysis['series'] = [];
  for (let m = 0; m <= Math.floor(durMin); m += Math.max(1, Math.round(durMin / 20))) {
    const s = at(m * 60);
    if (s)
      series.push({
        minute: m,
        cs: Math.round(s.cs),
        csRef: ref ? Math.round(ref.csPerMin * m * (m < 10 ? 0.95 : 1)) : null,
        gold: Math.round(s.gold),
      });
  }

  return {
    gameKey: g.gameKey,
    championName: g.championName,
    role: g.role,
    win: g.win,
    durationSec: g.durationSec,
    kda: { kills: last?.kills ?? 0, deaths: last?.deaths ?? 0, assists: last?.assists ?? 0 },
    metrics: {
      cs10,
      cs10Ref,
      csPerMin,
      csPerMinRef: ref ? Math.round(ref.csPerMin * 10) / 10 : null,
      refLabel: ref?.label ?? null,
      deathsBefore15,
      deathsWithGold: goldDeaths.length,
      lateBuys: idle.length,
      adherence,
    },
    points,
    good,
    bad,
    learning,
    series,
    multikill: g.multikill,
    controlWard: g.controlWard,
    errors,
    recommended: [...new Set(g.recs.map((r) => r.nextItem))],
    built: completed.map((p) => p.itemId),
  };
}

const lowerFirst = (s: string) => (s ? s[0]!.toLowerCase() + s.slice(1) : s);

export interface ProgressLine {
  type: ErrorType;
  label: string;
  /** Total en la primera mitad y en la segunda mitad de la ventana. */
  before: number;
  after: number;
  text: string;
}

/** Progreso entre partidas: para cada tipo de error, cómo evolucionó en las últimas N (más viejas primero). */
export function progressLines(
  history: ReadonlyArray<Record<string, number>>,
  n = 5,
): ProgressLine[] {
  const w = history.slice(-n);
  if (w.length < 2) return [];
  const half = Math.floor(w.length / 2);
  const out: ProgressLine[] = [];
  for (const type of ERROR_TYPES) {
    const sum = (xs: ReadonlyArray<Record<string, number>>) =>
      xs.reduce((a, e) => a + (e[type] ?? 0), 0);
    const before = sum(w.slice(0, half));
    const after = sum(w.slice(w.length - half));
    if (before === 0 && after === 0) continue;
    const verb = after < before ? 'mejoró' : after > before ? 'empeoró' : 'igual';
    out.push({
      type,
      label: ERROR_LABEL[type],
      before,
      after,
      text: `${ERROR_LABEL[type]}: ${before} → ${after} en las últimas ${count(w.length, 'partida', 'partidas')} (${verb})`,
    });
  }
  return out;
}

/** El error que más se repite (en al menos 2 de las últimas 5 partidas), como foco para la próxima partida. */
export function focusFrom(
  history: ReadonlyArray<Record<string, number>>,
  n = 5,
): { type: ErrorType; text: string } | null {
  const w = history.slice(-n);
  let best: { type: ErrorType; games: number; total: number } | null = null;
  for (const type of ERROR_TYPES) {
    const games = w.filter((e) => (e[type] ?? 0) > 0).length;
    const total = w.reduce((a, e) => a + (e[type] ?? 0), 0);
    if (games >= 2 && (!best || games > best.games || (games === best.games && total > best.total)))
      best = { type, games, total };
  }
  return best ? { type: best.type, text: ERROR_FOCUS[best.type] } : null;
}
