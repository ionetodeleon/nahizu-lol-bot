import { z } from 'zod';

/**
 * Aumentos de Arena y ARAM Caos: catálogo (nombre, rareza), estadísticas por campeón de la meta y ordenamiento/tier list.
 * Todo puro: lo que se muestra sale de datos visibles y de la meta agregada; la app solo RECOMIENDA, nunca elige por el usuario.
 */

export const AugmentRarity = z.enum(['silver', 'gold', 'prismatic']);
export type AugmentRarity = z.infer<typeof AugmentRarity>;

export const RARITY_NAME: Record<AugmentRarity, string> = {
  silver: 'Plata',
  gold: 'Oro',
  prismatic: 'Prismático',
};

export const AugmentInfo = z.object({
  id: z.number().int(),
  name: z.string(),
  description: z.string().default(''),
  rarity: AugmentRarity.default('silver'),
  icon: z.string().optional(),
});
export type AugmentInfo = z.infer<typeof AugmentInfo>;

/** Lo que guarda la meta de un aumento para un campeón. */
export interface AugmentStat {
  id: number;
  games: number;
  wins: number;
}

/**
 * Política de Riot para LoL (Developer API Policy → "Unapproved Use Cases"): los productos no pueden mostrar winrates de aumentos
 * ni de ítems del modo Arena. Por eso la app NO los muestra (ni el tier ni el «Recomendado», que salen de ese winrate): solo
 * el nombre, la rareza, la descripción y cuánto se elige. Los datos siguen calculándose en el servidor.
 */
export const SHOW_AUGMENT_WINRATES = false;

export type AugmentTier = 'S' | 'A' | 'B' | 'C';

export interface AugmentRow {
  id: number;
  name: string;
  rarity: AugmentRarity;
  description: string;
  /** Ícono de Community Dragon (si el catálogo lo trae). */
  icon?: string | undefined;
  games: number;
  wins: number;
  /** Winrate (en Arena: partidas en el top 4). */
  winrate: number;
  /** Partidas con el aumento ÷ partidas del campeón. */
  pickrate: number;
  tier: AugmentTier;
  /** Muestra chica: se muestra con «*» y nunca se marca como recomendado por sí solo. */
  preliminary: boolean;
  recommended: boolean;
}

/** Cuánto pesa el promedio del campeón al suavizar el winrate de un aumento con pocas partidas. */
const SHRINK = 20;
const TIER_STEP = { S: 0.04, A: 0.015, B: -0.015 } as const;

/** Tier según el winrate suavizado hacia el promedio del campeón: S ≥ +4 pts, A ≥ +1,5, B ≥ −1,5, C el resto. */
export function augmentTier(wins: number, games: number, baseline: number): AugmentTier {
  const adj = (wins + baseline * SHRINK) / (games + SHRINK);
  const d = adj - baseline;
  if (d >= TIER_STEP.S) return 'S';
  if (d >= TIER_STEP.A) return 'A';
  if (d >= TIER_STEP.B) return 'B';
  return 'C';
}

/** Con muestra chica nunca se llega a S ni A: como mucho B. */
const capTier = (t: AugmentTier): AugmentTier => (t === 'S' || t === 'A' ? 'B' : t);

export interface BuildRowsOptions {
  /** Partidas del campeón en el modo (denominador del pickrate y base del winrate). */
  total: number;
  /** Winrate promedio del campeón (o del modo si no hay muestra del campeón). */
  baseline: number;
  /** Mínimo de partidas para no ser «preliminar». */
  minSample: number;
}

const unknownAugment = (id: number): AugmentInfo => ({
  id,
  name: `Aumento ${id}`,
  description: '',
  rarity: 'silver',
});

/** Filas de aumentos ordenadas de mejor a peor (winrate suavizado; los de muestra chica al final). */
export function buildAugmentRows(
  stats: readonly AugmentStat[],
  catalog: ReadonlyMap<number, AugmentInfo>,
  o: BuildRowsOptions,
): AugmentRow[] {
  const rows = stats.map((s): AugmentRow => {
    const info = catalog.get(s.id) ?? unknownAugment(s.id);
    return {
      id: s.id,
      name: info.name,
      rarity: info.rarity,
      description: info.description,
      ...(info.icon ? { icon: info.icon } : {}),
      games: s.games,
      wins: s.wins,
      winrate: s.games > 0 ? s.wins / s.games : 0,
      pickrate: o.total > 0 ? s.games / o.total : 0,
      tier:
        s.games < o.minSample
          ? capTier(augmentTier(s.wins, s.games, o.baseline))
          : augmentTier(s.wins, s.games, o.baseline),
      preliminary: s.games < o.minSample,
      recommended: false,
    };
  });
  const adj = (r: AugmentRow) => (r.wins + o.baseline * SHRINK) / (r.games + SHRINK);
  rows.sort(
    (a, b) =>
      Number(a.preliminary) - Number(b.preliminary) ||
      adj(b) - adj(a) ||
      b.games - a.games ||
      a.id - b.id,
  );
  return rows;
}

/** Sin acentos y en minúsculas, para el buscador. */
export const fold = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Busca por nombre (sin acentos ni mayúsculas, cada palabra tiene que aparecer). Vacío = todos. */
export function searchAugments<T extends { name: string }>(rows: readonly T[], query: string): T[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...rows];
  return rows.filter((r) => {
    const n = fold(r.name);
    return words.every((w) => n.includes(w));
  });
}

export interface OfferedRanking {
  /** Opciones ofrecidas, de la mejor a la peor, con la recomendada marcada. */
  options: AugmentRow[];
  /** Ids ofrecidos sin datos del campeón (se muestran igual, sin tier). */
  unknown: number[];
}

/**
 * Ordena las opciones de una ronda con su winrate y n; marca UNA como recomendada: la mejor con muestra suficiente y tier A o S
 * (si ninguna lo es, no se recomienda ninguna: mejor decirlo que inventar una preferencia).
 */
export function rankOffered(
  offered: readonly number[],
  rows: readonly AugmentRow[],
): OfferedRanking {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const known = offered.flatMap((id) => {
    const r = byId.get(id);
    return r ? [{ ...r, recommended: false }] : [];
  });
  const order = new Map(rows.map((r, i) => [r.id, i]));
  known.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  const best = known.find((r) => !r.preliminary && (r.tier === 'S' || r.tier === 'A'));
  if (best) best.recommended = true;
  return { options: known, unknown: offered.filter((id) => !byId.has(id)) };
}

/** Qué aumentos de la lista ya elegiste (por id), en el orden de la lista. */
export const chosenRows = (
  chosen: readonly number[],
  rows: readonly AugmentRow[],
): AugmentRow[] => {
  const set = new Set(chosen);
  return rows.filter((r) => set.has(r.id));
};

/** Respuesta de `GET /api/augments`. */
export interface AugmentsAdvice {
  profile: 'mayhem' | 'arena';
  patch: string;
  championId: number;
  /** `champion` = datos de este campeón; `mode` = tier list general del modo (sin muestra del campeón); `none` = sin datos. */
  source: 'champion' | 'mode' | 'none';
  /** Partidas del campeón (o del modo si `source = mode`). */
  games: number;
  baseline: number;
  rows: AugmentRow[];
  notice: string | null;
  /** Arena: ítems más usados (id, partidas, winrate) y compañeros de dúo (id de campeón). */
  items: Array<{ id: number; games: number; wins: number; winrate: number }>;
  partners: Array<{ championId: number; games: number; wins: number; winrate: number }>;
}

export const NO_CHAMPION_AUGMENTS_NOTICE =
  'Sin partidas de este campeón en el modo: te muestro la tier list general de aumentos.';

function idsFrom(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  const out: number[] = [];
  for (const x of v) {
    const id =
      typeof x === 'number'
        ? x
        : x && typeof x === 'object'
          ? ((x as Record<string, unknown>).id ??
            (x as Record<string, unknown>).ID ??
            (x as Record<string, unknown>).augmentId ??
            (x as Record<string, unknown>).augmentID)
          : undefined;
    if (typeof id === 'number' && Number.isInteger(id) && id > 0) out.push(id);
  }
  return [...new Set(out)];
}

/**
 * Lee los aumentos del jugador activo de la respuesta CRUDA de la Live API, si los trae. La Live API pública no documenta aumentos: esta lectura es
 * defensiva (busca claves `*augment*` en `activePlayer`: `augments`/`playerAugments`/`chosenAugments` y `offeredAugments`/`augmentChoices`/`augmentOptions`)
 * y devuelve `undefined` si no hay ninguna, para que la UI caiga a la tier list. Nunca inventa ni infiere.
 */
export function readLiveAugments(
  activePlayer: unknown,
): { chosen: number[]; offered: number[] } | undefined {
  if (!activePlayer || typeof activePlayer !== 'object') return undefined;
  const chosen: number[] = [];
  const offered: number[] = [];
  let seen = false;
  for (const [k, v] of Object.entries(activePlayer as Record<string, unknown>)) {
    if (!/augment/i.test(k)) continue;
    seen = true;
    (/offer|choice|option|available|selection/i.test(k) ? offered : chosen).push(...idsFrom(v));
  }
  return seen ? { chosen: [...new Set(chosen)], offered: [...new Set(offered)] } : undefined;
}
