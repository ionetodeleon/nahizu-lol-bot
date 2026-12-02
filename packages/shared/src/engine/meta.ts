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

/** Enchufe de la meta. El motor funciona sin él; con él, los datos reales pesan sobre la heurística. */
export interface MetaProvider {
  itemStat(itemId: number, query: MetaQuery): MetaItemStat | undefined;
}
