/** Límite inferior del intervalo de Wilson (95 %) de una proporción: penaliza las muestras chicas (3/3 vale menos que 300/500). */
export function wilsonLowerBound(wins: number, games: number, z = 1.96): number {
  if (games <= 0) return 0;
  const p = wins / games;
  const z2 = z * z;
  const denom = 1 + z2 / games;
  const centre = p + z2 / (2 * games);
  const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * games)) / games);
  return Math.max(0, (centre - margin) / denom);
}

export interface MetaStat {
  key: string;
  games: number;
  wins: number;
  winrate: number;
  /** Fracción de las partidas del campeón/rol/parche en que apareció. */
  pickrate: number;
  /** Límite inferior de Wilson: con esto se ordena. */
  wilson: number;
  /** Alcanza la muestra mínima. */
  reliable: boolean;
}

export function makeStat(
  key: string,
  games: number,
  wins: number,
  total: number,
  minSample: number,
): MetaStat {
  return {
    key,
    games,
    wins,
    winrate: games > 0 ? wins / games : 0,
    pickrate: total > 0 ? games / total : 0,
    wilson: wilsonLowerBound(wins, games),
    reliable: games >= minSample,
  };
}

/** Compara parches "16.9" < "16.10" numéricamente. */
export function comparePatches(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}
