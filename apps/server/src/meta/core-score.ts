import { wilsonLowerBound } from './stats';

/** Peso de la popularidad en el puntaje del core (el del win rate es `1 − peso`). Configurable por llamada. */
export const DEFAULT_CORE_POPULARITY_WEIGHT = 0.5;

export interface CoreCandidate {
  id: number;
  games: number;
  wins: number;
}
export interface ScoredCandidate extends CoreCandidate {
  /** Proporción de compras en el paso (`games / compras totales del paso`), 0–1. */
  share: number;
  /** Win rate ajustado por n (límite inferior de Wilson al 95 %), 0–1. */
  wilson: number;
  /** Puntaje final 0–1: `peso · popularidad normalizada + (1 − peso) · win rate normalizado`. */
  score: number;
}

/** Min-max entre los candidatos; si todos valen lo mismo (o hay uno solo) no discrimina y vale 1. */
function normalize(values: number[]): number[] {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  return values.map((v) => (hi === lo ? 1 : (v - lo) / (hi - lo)));
}

/**
 * Puntaje de los legendarios candidatos de un paso del core:
 *
 *   puntaje = w · norm(proporción de compras) + (1 − w) · norm(Wilson del win rate)
 *
 * - proporción de compras = partidas con ese ítem en el paso / partidas que llegaron a ese paso;
 * - Wilson = límite inferior (95 %) del win rate: ya castiga las muestras chicas;
 * - `norm` = min-max entre los candidatos (el peor candidato de cada factor vale 0 y el mejor 1);
 * - `w` = `popularityWeight` (0,5 por defecto: mitad popularidad, mitad win rate).
 * El muestreo chico se descarta ANTES (piso de partidas/porcentaje) y no entra en el puntaje.
 * Orden: mayor puntaje; ante empate, más partidas; después, menor id (determinista).
 */
export function scoreCoreCandidates(
  candidates: CoreCandidate[],
  stepTotal: number,
  popularityWeight = DEFAULT_CORE_POPULARITY_WEIGHT,
): ScoredCandidate[] {
  if (candidates.length === 0) return [];
  const w = Math.min(1, Math.max(0, popularityWeight));
  const shares = candidates.map((c) => (stepTotal > 0 ? c.games / stepTotal : 0));
  const wilsons = candidates.map((c) => wilsonLowerBound(c.wins, c.games));
  const ns = normalize(shares);
  const nw = normalize(wilsons);
  return candidates
    .map((c, i) => ({
      ...c,
      share: shares[i]!,
      wilson: wilsons[i]!,
      score: w * ns[i]! + (1 - w) * nw[i]!,
    }))
    .sort((a, b) => b.score - a.score || b.games - a.games || a.id - b.id);
}
