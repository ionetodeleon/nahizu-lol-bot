import type { Item } from '../ddragon';
import type { ItemIndex } from '../items';

export const INVENTORY_SLOTS = 6;

interface Node {
  item: Item;
  owned: boolean;
  bought: boolean;
  children: Node[];
  parent?: Node;
}

export interface PurchasePlan {
  targetId: number;
  /** Oro que falta gastar en total para completar el ítem (descontando componentes que ya tenés). */
  completionCost: number;
  /** Lo que te falta de oro para completarlo ya (0 si alcanza). */
  goldMissing: number;
  /** Compras posibles ahora con el oro actual (de más caro a más barato). */
  buyNow: Item[];
  /** Oro que sobra después de `buyNow`. */
  leftover: number;
  /** Había algo comprable pero no entra en el inventario (6 espacios). */
  inventoryFull: boolean;
  /** Componentes del ítem que ya tenés. */
  ownedComponents: Item[];
}

function build(item: Item, pool: Map<number, number>, index: ItemIndex, parent?: Node): Node {
  const have = pool.get(item.id) ?? 0;
  if (have > 0) {
    pool.set(item.id, have - 1);
    return { item, owned: true, bought: false, children: [], ...(parent ? { parent } : {}) };
  }
  const node: Node = {
    item,
    owned: false,
    bought: false,
    children: [],
    ...(parent ? { parent } : {}),
  };
  for (const id of item.from) {
    const child = index.get(id);
    if (child) node.children.push(build(child, pool, index, node));
  }
  return node;
}

/** Oro que falta para dejar este nodo completo (ya contando lo comprado en este plan). */
function cost(n: Node): number {
  if (n.owned || n.bought) return 0;
  if (n.children.length === 0) return n.item.goldTotal;
  const recipe = Math.max(
    0,
    n.item.goldTotal - n.children.reduce((a, c) => a + c.item.goldTotal, 0),
  );
  return recipe + n.children.reduce((a, c) => a + cost(c), 0);
}

function walk(n: Node, f: (n: Node) => void): void {
  f(n);
  n.children.forEach((c) => walk(c, f));
}

/** Cuántos ítems del inventario (propios o comprados en este plan) se fusionan al comprar este nodo. */
function consumedCount(n: Node): number {
  return n.children.reduce((a, c) => a + (c.owned || c.bought ? 1 : consumedCount(c)), 0);
}

/** Espacios netos que ocupa comprar este nodo: +1 el ítem, −1 por cada pieza que se fusiona. */
function netSlots(n: Node): number {
  return 1 - consumedCount(n);
}

/**
 * Planifica la compra de `target` con el oro actual, usando el árbol de componentes.
 * `usedSlots` = ítems en el inventario (sin contar el amuleto de visión).
 */
export function planPurchase(
  target: Item,
  ownedIds: readonly number[],
  gold: number,
  index: ItemIndex,
  usedSlots = 0,
  capacity = INVENTORY_SLOTS,
): PurchasePlan {
  const pool = new Map<number, number>();
  for (const id of ownedIds) pool.set(id, (pool.get(id) ?? 0) + 1);
  const root = build(target, pool, index);
  const ownedComponents: Item[] = [];
  walk(root, (n) => {
    if (n.owned && n !== root) ownedComponents.push(n.item);
  });
  const completionCost = cost(root);

  const nodes: Node[] = [];
  walk(root, (n) => {
    if (!n.owned) nodes.push(n);
  });

  let remaining = gold;
  let slotsFree = capacity - usedSlots;
  let blocked = false;
  const buyNow: Item[] = [];
  for (;;) {
    const options = nodes
      .filter((n) => !n.bought && cost(n) > 0 && cost(n) <= remaining)
      .sort((a, b) => b.item.goldTotal - a.item.goldTotal);
    const pick = options.find((n) => netSlots(n) <= slotsFree);
    if (!pick) {
      if (options.length > 0) blocked = true;
      break;
    }
    remaining -= cost(pick);
    slotsFree -= netSlots(pick);
    walk(pick, (n) => {
      n.bought = true;
    });
    buyNow.push(pick.item);
  }

  return {
    targetId: target.id,
    completionCost,
    goldMissing: Math.max(0, completionCost - gold),
    buyNow,
    leftover: Math.max(0, remaining),
    inventoryFull: blocked,
    ownedComponents,
  };
}

/** Qué fracción del precio del ítem ya la tenés en componentes (0–1). */
export function progressOf(item: Item, ownedIds: readonly number[], index: ItemIndex): number {
  if (item.goldTotal <= 0) return 0;
  const pool = new Map<number, number>();
  for (const id of ownedIds) pool.set(id, (pool.get(id) ?? 0) + 1);
  const root = build(item, pool, index);
  return Math.max(0, Math.min(1, (item.goldTotal - cost(root)) / item.goldTotal));
}
