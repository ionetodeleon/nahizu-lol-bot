import type { DiffEvent, LivePlayer, LiveSnapshot } from './game';
import { normalizeItemId, type ItemIndex } from './items';

export interface DiffOptions {
  /** Con índice: se ignoran consumibles/trinkets y los componentes consumidos por una receta no cuentan como venta. */
  items?: ItemIndex | undefined;
}

type Multiset = Map<number, number>;

function toMultiset(player: LivePlayer, tracked: (id: number) => boolean): Multiset {
  const m: Multiset = new Map();
  for (const it of player.items) {
    const id = normalizeItemId(it.id);
    if (!tracked(id)) continue;
    m.set(id, (m.get(id) ?? 0) + Math.max(1, it.count));
  }
  return m;
}

function subtract(a: Multiset, b: Multiset): number[] {
  const out: number[] = [];
  for (const [id, n] of a) {
    const extra = n - (b.get(id) ?? 0);
    for (let i = 0; i < extra; i++) out.push(id);
  }
  return out;
}

/** Consume del multiset `pool` los componentes (recursivos) de `itemId` que el jugador ya tenía. */
function consumeComponents(itemId: number, pool: Multiset, index: ItemIndex): void {
  for (const child of index.get(itemId)?.from ?? []) {
    const have = pool.get(child) ?? 0;
    if (have > 0) pool.set(child, have - 1);
    else consumeComponents(child, pool, index);
  }
}

export function itemChanges(
  prev: LivePlayer,
  next: LivePlayer,
  index?: ItemIndex,
): { bought: number[]; sold: number[] } {
  const tracked = (id: number) => {
    const kind = index?.get(id)?.kind;
    return kind !== 'consumable' && kind !== 'trinket'; // ids desconocidos (parche nuevo) sí se siguen
  };
  const before = toMultiset(prev, tracked);
  const after = toMultiset(next, tracked);
  const bought = subtract(after, before);
  const removed: Multiset = new Map();
  for (const id of subtract(before, after)) removed.set(id, (removed.get(id) ?? 0) + 1);
  // Componentes que se fusionaron en un ítem nuevo no son ventas.
  if (index) for (const id of bought) consumeComponents(id, removed, index);
  const sold: number[] = [];
  for (const [id, n] of removed) for (let i = 0; i < n; i++) sold.push(id);
  return { bought, sold };
}

const keyOf = (p: LivePlayer) => p.name || p.championName;

/**
 * Compara dos snapshots consecutivos de la Live API y devuelve los eventos tipados.
 * Sin snapshot previo, o si el tiempo retrocede (partida nueva), no hay eventos.
 */
export function diffSnapshots(
  prev: LiveSnapshot | null,
  next: LiveSnapshot,
  opts: DiffOptions = {},
): DiffEvent[] {
  if (!prev || next.gameTime + 5 < prev.gameTime) return [];
  const at = next.gameTime;
  const events: DiffEvent[] = [];
  const prevByKey = new Map(prev.players.map((p) => [keyOf(p), p]));
  const me = next.players.find((p) => p.isActive);
  const myPrev = me ? prevByKey.get(keyOf(me)) : undefined;

  if (next.activePlayer.level > prev.activePlayer.level)
    events.push({
      type: 'level_up',
      from: prev.activePlayer.level,
      level: next.activePlayer.level,
      at,
    });

  let respawned = false;
  if (me && myPrev) {
    if (!myPrev.isDead && me.isDead) events.push({ type: 'player_died', at });
    if (myPrev.isDead && !me.isDead) {
      respawned = true;
      events.push({ type: 'player_respawned', at });
    }
    const own = itemChanges(myPrev, me, opts.items);
    for (const itemId of own.bought) events.push({ type: 'own_item_bought', itemId, at });
    for (const itemId of own.sold) events.push({ type: 'own_item_sold', itemId, at });
    if (respawned || own.bought.length > 0 || own.sold.length > 0)
      events.push({
        type: 'back_at_base',
        reason: respawned ? 'respawn' : 'purchase',
        gold: next.activePlayer.currentGold,
        at,
      });
  }

  for (const p of next.players) {
    if (!me || p.team === me.team) continue;
    const before = prevByKey.get(keyOf(p));
    if (!before) continue;
    const { bought, sold } = itemChanges(before, p, opts.items);
    for (const itemId of bought)
      events.push({
        type: 'enemy_item_bought',
        player: p.name,
        championName: p.championName,
        itemId,
        at,
      });
    for (const itemId of sold)
      events.push({
        type: 'enemy_item_sold',
        player: p.name,
        championName: p.championName,
        itemId,
        at,
      });
  }
  return events;
}

/**
 * Agrega eventos nuevos (en orden cronológico) a un log con el más reciente primero.
 * Subidas de nivel seguidas (sin otro evento en el medio y a ≤ `windowSec` de partida) se funden en una sola:
 * "nivel 8 → 16 → 18" se ve como "del 8 al 18" (en práctica se sube de golpe).
 */
export function appendEvents<T extends DiffEvent>(
  log: readonly T[],
  incoming: readonly T[],
  windowSec = 20,
): T[] {
  const out = [...log];
  for (const e of incoming) {
    const head = out[0];
    if (e.type === 'level_up' && head?.type === 'level_up' && e.at - head.at <= windowSec) {
      out[0] = { ...head, level: e.level, at: e.at };
    } else {
      out.unshift(e);
    }
  }
  return out;
}
