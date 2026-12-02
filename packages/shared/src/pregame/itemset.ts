/** Nombre del item set y de la página de runas que crea la app (así se reconocen y reemplazan sin tocar los del usuario). */
export const APP_PREFIX = 'Nahizu Sensei';
export const appName = (championName: string) => `${APP_PREFIX} – ${championName}`;

export interface ItemSetBlock {
  type: string;
  items: Array<{ id: string; count: number }>;
}

export interface LcuItemSet {
  uid: string;
  title: string;
  type: 'custom';
  map: 'any';
  mode: 'any';
  sortrank: number;
  startedFrom: 'blank';
  associatedChampions: number[];
  associatedMaps: number[];
  blocks: ItemSetBlock[];
}

export interface BuildBlocks {
  name: string;
  itemIds: number[];
}

/** Arma el item set de la app (bloques: iniciales, core, botas, situacionales) para verlo en la tienda del juego. */
export function buildItemSet(
  championId: number,
  championName: string,
  blocks: readonly BuildBlocks[],
): LcuItemSet {
  return {
    uid: `nahizu-sensei-${championId}`,
    title: appName(championName),
    type: 'custom',
    map: 'any',
    mode: 'any',
    sortrank: 0,
    startedFrom: 'blank',
    associatedChampions: [championId],
    associatedMaps: [11],
    blocks: blocks
      .filter((b) => b.itemIds.length > 0)
      .map((b) => ({
        type: b.name,
        items: dedupe(b.itemIds).map((id) => ({ id: String(id), count: 1 })),
      })),
  };
}

const dedupe = (ids: readonly number[]) => [...new Set(ids)];

/**
 * El endpoint de item sets REEMPLAZA el objeto completo: se toma el actual, se quita solo el set de la app para ese campeón
 * (mismo `uid` o mismo título) y se agrega el nuevo. Los sets del usuario no se tocan.
 */
export function mergeItemSets(current: unknown, set: LcuItemSet): Record<string, unknown> {
  const obj = (current && typeof current === 'object' ? current : {}) as {
    itemSets?: unknown;
    accountId?: unknown;
    timestamp?: unknown;
  };
  const list = Array.isArray(obj.itemSets) ? (obj.itemSets as Array<Record<string, unknown>>) : [];
  const kept = list.filter((s) => s.uid !== set.uid && s.title !== set.title);
  return { ...obj, itemSets: [...kept, set], timestamp: Date.now() };
}
