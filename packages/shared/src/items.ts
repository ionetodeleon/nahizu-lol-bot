import type { Item } from './ddragon';

/** Índice por id con helpers sobre el árbol de componentes (`from` / `into`). */
export interface ItemIndex {
  byId: ReadonlyMap<number, Item>;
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
  return { byId, get: (id) => byId.get(id), allComponents: (id) => allComponents(id) };
}
