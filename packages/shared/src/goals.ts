import { z } from 'zod';
import { count } from './plural';

/** Lo que se mide de cada partida analizada para los objetivos. */
export interface GoalGame {
  endedAt: number;
  csPerMin: number | null;
  deaths: number;
  deathsBefore15: number;
  deathsWithGold: number;
  /** 0–1: ítems completos que coincidieron con lo recomendado (`null` si no hubo). */
  adherence: number | null;
  controlWard: boolean;
}

export const GOAL_TYPES = [
  'cs_per_min',
  'deaths_per_game',
  'early_deaths',
  'gold_deaths',
  'build_adherence',
  'control_ward_rate',
] as const;
export type GoalType = (typeof GOAL_TYPES)[number];
export const GoalTypeSchema = z.enum(GOAL_TYPES);

interface Def {
  label: (target: number) => string;
  /** `min` = hay que llegar al menos; `max` = hay que quedar por debajo. */
  direction: 'min' | 'max';
  unit: string;
  /** Valor de la semana con las partidas jugadas (`null` si no hay datos para medirlo). */
  measure: (games: readonly GoalGame[]) => number | null;
  step: number;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r1 = (n: number) => Math.round(n * 10) / 10;

export const GOAL_DEFS: Record<GoalType, Def> = {
  cs_per_min: {
    label: (t) => `${t.toLocaleString('es-AR')} de CS/min en promedio`,
    direction: 'min',
    unit: 'CS/min',
    step: 0.5,
    measure: (g) => {
      const v = avg(g.flatMap((x) => (x.csPerMin === null ? [] : [x.csPerMin])));
      return v === null ? null : r1(v);
    },
  },
  deaths_per_game: {
    label: (t) =>
      `Morir menos de ${count(t, 'vez', 'veces', t.toLocaleString('es-AR'))} por partida`,
    direction: 'max',
    unit: 'muertes/partida',
    step: 0.5,
    measure: (g) => {
      const v = avg(g.map((x) => x.deaths));
      return v === null ? null : r1(v);
    },
  },
  early_deaths: {
    label: (t) =>
      `Morir como máximo ${count(t, 'vez', 'veces', t.toLocaleString('es-AR'))} antes del minuto 15 por partida`,
    direction: 'max',
    unit: 'muertes/partida',
    step: 0.5,
    measure: (g) => {
      const v = avg(g.map((x) => x.deathsBefore15));
      return v === null ? null : r1(v);
    },
  },
  gold_deaths: {
    label: (t) =>
      `Morir con +1,500 de oro sin gastar como máximo ${count(t, 'vez', 'veces')} en la semana`,
    direction: 'max',
    unit: 'muertes',
    step: 1,
    measure: (g) => (g.length ? g.reduce((a, x) => a + x.deathsWithGold, 0) : null),
  },
  build_adherence: {
    label: (t) => `Seguir la build recomendada en el ${t} % de tus ítems completos`,
    direction: 'min',
    unit: '%',
    step: 5,
    measure: (g) => {
      const v = avg(g.flatMap((x) => (x.adherence === null ? [] : [x.adherence * 100])));
      return v === null ? null : Math.round(v);
    },
  },
  control_ward_rate: {
    label: (t) => `Guardián de control en el ${t} % de las partidas`,
    direction: 'min',
    unit: '%',
    step: 5,
    measure: (g) =>
      g.length ? Math.round((g.filter((x) => x.controlWard).length / g.length) * 100) : null,
  },
};

/** Partidas mínimas en la semana para dar un objetivo por cumplido o fallado (antes, «en curso»). */
export const GOAL_MIN_GAMES = 3;

export interface GoalProgress {
  current: number | null;
  /** 0–1 (para la barra). */
  progress: number;
  games: number;
  /** `ok` = va cumpliendo, `risk` = hoy no llega, `pending` = pocas partidas todavía. */
  status: 'ok' | 'risk' | 'pending';
}

/** Cómo viene un objetivo con las partidas de la semana. */
export function evaluateGoal(
  type: GoalType,
  target: number,
  games: readonly GoalGame[],
): GoalProgress {
  const d = GOAL_DEFS[type];
  const current = d.measure(games);
  if (current === null) return { current, progress: 0, games: games.length, status: 'pending' };
  const progress =
    d.direction === 'min'
      ? Math.min(1, current / Math.max(target, 0.0001))
      : current <= target
        ? 1
        : Math.max(0, target / current);
  const meets = d.direction === 'min' ? current >= target : current <= target;
  return {
    current,
    progress: Math.round(progress * 100) / 100,
    games: games.length,
    status: games.length < GOAL_MIN_GAMES ? 'pending' : meets ? 'ok' : 'risk',
  };
}

/** Lunes 00:00 (hora local del servidor) de la semana de un instante, en ms. */
export function weekStart(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  const dow = (d.getDay() + 6) % 7; // lunes = 0
  d.setDate(d.getDate() - dow);
  return d.getTime();
}

export interface ProposedGoal {
  type: GoalType;
  target: number;
  /** Por qué se propone (el dato). */
  why: string;
}

/**
 * Hasta 3 objetivos medibles para la semana según lo más flojo de tus últimas partidas (post-partida) y la referencia de farmeo. Con pocas
 * partidas propone los básicos. Los objetivos son realistas: un paso chico sobre tu promedio, no la perfección.
 */
export function proposeGoals(
  history: readonly GoalGame[],
  o: { csRef?: number | null } = {},
): ProposedGoal[] {
  const last = history.slice(0, 10);
  const out: Array<ProposedGoal & { gap: number }> = [];
  const m = (t: GoalType) => GOAL_DEFS[t].measure(last);
  const cs = m('cs_per_min');
  if (cs !== null && o.csRef && cs < o.csRef) {
    const target = Math.min(r1(Math.ceil((cs + 0.5) * 2) / 2), o.csRef);
    out.push({
      type: 'cs_per_min',
      target,
      gap: (o.csRef - cs) / o.csRef,
      why: `Hoy vas en ${cs.toLocaleString('es-AR')} de CS/min (referencia ${r1(o.csRef).toLocaleString('es-AR')})`,
    });
  }
  const deaths = m('deaths_per_game');
  if (deaths !== null && deaths > 4) {
    const target = Math.max(3, Math.floor(deaths) - 1);
    out.push({
      type: 'deaths_per_game',
      target,
      gap: (deaths - target) / deaths,
      why: `Venís muriendo ${count(deaths, 'vez', 'veces', deaths.toLocaleString('es-AR'))} por partida`,
    });
  }
  const early = m('early_deaths');
  if (early !== null && early >= 1.5)
    out.push({
      type: 'early_deaths',
      target: 1,
      gap: early / 4,
      why: `Venís muriendo ${count(early, 'vez', 'veces', early.toLocaleString('es-AR'))} antes del minuto 15`,
    });
  const gd = last.reduce((a, g) => a + g.deathsWithGold, 0);
  if (last.length >= GOAL_MIN_GAMES && gd >= 2)
    out.push({
      type: 'gold_deaths',
      target: Math.max(1, Math.floor(gd / 2)),
      gap: gd / 6,
      why: `${count(gd, 'muerte', 'muertes')} con +1,500 de oro en tus últimas ${count(last.length, 'partida', 'partidas')}`,
    });
  const ad = m('build_adherence');
  if (ad !== null && ad < 70)
    out.push({
      type: 'build_adherence',
      target: Math.min(100, Math.round((ad + 15) / 5) * 5),
      gap: (70 - ad) / 70,
      why: `Seguís la build en el ${ad} % de tus ítems`,
    });
  const cw = m('control_ward_rate');
  if (cw !== null && cw < 70)
    out.push({
      type: 'control_ward_rate',
      target: 70,
      gap: (70 - cw) / 70,
      why: `Compraste Guardián de control en el ${cw} % de tus partidas`,
    });
  const picked = out
    .sort((a, b) => b.gap - a.gap)
    .slice(0, 3)
    .map(({ gap: _gap, ...g }) => g);
  if (picked.length > 0) return picked;
  // Sin datos suficientes: los básicos.
  return [
    { type: 'control_ward_rate', target: 70, why: 'Un buen hábito para empezar: más visión' },
    { type: 'deaths_per_game', target: 5, why: 'Una meta simple para jugar más seguro' },
  ];
}
