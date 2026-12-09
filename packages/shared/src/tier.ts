import { wilsonLower } from './engine/meta';

export type TierLetter = 'S+' | 'S' | 'A' | 'B' | 'C';
export const TIER_LETTERS: readonly TierLetter[] = ['S+', 'S', 'A', 'B', 'C'];

export interface TierInput {
  key: string;
  games: number;
  wins: number;
  /** Parte de las partidas del rol (pick rate). */
  pickRate: number;
  /** `null` si la meta todavía no juntó bans (los datos viejos no los traían). */
  banRate: number | null;
}

/** Peso de cada señal. Con ban rate: win rate 50 %, pick rate 30 %, ban rate 20 %. Sin ban rate: 65 % / 35 %. */
export const TIER_WEIGHTS = {
  withBans: { win: 0.5, pick: 0.3, ban: 0.2 },
  noBans: { win: 0.65, pick: 0.35, ban: 0 },
} as const;

/** Cortes por percentil del puntaje: 5 % S+, 15 % S, 25 % A, 30 % B, el resto C. */
export const TIER_CUTS: ReadonlyArray<[TierLetter, number]> = [
  ['S+', 0.05],
  ['S', 0.2],
  ['A', 0.45],
  ['B', 0.75],
];

/** Mínimo de campeones en la lista para repartir letras. */
export const MIN_FOR_TIERS = 10;

const norm = (v: number, lo: number, hi: number) => (hi > lo ? (v - lo) / (hi - lo) : 0.5);

/**
 * Letra de tier de cada campeón de una lista (un rol y un perfil). El win rate va ajustado por muestra (límite inferior de Wilson), así un 58 % en
 * 30 partidas no le gana a un 54 % en 3000. Cada señal se normaliza entre los campeones de la lista y el puntaje se reparte por percentil: la letra
 * dice «dónde está respecto del resto», no un valor absoluto. Devuelve el puntaje (0–1) y si se usó el ban rate.
 */
export function tierLetters(rows: ReadonlyArray<TierInput>): {
  tiers: Map<string, { letter: TierLetter; score: number }>;
  usedBans: boolean;
} {
  // Con pocos campeones los percentiles no dicen nada: sin letras.
  if (rows.length < MIN_FOR_TIERS) return { tiers: new Map(), usedBans: false };
  const usedBans = rows.length > 0 && rows.every((r) => r.banRate !== null);
  const w = usedBans ? TIER_WEIGHTS.withBans : TIER_WEIGHTS.noBans;
  const wr = rows.map((r) => wilsonLower(r.wins, r.games));
  const pk = rows.map((r) => r.pickRate);
  const bn = rows.map((r) => r.banRate ?? 0);
  const range = (a: number[]) => [Math.min(...a), Math.max(...a)] as const;
  const [wl, wh] = range(wr);
  const [pl, ph] = range(pk);
  const [bl, bh] = range(bn);
  const scored = rows.map((r, i) => ({
    key: r.key,
    games: r.games,
    score:
      w.win * norm(wr[i]!, wl, wh) + w.pick * norm(pk[i]!, pl, ph) + w.ban * norm(bn[i]!, bl, bh),
  }));
  const order = [...scored].sort(
    (a, b) => b.score - a.score || b.games - a.games || a.key.localeCompare(b.key),
  );
  const tiers = new Map<string, { letter: TierLetter; score: number }>();
  order.forEach((r, i) => {
    const pct = (i + 0.5) / order.length;
    const letter = TIER_CUTS.find(([, cut]) => pct <= cut)?.[0] ?? 'C';
    tiers.set(r.key, { letter, score: r.score });
  });
  return { tiers, usedBans };
}
