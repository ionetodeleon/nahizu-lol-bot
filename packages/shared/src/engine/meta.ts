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
  steps?: Array<{ id: number; games: number; winrate: number }>;
}

/** Botas más jugadas y ganadoras de la meta para el campeón/rol. */
export interface MetaBoots {
  id: number;
  games: number;
  winrate: number;
  reliable: boolean;
}

/** Ítem que la meta muestra en el inventario final (candidatos a situacionales, ítems 4 a 6). */
export interface MetaPoolItem {
  id: number;
  games: number;
  winrate: number;
  /** Fracción de las partidas del campeón/rol en que terminó con el ítem. */
  pickrate: number;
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
  /** Muestra mínima de la meta: por debajo, un dato es "preliminar". */
  minSample?: number;
}
