import { describe, expect, it } from 'vitest';
import type { Item, LivePlayer, LiveSnapshot } from '../src';
import { appendEvents, createItemIndex, diffSnapshots, normalizeItemId } from '../src';

const item = (id: number, kind: Item['kind'], from: number[] = []): Item => ({
  id,
  name: `i${id}`,
  plaintext: '',
  description: '',
  tags: [],
  goldBase: 0,
  goldTotal: 0,
  goldSell: 0,
  from,
  into: [],
  kind,
  stats: {},
  icon: '',
});

// Recetas de prueba: 3089 = 1058 + 1026 ; 3157 = 2420 + 1026 ; 2420 = 1052 + 1029
const index = createItemIndex([
  item(1058, 'component'),
  item(1026, 'component'),
  item(1052, 'component'),
  item(1029, 'component'),
  item(2420, 'component', [1052, 1029]),
  item(3089, 'legendary', [1058, 1026]),
  item(3157, 'legendary', [2420, 1026]),
  item(2003, 'consumable'),
  item(3340, 'trinket'),
  item(1001, 'boots'),
  item(3020, 'boots', [1001]),
]);

const player = (over: Partial<LivePlayer> & { items?: number[] }): LivePlayer => {
  const { items = [], ...rest } = over;
  return {
    name: 'p',
    championId: 1,
    championName: 'Champ',
    team: 'ORDER',
    level: 1,
    position: '',
    kills: 0,
    deaths: 0,
    assists: 0,
    creepScore: 0,
    isDead: false,
    items: items.map((id, slot) => ({ id, slot, count: 1 })),
    spells: ['a', 'b'],
    isBot: false,
    isActive: false,
    ...rest,
  };
};

const snap = (
  time: number,
  players: LivePlayer[],
  extra: { level?: number; gold?: number } = {},
): LiveSnapshot => ({
  gameTime: time,
  gameMode: 'CLASSIC',
  mapNumber: 11,
  activePlayer: {
    name: 'me',
    level: extra.level ?? 1,
    currentGold: extra.gold ?? 500,
    runeIds: [],
    stats: {},
  },
  players,
  events: [],
});

const me = (o: Partial<LivePlayer> & { items?: number[] } = {}) =>
  player({ name: 'me', isActive: true, ...o });
const foe = (o: Partial<LivePlayer> & { items?: number[] } = {}) =>
  player({ name: 'foe', championName: 'Syndra', team: 'CHAOS', ...o });

describe('diffSnapshots', () => {
  it('sin snapshot previo o con el tiempo retrocediendo (partida nueva) no hay eventos', () => {
    const s = snap(100, [me(), foe()]);
    expect(diffSnapshots(null, s)).toEqual([]);
    expect(diffSnapshots(snap(900, [me(), foe()]), s)).toEqual([]);
  });

  it('snapshots idénticos → sin eventos', () => {
    const s = snap(100, [me({ items: [1001] }), foe({ items: [3089] })]);
    expect(diffSnapshots(s, { ...s, gameTime: 101 }, { items: index })).toEqual([]);
  });

  it('compra enemiga', () => {
    const prev = snap(600, [me(), foe({ items: [1058] })]);
    const next = snap(601, [me(), foe({ items: [1058, 1001] })]);
    expect(diffSnapshots(prev, next, { items: index })).toEqual([
      { type: 'enemy_item_bought', player: 'foe', championName: 'Syndra', itemId: 1001, at: 601 },
    ]);
  });

  it('un legendario armado con sus componentes es UNA compra, no compra + ventas', () => {
    const prev = snap(900, [me(), foe({ items: [1058, 1026] })]);
    const next = snap(901, [me(), foe({ items: [3089] })]);
    expect(diffSnapshots(prev, next, { items: index })).toEqual([
      { type: 'enemy_item_bought', player: 'foe', championName: 'Syndra', itemId: 3089, at: 901 },
    ]);
  });

  it('receta anidada: comprar Zhonya con el componente intermedio ya armado consume sus sub-componentes', () => {
    const prev = snap(900, [me(), foe({ items: [1052, 1029, 1026] })]);
    const next = snap(901, [me(), foe({ items: [3157] })]);
    const ev = diffSnapshots(prev, next, { items: index });
    expect(ev.map((e) => e.type)).toEqual(['enemy_item_bought']);
  });

  it('venta real (el ítem desaparece sin armar nada)', () => {
    const prev = snap(900, [me(), foe({ items: [3089, 1001] })]);
    const next = snap(901, [me(), foe({ items: [3089] })]);
    expect(diffSnapshots(prev, next, { items: index })).toEqual([
      { type: 'enemy_item_sold', player: 'foe', championName: 'Syndra', itemId: 1001, at: 901 },
    ]);
  });

  it('sin índice, los componentes consumidos se ven como ventas (por eso el server siempre lo pasa)', () => {
    const prev = snap(900, [me(), foe({ items: [1058, 1026] })]);
    const next = snap(901, [me(), foe({ items: [3089] })]);
    expect(diffSnapshots(prev, next).filter((e) => e.type === 'enemy_item_sold')).toHaveLength(2);
  });

  it('ignora consumibles y trinkets (pociones, centinelas)', () => {
    const prev = snap(300, [me(), foe({ items: [3340] })]);
    const next = snap(301, [me(), foe({ items: [3340, 2003] })]);
    expect(diffSnapshots(prev, next, { items: index })).toEqual([]);
  });

  it('mejora de Ornn (32xxxx) no cuenta como compra ni venta', () => {
    expect(normalizeItemId(323089)).toBe(3089);
    expect(normalizeItemId(3089)).toBe(3089);
    expect(normalizeItemId(663039)).toBe(663039);
    const prev = snap(1500, [me(), foe({ items: [3089] })]);
    const next = snap(1501, [me(), foe({ items: [323089] })]);
    expect(diffSnapshots(prev, next, { items: index })).toEqual([]);
  });

  it('ítems repetidos (2 pociones de maná / 2 espadas largas) cuentan por cantidad', () => {
    const prev = snap(300, [me(), foe({ items: [1058] })]);
    const next = snap(301, [me(), foe({ items: [1058, 1058] })]);
    expect(diffSnapshots(prev, next, { items: index })).toHaveLength(1);
  });

  it('mis compras: own_item_bought + back_at_base(purchase) con el oro actual', () => {
    const prev = snap(600, [me({ items: [] }), foe()], { gold: 1300 });
    const next = snap(601, [me({ items: [1058] }), foe()], { gold: 100 });
    expect(diffSnapshots(prev, next, { items: index })).toEqual([
      { type: 'own_item_bought', itemId: 1058, at: 601 },
      { type: 'back_at_base', reason: 'purchase', gold: 100, at: 601 },
    ]);
  });

  it('subir de nivel', () => {
    const prev = snap(600, [me(), foe()], { level: 6 });
    const next = snap(601, [me(), foe()], { level: 7 });
    expect(diffSnapshots(prev, next)).toEqual([{ type: 'level_up', from: 6, level: 7, at: 601 }]);
  });

  it('morir, y reaparecer (= volver a base)', () => {
    const alive = snap(600, [me(), foe()], { gold: 900 });
    const dead = snap(601, [me({ isDead: true }), foe()], { gold: 900 });
    expect(diffSnapshots(alive, dead)).toEqual([{ type: 'player_died', at: 601 }]);
    const back = snap(625, [me({ isDead: false }), foe()], { gold: 950 });
    expect(diffSnapshots(dead, back)).toEqual([
      { type: 'player_respawned', at: 625 },
      { type: 'back_at_base', reason: 'respawn', gold: 950, at: 625 },
    ]);
  });

  it('respawn + compra el mismo tick emite un solo back_at_base (respawn)', () => {
    const dead = snap(600, [me({ isDead: true }), foe()]);
    const next = snap(601, [me({ isDead: false, items: [1058] }), foe()]);
    const ev = diffSnapshots(dead, next, { items: index });
    expect(ev.filter((e) => e.type === 'back_at_base')).toEqual([
      { type: 'back_at_base', reason: 'respawn', gold: 500, at: 601 },
    ]);
  });

  it('los cambios de aliados no generan eventos', () => {
    const ally = (items: number[]) => player({ name: 'ally', team: 'ORDER', items });
    const prev = snap(600, [me(), ally([]), foe()]);
    const next = snap(601, [me(), ally([3089]), foe()]);
    expect(diffSnapshots(prev, next, { items: index })).toEqual([]);
  });

  it('un enemigo que no estaba en el snapshot anterior se ignora (no inventa compras)', () => {
    const prev = snap(600, [me()]);
    const next = snap(601, [me(), foe({ items: [3089] })]);
    expect(diffSnapshots(prev, next, { items: index })).toEqual([]);
  });
});

describe('appendEvents (agrupa subidas de nivel seguidas)', () => {
  const lvl = (from: number, level: number, at: number) => ({
    type: 'level_up' as const,
    from,
    level,
    at,
  });

  it('8 → 16 → 18 en pocos segundos queda como un solo evento "del 8 al 18"', () => {
    let log = appendEvents([], [lvl(1, 8, 31)]);
    log = appendEvents(log, [lvl(8, 16, 32)]);
    log = appendEvents(log, [lvl(16, 18, 33)]);
    expect(log).toEqual([lvl(1, 18, 33)]);
  });

  it('subidas separadas por otro evento o por mucho tiempo no se funden', () => {
    const died = { type: 'player_died' as const, at: 400 };
    expect(appendEvents([lvl(5, 6, 300)], [died, lvl(6, 7, 410)])).toEqual([
      lvl(6, 7, 410),
      died,
      lvl(5, 6, 300),
    ]);
    expect(appendEvents([lvl(5, 6, 300)], [lvl(6, 7, 400)])).toHaveLength(2);
  });

  it('no muta el log original y mantiene el más reciente primero', () => {
    const log = [lvl(5, 6, 300)];
    const next = appendEvents(log, [{ type: 'player_died', at: 310 }]);
    expect(log).toHaveLength(1);
    expect(next[0]?.type).toBe('player_died');
  });
});
