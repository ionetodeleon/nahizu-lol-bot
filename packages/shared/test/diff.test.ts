import { describe, expect, it } from 'vitest';
import type { Item, LivePlayer, LiveSnapshot } from '../src';
import { appendEvents, createItemIndex, diffSnapshots, normalizeItemId } from '../src';

/** Ítem de prueba con costos realistas por tipo (un ítem armado siempre cuesta más que lo que lo compone). */
const item = (
  id: number,
  kind: Item['kind'],
  from: number[] = [],
  extra: Partial<Item> = {},
): Item => ({
  id,
  name: `i${id}`,
  plaintext: '',
  description: '',
  tags: [],
  goldBase: 0,
  goldTotal: kind === 'legendary' ? 3000 : from.length > 0 ? 900 : 300,
  goldSell: 0,
  from,
  into: [],
  kind,
  purchasable: true,
  passives: [],
  stats: {},
  icon: '',
  ...extra,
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
  item(2010, 'consumable', [], { goldTotal: 0 }), // galleta
  item(2138, 'consumable', [], { goldTotal: 500 }), // elixir
  item(2055, 'consumable', [], { goldTotal: 75 }), // guardián de control
  item(3340, 'trinket'),
  item(1001, 'boots'),
  item(3020, 'boots', [1001]),
  // Mejoras automáticas (no pasan por la tienda):
  item(3172, 'boots', [3020], { purchasable: false, goldTotal: 1100 }), // misión de rol de ADC: botas mejoradas
  item(3175, 'boots', [3020], { goldTotal: 900 }), // comprable, pero no cuesta más que sus botas base (mejora gratuita)
  item(3866, 'starter', [3865], { purchasable: false }), // soporte: Mapamundi → Brújula rúnica → Botín de los mundos
  item(3867, 'starter', [3866], { purchasable: false }),
  item(3865, 'starter'),
  item(1103, 'starter'), // compañero de jungla que evoluciona
  item(1105, 'starter', [1103], { purchasable: false }),
  item(4000, 'starter', [], { into: [999_999], goldTotal: 400 }), // evoluciona a un id que el catálogo todavía no conoce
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

  it('consumir galleta, pociones, elixires o guardianes nunca es una "venta" ni una compra (propia o enemiga)', () => {
    const before = [3089, 2010, 2003, 2138, 2055];
    const after = [3089];
    for (const who of ['me', 'foe'] as const) {
      const mk = (items: number[]) =>
        snap(1200, [who === 'me' ? me({ items }) : me(), who === 'foe' ? foe({ items }) : foe()]);
      const prev = mk(before);
      const next = { ...mk(after), gameTime: 1201 };
      const types = diffSnapshots(prev, next, { items: index }).map((e) => e.type);
      expect(types.filter((t) => t.endsWith('_sold') || t.endsWith('_bought'))).toEqual([]);
    }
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

describe('mejoras automáticas (misiones de rol, ítems de soporte y jungla que evolucionan)', () => {
  const upg = (fromId: number, toId: number, at: number) => ({
    type: 'own_item_upgraded' as const,
    fromId,
    toId,
    at,
  });

  it('botas mejoradas por la misión de ADC: UNA mejora, no "vendiste las botas" ni "compraste botas"', () => {
    const prev = snap(900, [me({ items: [3031, 3020] }), foe()], { gold: 400 });
    const next = snap(901, [me({ items: [3031, 3172] }), foe()], { gold: 400 });
    expect(diffSnapshots(prev, next, { items: index })).toEqual([upg(3020, 3172, 901)]);
  });

  it('una mejora no es ir a la tienda: no emite back_at_base', () => {
    const prev = snap(900, [me({ items: [3020] }), foe()]);
    const next = snap(901, [me({ items: [3172] }), foe()]);
    expect(diffSnapshots(prev, next, { items: index }).map((e) => e.type)).not.toContain(
      'back_at_base',
    );
  });

  it('también es mejora si el ítem nuevo es comprable pero no cuesta más que el que reemplaza', () => {
    const prev = snap(900, [me({ items: [3020] }), foe()]);
    const next = snap(901, [me({ items: [3175] }), foe()]);
    expect(diffSnapshots(prev, next, { items: index })).toEqual([upg(3020, 3175, 901)]);
  });

  it('comprar botas de verdad (Botas → Botas del Hechicero) sigue siendo una compra', () => {
    const prev = snap(900, [me({ items: [1001] }), foe()]);
    const next = snap(901, [me({ items: [3020] }), foe()]);
    expect(diffSnapshots(prev, next, { items: index }).map((e) => e.type)).toEqual([
      'own_item_bought',
      'back_at_base',
    ]);
  });

  it('ítem de soporte que evoluciona (Mapamundi → Brújula → Botín de los mundos): cada paso es una mejora', () => {
    const a = snap(600, [me({ items: [3865] }), foe()]);
    const b = snap(601, [me({ items: [3866] }), foe()]);
    const c = snap(900, [me({ items: [3867] }), foe()]);
    expect(diffSnapshots(a, b, { items: index })).toEqual([upg(3865, 3866, 601)]);
    expect(diffSnapshots(b, c, { items: index })).toEqual([upg(3866, 3867, 900)]);
  });

  it('compañero de jungla que evoluciona: mejora, no venta', () => {
    const prev = snap(600, [me(), foe({ items: [1103] })]);
    const next = snap(601, [me(), foe({ items: [1105] })]);
    expect(diffSnapshots(prev, next, { items: index })).toEqual([
      {
        type: 'enemy_item_upgraded',
        player: 'foe',
        championName: 'Syndra',
        fromId: 1103,
        toId: 1105,
        at: 601,
      },
    ]);
  });

  it('si el ítem nuevo no está en el catálogo pero el viejo lo lista en su `into`, también es mejora', () => {
    const prev = snap(600, [me({ items: [4000] }), foe()]);
    const next = snap(601, [me({ items: [999_999] }), foe()]);
    expect(diffSnapshots(prev, next, { items: index })).toEqual([upg(4000, 999_999, 601)]);
  });

  it('un ítem desconocido sin relación con lo que se fue sigue siendo compra + venta (no inventa mejoras)', () => {
    const prev = snap(600, [me({ items: [3020] }), foe()]);
    const next = snap(601, [me({ items: [888_888] }), foe()]);
    expect(diffSnapshots(prev, next, { items: index }).map((e) => e.type)).toEqual([
      'own_item_bought',
      'own_item_sold',
      'back_at_base',
    ]);
  });

  it('mejora y compra real en el mismo tick: cada una se cuenta por separado', () => {
    const prev = snap(900, [me({ items: [3020, 1058, 1026] }), foe()]);
    const next = snap(901, [me({ items: [3172, 3089] }), foe()]);
    const types = diffSnapshots(prev, next, { items: index }).map((e) => `${e.type}`);
    expect(types).toEqual(expect.arrayContaining(['own_item_upgraded', 'own_item_bought']));
    expect(types).not.toContain('own_item_sold');
  });
});
