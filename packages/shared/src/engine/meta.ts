import type { ThreatTag } from '../recommendation';

/** Estadística de un ítem para un campeón/rol/parche (la proveerá la fase 5, "Meta data"). */
export interface MetaItemStat {
  winrate: number;
  games: number;
  /** Alcanza la muestra mínima. Si es `false` el motor la ignora. */
  reliable: boolean;
  /** Winrate base del ítem sin condicionar por la composición rival (para medir el efecto). */
  baseWinrate?: number;
}

export interface MetaQuery {
  championKey: number;
  position: string;
  /** Rasgos de la composición enemiga (AP pesado, tanques…). */
  tags: readonly ThreatTag[];
}

/** Core de la meta: los 3 primeros legendarios más ganadores (en orden de compra) para el campeón y rol. */
export interface MetaCoreBuild {
  /** Ids en orden de compra (1 a 3). */
  ids: number[];
  games: number;
  winrate: number;
  reliable: boolean;
  /** Cada paso con su muestra (el segundo y el tercero suelen tener menos partidas que el primero). */
  steps?: Array<{ id: number; games: number; winrate: number; share?: number | null }>;
}

/** Botas más jugadas y ganadoras de la meta para el campeón/rol. */
export interface MetaBoots {
  id: number;
  games: number;
  winrate: number;
  reliable: boolean;
  /** De dónde sale: `own` = partidas de este campeón con botas detectadas; `high_elo` = el perfil High elo (cuando las propias no alcanzan). */
  source?: 'own' | 'high_elo';
}

/** Ítem que la meta muestra en el inventario final (candidatos a situacionales, ítems 4 a 6). */
export interface MetaPoolItem {
  id: number;
  games: number;
  winrate: number;
  /** Fracción de las partidas del campeón/rol en que terminó con el ítem. */
  pickrate: number;
}

/** Opción de una ranura (4 a 6) según la meta: cuántas partidas la completaron en ESA ranura y con qué winrate (según la composición enemiga si hay muestra). */
export interface MetaSlotOption {
  id: number;
  games: number;
  winrate: number;
  /** Fracción de las partidas de esa ranura que eligieron este ítem. */
  share: number;
  /** `games` alcanza la muestra mínima. */
  reliable: boolean;
}

/** Límite inferior de Wilson (95 %): ordena opciones con muestras distintas sin que una de 3 partidas al 100 % le gane a una de 400 al 60 %. */
export function wilsonLower(wins: number, games: number, z = 1.96): number {
  if (games <= 0) return 0;
  const p = wins / games;
  const d = 1 + (z * z) / games;
  const c = p + (z * z) / (2 * games);
  const m = z * Math.sqrt((p * (1 - p)) / games + (z * z) / (4 * games * games));
  return (c - m) / d;
}

/** Enchufe de la meta. El motor funciona sin él; con él, los datos reales pesan sobre la heurística. */
export interface MetaProvider {
  itemStat(itemId: number, query: MetaQuery): MetaItemStat | undefined;
  /** Orden de los 3 primeros legendarios que más gana (de la meta). Sin muestra suficiente, `undefined`: se usa la plantilla del arquetipo. */
  coreBuild?(query: MetaQuery): MetaCoreBuild | undefined;
  /** Ítems iniciales más ganadores (de la meta). */
  startItems?(query: MetaQuery): number[] | undefined;
  /** Botas por defecto de la meta (la más jugada y ganadora con muestra suficiente). */
  bootsDefault?(query: MetaQuery): MetaBoots | undefined;
  /** Ítems finales de la meta (sin condicionar), para armar los situacionales con lo que realmente se construye en ese campeón. */
  situationalPool?(query: MetaQuery): MetaPoolItem[] | undefined;
  /** Opciones de la ranura `slot` (4, 5 o 6) según la meta, con su `n` y winrate. `undefined` si no hay datos por ranura (se usa el pool de ítems finales). */
  slotOptions?(slot: number, query: MetaQuery): MetaSlotOption[] | undefined;
  /** Orden de maxeo y inicio de habilidades de la meta (con muestra suficiente). */
  skillPlan?(): { order: string; start: string; games: number } | undefined;
  /** Muestra mínima de la meta: por debajo, un dato es "preliminar". */
  minSample?: number;
}
