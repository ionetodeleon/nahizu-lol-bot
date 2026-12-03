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
  /** Consumibles que entran con el oro que sobra (Guardián de control, Poción de vida). */
  extras: Item[];
  /** Qué vender para hacer lugar (solo si el mejor plan no entra en el inventario). */
  sell: Item | null;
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

/** Ítems de la tienda que usa el optimizador. */
export const CONTROL_WARD_ID = 2055;
export const HEALTH_POTION_ID = 2003;

export interface PurchaseOptions {
  /** Para desempatar: contra un equipo AP pesado conviene RM primero, contra AD pesado, armadura. */
  threat?: { damage: { ad: number; ap: number } };
  /** Ítems que NO se sugiere vender (el resto de la build). */
  keepIds?: readonly number[];
  /** Siguientes ítems de la build: si el objetivo se completa y sobra oro, se sigue con ellos. */
  next?: readonly Item[];
  /** Sugerir un Guardián de control con el oro que sobre (no tenés uno y ya es momento). */
  wantWard?: boolean;
  /** Sugerir una Poción de vida con el oro que sobre. */
  wantPotion?: boolean;
}

interface Pick {
  node: Node;
  cost: number;
  slots: number;
}

/** Ítems propios (hojas "owned") que se fusionan al comprar este nodo entero. */
const ownedUnder = (n: Node): number =>
  n.owned ? 1 : n.children.reduce((a, c) => a + ownedUnder(c), 0);

/** Todas las formas de comprar algo dentro de este subárbol (comprar un nodo entero, o combinar lo que hacen sus hijos). */
function purchaseSets(n: Node): Pick[][] {
  if (n.owned) return [[]];
  const whole: Pick[] = [{ node: n, cost: cost(n), slots: 1 - ownedUnder(n) }];
  if (n.children.length === 0) return [[], whole];
  let combos: Pick[][] = [[]];
  for (const c of n.children) {
    const next: Pick[][] = [];
    for (const a of combos) for (const b of purchaseSets(c)) next.push([...a, ...b]);
    combos = next;
  }
  return [...combos, whole];
}

/** Qué tan útil es un ítem contra el rival (solo para desempatar): resistencia mágica contra AP, armadura contra AD. */
function utility(item: Item, threat?: PurchaseOptions['threat']): number {
  if (!threat) return 0;
  let u = 0;
  if (item.tags.includes('SpellBlock')) u += 3 * threat.damage.ap;
  if (item.tags.includes('Armor')) u += 3 * threat.damage.ad;
  if (item.tags.includes('Health')) u += 0.5;
  return u;
}

/** Cuánto vale la pena vender un ítem para hacer lugar (más alto = mejor candidato). */
function sellScore(item: Item): number {
  if (item.kind === 'consumable') return 3000 - item.goldTotal;
  if (item.kind === 'starter') return 2000 - item.goldTotal;
  return 1000 - item.goldTotal;
}

/**
 * Qué comprar ahora con el oro y los lugares que hay, para avanzar al máximo hacia `target` (búsqueda EXACTA sobre todas las formas de comprar los
 * componentes del árbol, que son pocas). Criterios, en orden: (1) más oro invertido en el objetivo, (2) más útil contra el rival (RM contra AP…),
 * (3) menos compras (completar piezas grandes antes que muchas chicas), (4) menos lugares. Con el oro que sobre: sigue con el próximo ítem de la
 * build si el objetivo ya se completa; después Guardián de control y Poción de vida si hay lugar. Si el mejor plan no entra en el inventario,
 * sugiere qué vender (consumibles y ítems iniciales primero; nunca la build). Un componente que sirve a dos ítems de la build se le asigna al primero
 * que lo necesita.
 * `usedSlots` = ítems en el inventario (sin contar el amuleto de visión).
 */
export function planPurchase(
  target: Item,
  ownedIds: readonly number[],
  gold: number,
  index: ItemIndex,
  usedSlots = 0,
  capacity = INVENTORY_SLOTS,
  opts: PurchaseOptions = {},
): PurchasePlan {
  const pool = new Map<number, number>();
  for (const id of ownedIds) pool.set(id, (pool.get(id) ?? 0) + 1);
  const root = build(target, pool, index);
  const ownedComponents: Item[] = [];
  walk(root, (n) => {
    if (n.owned && n !== root) ownedComponents.push(n.item);
  });
  const completionCost = cost(root);

  const best = (
    r: Node,
    budget: number,
    freeSlots: number,
  ): { picks: Pick[]; blockedBy: Pick[] | null } => {
    let top: Pick[] | null = null;
    let topKey: number[] = [];
    let unconstrained: Pick[] | null = null;
    let unKey: number[] = [];
    for (const set of purchaseSets(r)) {
      const spent = set.reduce((a, p) => a + p.cost, 0);
      if (spent === 0 || spent > budget) continue;
      const util = set.reduce((a, p) => a + utility(p.node.item, opts.threat), 0);
      const slots = set.reduce((a, p) => a + p.slots, 0);
      const key = [spent, util, -set.length, -slots];
      const better = (k: number[], cur: number[]) => {
        for (let i = 0; i < k.length; i++) if (k[i] !== cur[i]) return k[i]! > cur[i]!;
        return false;
      };
      if (!unconstrained || better(key, unKey)) {
        unconstrained = set;
        unKey = key;
      }
      if (slots <= freeSlots && (!top || better(key, topKey))) {
        top = set;
        topKey = key;
      }
    }
    const blocked = unconstrained && (!top || unKey[0]! > topKey[0]!) ? unconstrained : null;
    return { picks: top ?? [], blockedBy: blocked };
  };

  let remaining = gold;
  let slotsFree = capacity - usedSlots;
  const buyNow: Item[] = [];
  const first = best(root, remaining, slotsFree);
  const apply = (picks: Pick[]) => {
    for (const p of [...picks].sort((a, b) => b.node.item.goldTotal - a.node.item.goldTotal)) {
      remaining -= p.cost;
      slotsFree -= p.slots;
      walk(p.node, (n) => {
        n.bought = true;
      });
      buyNow.push(p.node.item);
    }
  };
  apply(first.picks);

  // Objetivo completo y sobra oro: se sigue con los próximos ítems de la build.
  let blockedPicks = first.blockedBy;
  if (cost(root) === 0) {
    for (const nxt of opts.next ?? []) {
      const r2 = build(nxt, pool, index);
      const b2 = best(r2, remaining, slotsFree);
      apply(b2.picks);
      blockedPicks ??= b2.blockedBy;
      if (cost(r2) > 0) break;
    }
  }

  // Qué vender si el mejor plan no entra.
  let sell: Item | null = null;
  if (blockedPicks && slotsFree <= 0) {
    const inTree = new Set<number>();
    walk(root, (n) => inTree.add(n.item.id));
    const keep = new Set([...(opts.keepIds ?? []), target.id]);
    const cand = ownedIds
      .map((id) => index.get(id))
      // El amuleto de visión tiene su propio espacio: nunca ocupa lugar ni se sugiere venderlo.
      .filter(
        (it): it is Item => !!it && it.kind !== 'trinket' && !inTree.has(it.id) && !keep.has(it.id),
      )
      .sort((a, b) => sellScore(b) - sellScore(a))[0];
    sell = cand ?? null;
  }

  // Con el oro que sobra: Guardián de control y Poción de vida si hay lugar.
  const extras: Item[] = [];
  const addExtra = (id: number) => {
    const it = index.get(id);
    if (it && it.goldTotal <= remaining && slotsFree >= 1) {
      extras.push(it);
      remaining -= it.goldTotal;
      slotsFree -= 1;
    }
  };
  if (opts.wantWard) addExtra(CONTROL_WARD_ID);
  if (opts.wantPotion) addExtra(HEALTH_POTION_ID);

  return {
    targetId: target.id,
    completionCost,
    goldMissing: Math.max(0, completionCost - gold),
    buyNow,
    leftover: Math.max(0, remaining),
    inventoryFull: blockedPicks !== null && slotsFree <= 0,
    ownedComponents,
    extras,
    sell,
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
