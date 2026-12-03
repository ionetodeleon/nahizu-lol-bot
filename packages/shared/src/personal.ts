import { z } from 'zod';
import { count } from './plural';

/** Parámetros de la build personal (a un solo lugar para ajustarlos). */
export const PERSONAL = {
  /** Partidas mínimas con una opción para decir algo de ella. */
  minGames: 10,
  /** Diferencia mínima (puntos de winrate, 0–1) contra el promedio de la meta para mostrar «Para vos». */
  minDiff: 0.05,
  /** Peso de cada parche más viejo respecto del anterior (el más nuevo pesa 1). */
  decay: 0.8,
  /** Partidas que se bajan por defecto. */
  defaultMatches: 200,
} as const;

export interface PatchRate {
  patch: string;
  games: number;
  wins: number;
}

/**
 * Winrate PONDERADO por recencia (el parche más nuevo pesa 1, el anterior 0,8, el otro 0,64…) y partidas reales sumadas. `newestFirst` ya viene
 * ordenado del más nuevo al más viejo.
 */
export function weightedRate(newestFirst: readonly PatchRate[]): {
  games: number;
  winrate: number | null;
} {
  let games = 0;
  let wg = 0;
  let ww = 0;
  newestFirst.forEach((r, k) => {
    const w = PERSONAL.decay ** k;
    games += r.games;
    wg += w * r.games;
    ww += w * r.wins;
  });
  return { games, winrate: wg > 0 ? ww / wg : null };
}

export const PersonalBadge = z.object({
  kind: z.enum(['rune', 'spells', 'item', 'boots']),
  /** Id de lo que se muestra (runa clave, par de hechizos «4,14», ítem). */
  key: z.string(),
  /** «A vos con Yone te va 8 % mejor con Ritmo Letal (23 partidas)». */
  text: z.string(),
  /** Tu winrate (ponderado), el de la meta con lo mismo y la diferencia. */
  mine: z.number(),
  meta: z.number(),
  diff: z.number(),
  games: z.number().int(),
});
export type PersonalBadge = z.infer<typeof PersonalBadge>;

/**
 * «Para vos»: solo si hay muestra propia suficiente (≥ 10 partidas) y tu winrate supera claramente (≥ 5 puntos) al promedio de la meta con
 * la MISMA opción. Una muestra chica nunca pisa al meta: sin cumplirse las dos condiciones, no hay insignia.
 */
export function personalBadge(o: {
  kind: PersonalBadge['kind'];
  key: string;
  champion: string;
  label: string;
  mine: { games: number; winrate: number | null };
  meta: { games: number; winrate: number } | null;
}): PersonalBadge | null {
  if (!o.meta || o.meta.games < PERSONAL.minGames) return null;
  if (o.mine.games < PERSONAL.minGames || o.mine.winrate === null) return null;
  const diff = o.mine.winrate - o.meta.winrate;
  if (diff < PERSONAL.minDiff) return null;
  const pts = Math.round(diff * 100);
  return {
    kind: o.kind,
    key: o.key,
    text: `A vos con ${o.champion} te va ${pts} % mejor con ${o.label} (${count(o.mine.games, 'partida', 'partidas')})`,
    mine: Math.round(o.mine.winrate * 1000) / 1000,
    meta: Math.round(o.meta.winrate * 1000) / 1000,
    diff: Math.round(diff * 1000) / 1000,
    games: o.mine.games,
  };
}
