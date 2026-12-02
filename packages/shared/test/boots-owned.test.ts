import { describe, expect, it } from 'vitest';
import { buildAdvice, createItemIndex, type Item } from '../src';
import {
  COMPS,
  REAL_CHAMPION_MAP,
  REAL_CHAMPS as C,
  REAL_ITEMS,
  rplayer,
  rsnapshot,
} from './helpers/catalog-real';

const extra = (id: number, name: string, over: Partial<Item>): Item => ({
  id,
  name,
  plaintext: '',
  description: '',
  tags: [],
  goldBase: 0,
  goldTotal: 1100,
  goldSell: 0,
  from: [],
  into: [],
  kind: 'component',
  purchasable: true,
  passives: [],
  stats: {},
  icon: '',
  ...over,
});

/** Botas de todas las formas en que pueden aparecer: nivel 2, nivel 3, mejoradas por misión (no comprables), y de un parche nuevo con otro tipo. */
const EXTRA: Item[] = [
  extra(1001, 'Botas', {
    kind: 'boots',
    goldTotal: 300,
    tags: ['Boots'],
    into: [3009, 9001, 9100, 9200],
  }),
  extra(3009, 'Botas de Rapidez', { kind: 'boots', tags: ['Boots'], from: [1001], goldTotal: 900 }),
  extra(9001, 'Botas tier 3', {
    kind: 'other',
    tags: [],
    from: [3158],
    goldTotal: 1500,
    purchasable: false,
  }), // sin tipo ni tag: solo se reconoce por la receta
  extra(9100, 'Botas del parche nuevo', { kind: 'component', tags: ['Boots'], from: [1001] }), // tipo raro, con el tag
  extra(3172, 'Grebas de Armacero', { kind: 'boots', tags: [], from: [3047], purchasable: false }), // misión de ADC: botas sin el tag `Boots`
  extra(9200, 'Mejora de misión', {
    kind: 'other',
    tags: [],
    from: [1001],
    purchasable: false,
    goldTotal: 1100,
  }), // solo `into` de las básicas
];
const INDEX = createItemIndex([...REAL_ITEMS.filter((i) => i.id !== 1001), ...EXTRA]);
const base = { champions: REAL_CHAMPION_MAP, items: INDEX };
const advise = (ids: number[], time = 1300) =>
  buildAdvice({
    ...base,
    snapshot: rsnapshot(rplayer(C.Samira, { ids, position: 'bottom' }), COMPS.ap(), {
      time,
      gold: 3000,
    }),
  });

const ALL_BOOTS = [3006, 3020, 3047, 3111, 3158, 3009, 9001, 9100, 9200];

describe('"ya tengo botas": cualquier botas de nivel 2 o 3 cuenta', () => {
  it.each(ALL_BOOTS)('con las botas %s ya no se piden botas', (boot) => {
    expect(INDEX.isUpgradedBoots(boot), 'se reconocen como botas').toBe(true);
    const a = advise([3031, boot]);
    expect(a.boots).toEqual([]);
    expect(a.bootsHint).toBeNull();
    expect(a.build?.stage).not.toBe('boots');
    expect(a.next?.item.kind).toBe('legendary');
  });

  it('las mejoradas por la misión de rol (no comprables) también: 3172 y sus parientes', () => {
    const a = advise([3031, 3172]);
    expect(INDEX.get(3172)?.purchasable).toBe(false);
    expect(a.bootsHint).toBeNull();
    expect(a.build?.stage).not.toBe('boots');
  });

  it('mejoras de Ornn (id 32xxxx) de unas botas también cuentan', () => {
    expect(INDEX.isUpgradedBoots(323006)).toBe(true);
  });

  it('las botas básicas NO cuentan: se sigue esperando la mejora', () => {
    expect(INDEX.isBoots(1001)).toBe(true);
    expect(INDEX.isUpgradedBoots(1001)).toBe(false);
    expect(advise([3031, 1001]).build?.stage).toBe('boots');
  });

  it('un legendario o un componente no son botas', () => {
    for (const id of [3031, 1038, 2003, 3340]) expect(INDEX.isBoots(id), String(id)).toBe(false);
  });

  it('nunca vuelve a pedir botas más adelante en la partida (minuto 22 con otras botas)', () => {
    for (const t of [700, 1000, 1320, 1800]) {
      const a = advise([3031, 3036, 3111], t);
      expect(a.bootsHint, `min ${Math.round(t / 60)}`).toBeNull();
      expect(a.boots).toEqual([]);
    }
  });
});
