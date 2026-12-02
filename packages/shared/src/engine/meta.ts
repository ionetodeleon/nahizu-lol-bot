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
}

/** Enchufe de la meta. El motor funciona sin él; con él, los datos reales pesan sobre la heurística. */
export interface MetaProvider {
  itemStat(itemId: number, query: MetaQuery): MetaItemStat | undefined;
  /** Orden de los 3 primeros legendarios que más gana (de la meta). Sin muestra suficiente, `undefined`: se usa la plantilla del arquetipo. */
  coreBuild?(query: MetaQuery): MetaCoreBuild | undefined;
  /** Ítems iniciales más ganadores (de la meta). */
  startItems?(query: MetaQuery): number[] | undefined;
}
