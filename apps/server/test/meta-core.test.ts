import { describe, expect, it } from 'vitest';
import { compareCore, type Champion } from '@lolcoach/shared';
import { openMemoryDb } from '../src/db';
import type { ParticipantRow } from '../src/meta/extract';
import { MetaService } from '../src/meta/provider';
import { MetaStore } from '../src/meta/store';

const row = (first3: string, win = true, startItems = '1055,2003'): ParticipantRow => ({
  championId: 777,
  role: 'MIDDLE',
  win,
  runePage: 'p',
  keystone: 1,
  shards: '1',
  spells: '4,14',
  boots: 3006,
  itemsFinal: [3031],
  enemyTags: [],
  startItems,
  first3,
  skillOrder: null,
  skillStart: null,
});

/** Partidas reales: el orden exacto casi nunca se repite (ninguna combinación llega sola a la muestra mínima). */
function seed(minSample = 30) {
  const store = new MetaStore(openMemoryDb(), { minSample });
  const combos: Array<[string, number]> = [
    ['3031>3036>3033', 14],
    ['3031>3036>3072', 11],
    ['3031>3046>3036', 9],
    ['3031>3036>3026', 8],
    ['3031>6676>3036', 7],
    ['6673>3031>3036', 6],
    ['3071>3031>3036', 4],
  ];
  let n = 0;
  for (const [key, count] of combos)
    for (let i = 0; i < count; i++)
      store.insertMatch(
        {
          matchId: `m${n++}`,
          platform: 'la2',
          patch: '16.23',
          queue: 420,
          duration: 1800,
          hasTimeline: true,
        },
        [row(key, i % 3 !== 0)],
      );
  store.aggregateAll();
  return store;
}

describe('core de la meta ítem por ítem (el bug: first3 entero nunca llegaba a la muestra)', () => {
  it('ninguna combinación exacta alcanza la muestra mínima…', () => {
    const store = seed();
    const exact = store.stats({ patch: '16.23', championId: 777, role: 'MIDDLE' }, 'first3', {
      onlyReliable: true,
    });
    expect(exact).toEqual([]);
  });

  it('…pero el core se arma voraz y es confiable (primer legendario con 59/59 partidas)', () => {
    const store = seed();
    const core = store.coreSlots({ patch: '16.23', championId: 777, role: 'MIDDLE' })!;
    expect(core.ids[0]).toBe(3031);
    expect(core.steps[0]!.games).toBeGreaterThanOrEqual(30);
    expect(core.reliable).toBe(true);
    expect(core.ids).toHaveLength(3);
    expect(core.rows).toBe(59);
  });

  it('MetaService.coreBuild lo expone al motor, y los iniciales salen de la moda', () => {
    const svc = new MetaService(seed(), () => '16.23');
    const provider = svc.forChampion(777, 'middle')!.provider;
    const q = { championKey: 777, position: 'middle', tags: [] as const };
    expect(provider.coreBuild?.(q)).toMatchObject({ reliable: true });
    expect(provider.coreBuild?.(q)?.ids[0]).toBe(3031);
    expect(provider.startItems?.(q)).toEqual([1055, 2003]);
  });

  it('con muestra mínima mayor que las partidas, no es confiable (cae a la plantilla)', () => {
    const svc = new MetaService(seed(100), () => '16.23');
    expect(svc.forChampion(777, 'middle')).toBeNull();
  });
});

describe('botas, situacionales y muestra por paso desde SQLite', () => {
  function seed2() {
    const store = new MetaStore(openMemoryDb(), { minSample: 10 });
    for (let i = 0; i < 40; i++)
      store.insertMatch(
        {
          matchId: `b${i}`,
          platform: 'la2',
          patch: '16.23',
          queue: 420,
          duration: 1800,
          hasTimeline: true,
        },
        [
          {
            ...row('3031>3036>3033', i % 2 === 0),
            boots: i < 28 ? 3047 : 3006,
            itemsFinal: i < 30 ? [3031, 3036, 3033, 3156] : [3031, 3036, 3033, 3026, 3139],
          },
        ],
      );
    store.aggregateAll();
    return store;
  }
  const q = { championKey: 777, position: 'middle', tags: [] as const };

  it('botas por defecto = la más jugada y ganadora con muestra', () => {
    const provider = new MetaService(seed2(), () => '16.23').forChampion(777, 'middle')!.provider;
    expect(provider.bootsDefault?.(q)).toMatchObject({ id: 3047, games: 28, reliable: true });
  });

  it('el pool de situacionales es lo que se termina construyendo (con su pickrate) y trae la muestra mínima', () => {
    const provider = new MetaService(seed2(), () => '16.23').forChampion(777, 'middle')!.provider;
    const pool = provider.situationalPool?.(q) ?? [];
    expect(pool.find((x) => x.id === 3156)).toMatchObject({ games: 30 });
    expect(pool.find((x) => x.id === 3026)!.pickrate).toBeCloseTo(0.25, 2);
    expect(provider.minSample).toBe(10);
  });

  it('el core trae la muestra de CADA paso', () => {
    const provider = new MetaService(seed2(), () => '16.23').forChampion(777, 'middle')!.provider;
    const core = provider.coreBuild?.(q);
    expect(core?.steps?.map((x) => [x.id, x.games])).toEqual([
      [3031, 40],
      [3036, 40],
      [3033, 40],
    ]);
  });
});

describe('comparación meta vs plantilla', () => {
  const champ = (id: string, tags: string[]): Champion => ({
    id,
    key: 1,
    name: id,
    title: '',
    tags,
    partype: '',
    info: { attack: 8, defense: 4, magic: 3, difficulty: 5 },
    icon: '',
  });
  it('cuenta coincidencias por puesto y distingue "otro puesto" de "fuera de la plantilla"', () => {
    const cmp = compareCore(champ('Yone', ['Fighter', 'Assassin']), [3031, 3046, 9999]);
    expect(cmp.archetype).toBe('crit_melee');
    expect(cmp.matches).toBe(2);
    expect(cmp.slots[2]).toMatchObject({ inSlotPool: false, inAnyPool: false });
    const other = compareCore(champ('Yone', ['Fighter', 'Assassin']), [3072, 3031, 3046]);
    expect(other.slots[0]).toMatchObject({ inSlotPool: false, inAnyPool: true });
    expect(other.matches).toBe(0);
    expect(other.slots[1]).toMatchObject({ inSlotPool: false, inAnyPool: true });
  });
});
