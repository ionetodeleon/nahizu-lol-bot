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
    // Piso por paso = muestra mínima: el tercer legendario nunca llega a 30 partidas (14/11/8), así que el core es de 2.
    expect(core.ids).toEqual([3031, 3036]);
    expect(core.steps[1]!.games).toBe(33);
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

describe('ranuras 4–6 desde SQLite (orden de compra de hasta 6 legendarios)', () => {
  function seedSlots() {
    const store = new MetaStore(openMemoryDb(), { minSample: 10 });
    // 40 partidas: core 3031>3036>3033; la 4.ª ranura: Serylda (20, gana 15), Sanguinaria (12, gana 8), Guardián (8, gana 3)
    const slot4: Array<[number, number, number]> = [
      [6694, 20, 15],
      [3072, 12, 8],
      [3026, 8, 3],
    ];
    let n = 0;
    for (const [item, games, wins] of slot4)
      for (let i = 0; i < games; i++)
        store.insertMatch(
          {
            matchId: `s${n++}`,
            platform: 'la2',
            patch: '16.23',
            queue: 420,
            duration: 1800,
            hasTimeline: true,
          },
          [row(`3031>3036>3033>${item}>3156>3139`, i < wins)],
        );
    store.aggregateAll();
    return store;
  }
  const q = { championKey: 777, position: 'middle', tags: [] as const };

  it('el core sigue siendo de los 3 primeros aunque se guarden 6', () => {
    const p = new MetaService(seedSlots(), () => '16.23').forChampion(777, 'middle')!.provider;
    expect(p.coreBuild?.(q)?.ids).toEqual([3031, 3036, 3033]);
  });

  it('cada ranura trae sus opciones con n, winrate y participación (ordenadas por uso)', () => {
    const p = new MetaService(seedSlots(), () => '16.23').forChampion(777, 'middle')!.provider;
    const s4 = p.slotOptions!(4, q)!;
    expect(s4.map((o) => o.id)).toEqual([6694, 3072, 3026]);
    expect(s4[0]).toMatchObject({ games: 20, reliable: true });
    expect(s4[0]!.winrate).toBeCloseTo(0.75, 2);
    expect(s4[0]!.share).toBeCloseTo(0.5, 2);
    expect(s4[2]).toMatchObject({ games: 8, reliable: false }); // menos que la muestra mínima: preliminar
    expect(p.slotOptions!(5, q)!.map((o) => o.id)).toEqual([3156]);
    expect(p.slotOptions!(6, q)!.map((o) => o.id)).toEqual([3139]);
    expect(p.slotOptions!(3, q)).toBeUndefined(); // las ranuras 1–3 son el core
  });

  it('las ranuras viajan en la meta publicada y funcionan en una instalación sin partidas', async () => {
    const { buildMetaFile, importMetaFile } = await import('../src/meta/share');
    const author = seedSlots();
    const file = buildMetaFile(author, '16.23', 'standard', { minSample: 10 });
    expect(file.groups[0]!.rows.some((r) => r[0] === 'slot_item')).toBe(true);
    const friend = new MetaStore(openMemoryDb(), { minSample: 10 });
    importMetaFile(friend.database(), file);
    const p = new MetaService(friend, () => '16.23').forChampion(777, 'middle')!.provider;
    expect(p.slotOptions!(4, q)!.map((o) => o.id)).toEqual([6694, 3072, 3026]);
  });
});
