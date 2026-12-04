import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BUILD_CONFIG,
  buildAdvice,
  createItemIndex,
  type Item,
  type MetaProvider,
} from '../src';
import {
  COMPS,
  REAL_CHAMPION_MAP,
  REAL_CHAMPS as C,
  REAL_ITEMS,
  rplayer,
  rsnapshot,
} from './helpers/catalog-real';

/** Dos legendarios que COMPARTEN la Espada larga: el núcleo de la meta (Colmillo: Espada larga + Picacha) y uno coherente pero fuera del core (Hubris: Puñal + Espada larga). */
const recipes: Record<number, number[]> = {
  6676: [1036, 1037],
  6697: [3134, 1036],
  3139: [1036, 1037],
};
const ITEMS: Item[] = REAL_ITEMS.map((i) => (recipes[i.id] ? { ...i, from: recipes[i.id]! } : i));
const INDEX = createItemIndex(ITEMS);
const base = { champions: REAL_CHAMPION_MAP, items: INDEX };

const metaCore: MetaProvider = {
  itemStat: () => undefined,
  minSample: 30,
  coreBuild: () => ({ ids: [6676, 3031, 3036], games: 100, winrate: 0.55, reliable: true }),
};
const at = (
  ids: number[],
  over: { previous?: Parameters<typeof buildAdvice>[0]['previous']; time?: number } = {},
) =>
  buildAdvice({
    ...base,
    snapshot: rsnapshot(rplayer(C.Samira, { ids, position: 'bottom' }), COMPS.mixed(), {
      time: over.time ?? 300,
      gold: 400,
    }),
    meta: metaCore,
    previous: over.previous,
  });

describe('camino empezado que solo COMPARTE componentes con el core: se sigue el core', () => {
  it('con la Espada larga (la usan los dos) la recomendación es el core de la meta, sin "Seguís el camino de…"', () => {
    const a = at([1055, 1036]);
    expect(a.build?.stage).toBe('core');
    expect(a.next?.item.id).toBe(6676);
    expect(a.build?.notes.join(' ')).not.toMatch(/Seguís el camino/);
  });

  it('con un componente que SOLO lleva al otro ítem (Puñal serrado) y va claramente más adelantado, sí cambia (con aviso)', () => {
    const a = at([1055, 1036, 3134]);
    expect([6696, 6697]).toContain(a.next?.item.id); // los dos se arman con Puñal serrado + Espada larga
    expect(a.build?.notes.join(' ')).toMatch(/Seguís el camino de/);
  });

  it('no oscila al ir comprando: Espada larga → Espada larga + Picacha → …, siempre el core', () => {
    const seq = [[1055], [1055, 1036], [1055, 1036, 1037], [1055, 1036, 1037, 1018]].map(
      (ids) => at(ids).next?.item.id,
    );
    expect(new Set(seq)).toEqual(new Set([6676]));
  });
});

describe('histéresis: el objetivo anterior se mantiene salvo ventaja clara o cambio de etapa', () => {
  const owned = [3031, 3072, 6676, 3006]; // 3 legendarios + botas: etapa de situacionales
  // Con esta partida las opciones son Maw (91), Mercurial (80), Dominik (71)…: Mercurial va 11 puntos abajo.
  const run = (over: Partial<Parameters<typeof buildAdvice>[0]> = {}) =>
    buildAdvice({
      ...base,
      snapshot: rsnapshot(rplayer(C.Samira, { ids: owned, position: 'bottom' }), COMPS.ap(), {
        time: 1500,
        gold: 4000,
      }),
      topN: 40,
      ...over,
    });
  const prevMercurial = {
    itemId: 3139,
    stage: 'situational' as const,
    coreIndex: null as number | null,
  };

  it('sin objetivo anterior gana la mejor opción', () => {
    const a = run();
    expect(a.build?.stage).toBe('situational');
    expect(a.next?.item.id).toBe(3156);
  });

  it('si la nueva opción gana por MENOS del margen, se queda con la que ya recomendaba', () => {
    const gap =
      run().build!.options[0]!.score - run().build!.options.find((o) => o.item.id === 3139)!.score;
    expect(gap).toBeGreaterThan(0);
    const held = run({
      previous: prevMercurial,
      buildConfig: { ...DEFAULT_BUILD_CONFIG, switchMargin: gap + 1 },
    });
    expect(held.next?.item.id).toBe(3139);
    expect(held.build!.options[0]!.item.id).toBe(3139);
  });

  it('si el jugador completó OTRO legendario (cambió la ranura), el objetivo anterior no se arrastra aunque la diferencia sea chica', () => {
    const gap =
      run().build!.options[0]!.score - run().build!.options.find((o) => o.item.id === 3139)!.score;
    const cfg = { ...DEFAULT_BUILD_CONFIG, switchMargin: gap + 1 };
    // Misma ranura (3 legendarios completos cuando se recomendó Mercurial): se mantiene.
    expect(
      run({ previous: { ...prevMercurial, completed: 3 }, buildConfig: cfg }).next?.item.id,
    ).toBe(3139);
    // Se recomendó con 2 legendarios y ahora tiene 3 (compró otro): ya no vale, toma la mejor opción de la nueva ranura.
    expect(
      run({ previous: { ...prevMercurial, completed: 2 }, buildConfig: cfg }).next?.item.id,
    ).toBe(3156);
  });

  it('si ya empezó (componentes) OTRO legendario coherente en las ranuras 4–6, ese pasa a ser el ítem de la ranura y avisa', () => {
    const a = run({
      snapshot: rsnapshot(
        rplayer(C.Samira, { ids: [...owned, 1036, 1037], position: 'bottom' }),
        COMPS.ap(),
        { time: 1500, gold: 300 },
      ),
      previous: { itemId: 3156, stage: 'situational', coreIndex: null, completed: 3 },
    });
    expect(a.build?.stage).toBe('situational');
    expect(a.next?.item.id).toBe(3139);
    expect(a.build?.notes.join(' ')).toMatch(/Seguís el camino de/);
  });

  it('si gana por un margen claro (o igual al margen), cambia', () => {
    const gap =
      run().build!.options[0]!.score - run().build!.options.find((o) => o.item.id === 3139)!.score;
    for (const margin of [gap, gap - 1, 0])
      expect(
        run({
          previous: prevMercurial,
          buildConfig: { ...DEFAULT_BUILD_CONFIG, switchMargin: margin },
        }).next?.item.id,
        `margen ${margin}`,
      ).toBe(3156);
  });

  it('un cambio de etapa reinicia: el objetivo anterior de otra etapa no se arrastra', () => {
    const a = run({ previous: { itemId: 6676, stage: 'core', coreIndex: 1 } });
    expect(a.build?.stage).toBe('situational');
    expect(a.next?.item.id).toBe(3156);
  });

  it('si el objetivo anterior ya no es una opción (lo compraste), no se fuerza', () => {
    const a = run({ previous: { itemId: 3026 + 9999, stage: 'situational', coreIndex: null } });
    expect(a.next?.item.id).toBe(3156);
  });

  it('estable en una secuencia: con el MISMO estado, repetir la recomendación anterior no cambia nada', () => {
    let prev: typeof prevMercurial | undefined;
    const seen: number[] = [];
    for (let i = 0; i < 5; i++) {
      const a = run(prev ? { previous: prev } : {});
      seen.push(a.next!.item.id);
      prev = {
        itemId: a.next!.item.id,
        stage: a.build!.stage as 'situational',
        coreIndex: a.build!.coreIndex ?? 3,
      };
    }
    expect(new Set(seen).size).toBe(1);
  });
});
