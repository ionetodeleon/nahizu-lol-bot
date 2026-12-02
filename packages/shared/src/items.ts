import type { Item } from './ddragon';

/** Índice por id con helpers sobre el árbol de componentes (`from` / `into`). */
export interface ItemIndex {
  /** TODOS los ítems de Data Dragon (comprables o no): sirve para nombres, íconos y recetas. */
  byId: ReadonlyMap<number, Item>;
  /** Solo los comprables en la Grieta: de acá salen los candidatos del motor. */
  all: readonly Item[];
  get(id: number): Item | undefined;
  /** Todos los componentes (recursivo, con repetidos) para construir `id`, sin incluirlo. */
  allComponents(id: number): Item[];
}

export function createItemIndex(items: readonly Item[]): ItemIndex {
  const byId = new Map(items.map((i) => [i.id, i]));
  const allComponents = (id: number, seen = new Set<number>()): Item[] => {
    const item = byId.get(id);
    if (!item || seen.has(id)) return [];
    const nextSeen = new Set(seen).add(id);
    const out: Item[] = [];
    for (const childId of item.from) {
      const child = byId.get(childId);
      if (!child) continue;
      out.push(child, ...allComponents(childId, nextSeen));
    }
    return out;
  };
  return {
    byId,
    all: items.filter((i) => i.purchasable),
    get: (id) => byId.get(id),
    allComponents: (id) => allComponents(id),
  };
}

/**
 * Las mejoras de Ornn (id `32xxxx`) son el mismo ítem con más stats: se normalizan al ítem base
 * para que "Ornn mejoró X" no cuente como compra/venta. El resto de ids no cambia.
 */
export function normalizeItemId(id: number): number {
  return id >= 320_000 && id < 330_000 ? id - 320_000 : id;
}
