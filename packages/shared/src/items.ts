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
  /**
   * ¿Es un par de botas? Se reconoce por el tipo, por el tag `Boots`, por ser una mejora de las Botas básicas (1001) o por armarse a partir de unas botas:
   * así cuentan las de nivel 2 y 3, las mejoradas por la misión de rol (aunque no se puedan comprar) y las que un parche nuevo agregue con otro tipo.
   */
  isBoots(id: number): boolean;
  /** Botas de nivel 2 en adelante (cualquiera que no sea la básica): con unas de estas, "ya tenés botas". */
  isUpgradedBoots(id: number): boolean;
}

export const BASIC_BOOTS_ID = 1001;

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
  const bootsMemo = new Map<number, boolean>();
  const isBoots = (id: number, depth = 0): boolean => {
    const hit = bootsMemo.get(id);
    if (hit !== undefined) return hit;
    const item = byId.get(id);
    let result = false;
    if (id === BASIC_BOOTS_ID) result = true;
    else if (item && depth < 6) {
      result =
        item.kind === 'boots' ||
        item.tags.includes('Boots') ||
        !!byId.get(BASIC_BOOTS_ID)?.into.includes(id) ||
        item.from.some((f) => f === BASIC_BOOTS_ID || isBoots(f, depth + 1));
    }
    bootsMemo.set(id, result);
    return result;
  };
  return {
    byId,
    all: items.filter((i) => i.purchasable),
    get: (id) => byId.get(id),
    allComponents: (id) => allComponents(id),
    isBoots: (id) => isBoots(normalizeItemId(id)),
    isUpgradedBoots: (id) => {
      const n = normalizeItemId(id);
      return n !== BASIC_BOOTS_ID && isBoots(n);
    },
  };
}

/**
 * Las mejoras de Ornn (id `32xxxx`) son el mismo ítem con más stats: se normalizan al ítem base
 * para que "Ornn mejoró X" no cuente como compra/venta. El resto de ids no cambia.
 */
export function normalizeItemId(id: number): number {
  return id >= 320_000 && id < 330_000 ? id - 320_000 : id;
}
