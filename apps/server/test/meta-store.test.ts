import { beforeEach, describe, expect, it } from 'vitest';
import { openMemoryDb, type Db } from '../src/db';
import type { ParticipantRow } from '../src/meta/extract';
import { MetaStore } from '../src/meta/store';
import { comparePatches, makeStat, wilsonLowerBound } from '../src/meta/stats';

const row = (o: Partial<ParticipantRow> = {}): ParticipantRow => ({
  championId: 777,
  role: 'MIDDLE',
  win: true,
  runePage: 'pagA',
  keystone: 8010,
  shards: '5005,5008,5011',
  spells: '4,14',
  boots: 3047,
  itemsFinal: [3031, 3156],
  enemyTags: ['ap_heavy'],
  startItems: '1036,2003',
  first3: '3031>3156',
  skillOrder: 'Q>E>W',
  skillStart: 'QEW',
  ...o,
});
const base = { platform: 'la2', patch: '16.23', queue: 420, duration: 1800, hasTimeline: true };
let db: Db;
let store: MetaStore;
beforeEach(() => {
  db = openMemoryDb();
  store = new MetaStore(db, { minSample: 3, now: () => 1_000_000 });
});
const G = { patch: '16.23', championId: 777, role: 'MIDDLE' };

describe('Wilson y parches', () => {
  it('penaliza las muestras chicas: 3/3 vale menos que 300/500 y 2/2 menos que 40/60', () => {
    expect(wilsonLowerBound(3, 3)).toBeLessThan(wilsonLowerBound(300, 500));
    expect(wilsonLowerBound(2, 2)).toBeLessThan(wilsonLowerBound(40, 60));
    expect(wilsonLowerBound(0, 0)).toBe(0);
    expect(wilsonLowerBound(50, 100)).toBeGreaterThan(0.39);
    expect(wilsonLowerBound(50, 100)).toBeLessThan(0.5);
  });
  it('el límite crece con la muestra a igual winrate', () => {
    expect(wilsonLowerBound(60, 100)).toBeGreaterThan(wilsonLowerBound(6, 10));
  });
  it('makeStat calcula winrate, pickrate y confiabilidad', () => {
    expect(makeStat('k', 40, 22, 200, 30)).toMatchObject({
      winrate: 0.55,
      pickrate: 0.2,
      reliable: true,
    });
    expect(makeStat('k', 10, 9, 200, 30).reliable).toBe(false);
  });
  it('compara parches numéricamente (16.9 < 16.10)', () => {
    expect(comparePatches('16.9', '16.10')).toBeLessThan(0);
    expect(comparePatches('16.23', '16.23')).toBe(0);
    expect(['16.10', '16.9', '15.24'].sort(comparePatches)).toEqual(['15.24', '16.9', '16.10']);
  });
});

describe('MetaStore — escritura y deduplicación', () => {
  it('inserta la partida y devuelve los grupos tocados; una partida ya vista se ignora', () => {
    const groups = store.insertMatch({ ...base, matchId: 'LA2_1' }, [
      row(),
      row({ championId: 134, win: false }),
    ]);
    expect(groups).toHaveLength(2);
    expect(store.hasMatch('LA2_1')).toBe(true);
    expect(store.insertMatch({ ...base, matchId: 'LA2_1' }, [row()])).toEqual([]);
    expect(store.summary()).toMatchObject({ matches: 1, used: 1, participants: 2 });
  });

  it('las descartadas quedan registradas con su motivo (no se vuelven a pedir) y sin participantes', () => {
    store.insertMatch({ ...base, matchId: 'LA2_2', skipped: 'remake' }, []);
    expect(store.hasMatch('LA2_2')).toBe(true);
    expect(store.summary()).toMatchObject({ matches: 1, used: 0, skipped: 1, participants: 0 });
  });

  it('no guarda participantes sin rol asignado', () => {
    store.insertMatch({ ...base, matchId: 'LA2_3' }, [row({ role: '' })]);
    expect(store.summary().participants).toBe(0);
  });

  it('una falla a mitad de la transacción no deja la partida a medias', () => {
    expect(() =>
      store.insertMatch({ ...base, matchId: 'LA2_4' }, [
        row(),
        { ...row(), itemsFinal: undefined as never },
      ]),
    ).toThrow();
    expect(store.hasMatch('LA2_4')).toBe(false);
  });

  it('jugadores: alta, pendientes por antigüedad y marcado como revisado', () => {
    store.upsertPlayers('la2', 'CHALLENGER', ['a', 'b']);
    store.upsertPlayers('la2', 'MASTER', ['b', 'c']); // b cambia de liga, no se duplica
    expect(
      store
        .duePlayers('la2', 0, 10)
        .map((p) => p.puuid)
        .sort(),
    ).toEqual(['a', 'b', 'c']);
    store.markChecked('la2', 'a');
    expect(
      store
        .duePlayers('la2', 60_000, 10)
        .map((p) => p.puuid)
        .sort(),
    ).toEqual(['b', 'c']); // a se revisó hace 0 ms
    expect(store.duePlayers('kr', 0, 10)).toEqual([]);
  });

  it('kv guarda y pisa valores', () => {
    store.kvSet('x', '1');
    store.kvSet('x', '2');
    expect(store.kvGet('x')).toBe('2');
    expect(store.kvGet('nada')).toBeUndefined();
  });
});

describe('MetaStore — agregación', () => {
  beforeEach(() => {
    // 10 partidas: 6 con página A (5 victorias), 4 con página B (1 victoria); 8 vs AP pesado, 2 sin etiqueta
    for (let i = 0; i < 10; i++) {
      const a = i < 6;
      store.insertMatch({ ...base, matchId: `M${i}` }, [
        row({
          runePage: a ? 'pagA' : 'pagB',
          win: a ? i < 5 : i === 6,
          itemsFinal: a ? [3031, 3156] : [3031],
          enemyTags: i < 8 ? ['ap_heavy'] : [],
          skillOrder: i % 2 ? 'Q>E>W' : 'Q>W>E',
        }),
      ]);
    }
    store.aggregateAll();
  });

  it('total y winrate/pickrate de páginas de runas', () => {
    expect(store.total(G)).toEqual({ games: 10, wins: 6 });
    const pages = store.stats(G, 'rune_page');
    const a = pages.find((p) => p.key === 'pagA')!;
    const b = pages.find((p) => p.key === 'pagB')!;
    expect(a).toMatchObject({ games: 6, wins: 5, pickrate: 0.6, reliable: true });
    expect(a.winrate).toBeCloseTo(5 / 6, 5);
    expect(b).toMatchObject({ games: 4, wins: 1, pickrate: 0.4 });
    expect(pages[0]!.key).toBe('pagA'); // ordenadas por Wilson
  });

  it('ítems: winrate base y según el rasgo del rival (ap_heavy)', () => {
    const base = store.stats(G, 'item').find((s) => s.key === '3156')!;
    expect(base).toMatchObject({ games: 6, wins: 5 });
    const vsAp = store.stats(G, 'item', { ctx: 'ap_heavy' }).find((s) => s.key === '3156')!;
    expect(vsAp.games).toBe(6); // las 6 partidas con 3156 son las primeras, todas vs AP
    expect(store.stats(G, 'item', { ctx: 'tanky' })).toEqual([]);
  });

  it('otras categorías: runa clave, fragmentos, hechizos, botas, iniciales, orden de legendarios y de habilidades', () => {
    for (const c of [
      'keystone',
      'shards',
      'spells',
      'boots',
      'start_items',
      'first3',
      'skill_start',
    ] as const)
      expect(store.stats(G, c)).toHaveLength(1);
    expect(store.stats(G, 'keystone')[0]).toMatchObject({ key: '8010', games: 10 });
    expect(
      store
        .stats(G, 'skill_order')
        .map((s) => s.key)
        .sort(),
    ).toEqual(['Q>E>W', 'Q>W>E']);
  });

  it('un campeón/rol sin partidas devuelve vacío', () => {
    expect(store.stats({ ...G, championId: 1 }, 'rune_page')).toEqual([]);
    expect(store.total({ ...G, championId: 1 })).toEqual({ games: 0, wins: 0 });
  });

  it('reagregar es idempotente (no duplica)', () => {
    store.aggregateAll();
    store.aggregateAll();
    expect(store.total(G).games).toBe(10);
    expect(store.stats(G, 'rune_page').reduce((a, s) => a + s.games, 0)).toBe(10);
  });

  it('topRunePages devuelve solo páginas con muestra suficiente, mejor primero', () => {
    const s = new MetaStore(db, { minSample: 5 });
    expect(s.topRunePages(G, 5).map((p) => p.key)).toEqual(['pagA']); // pagB tiene 4 < 5
    expect(s.topRunePages(G, 5)[0]!.reliable).toBe(true);
    expect(new MetaStore(db, { minSample: 50 }).topRunePages(G)).toEqual([]);
  });

  it('un grupo se reagrega solo (los demás no se tocan)', () => {
    store.insertMatch({ ...base, matchId: 'X1' }, [row({ championId: 134, role: 'MIDDLE' })]);
    store.aggregateGroup({ patch: '16.23', championId: 134, role: 'MIDDLE' });
    expect(store.total({ patch: '16.23', championId: 134, role: 'MIDDLE' }).games).toBe(1);
    expect(store.total(G).games).toBe(10);
  });
});

describe('MetaStore — parche vigente o anterior', () => {
  const addGames = (patch: string, n: number) => {
    for (let i = 0; i < n; i++)
      store.insertMatch({ ...base, patch, matchId: `${patch}-${i}` }, [row({ win: i % 2 === 0 })]);
    store.aggregateAll();
  };

  it('con muestra suficiente en el parche actual lo usa, sin fallback', () => {
    addGames('16.23', 5);
    expect(store.resolvePatch(777, 'MIDDLE', '16.23')).toMatchObject({
      patch: '16.23',
      games: 5,
      fallback: false,
    });
  });

  it('sin muestra en el actual cae al parche anterior y lo marca (para el aviso de la UI)', () => {
    addGames('16.22', 8);
    addGames('16.23', 1);
    // 1 partida del actual no alcanza: se suman los DOS últimos parches (nunca más).
    expect(store.resolvePatch(777, 'MIDDLE', '16.23')).toEqual({
      patch: '16.23',
      alsoPatch: '16.22',
      games: 9,
      fallback: true,
      currentPatch: '16.23',
      currentGames: 1,
    });
  });

  it('sin datos del actual usa el anterior solo; con tres parches flacos no baja a uno viejo', () => {
    addGames('16.22', 8);
    expect(store.resolvePatch(777, 'MIDDLE', '16.23')).toMatchObject({
      patch: '16.22',
      games: 8,
      fallback: true,
    });
    const s2 = new MetaStore(openMemoryDb(), { minSample: 5 });
    for (const [patch, n] of [
      ['16.21', 9],
      ['16.22', 2],
      ['16.23', 2],
    ] as const)
      for (let i = 0; i < n; i++)
        s2.insertMatch({ ...base, patch, matchId: `${patch}-${i}` }, [row({ win: i % 2 === 0 })]);
    s2.aggregateAll();
    // 16.23 (2) + 16.22 (2) = 4 < 5 y 16.21 NO se mezcla: sin parche usable.
    expect(s2.resolvePatch(777, 'MIDDLE', '16.23')).toBeNull();
  });

  it('elige el anterior MÁS RECIENTE con muestra y nunca uno posterior al actual', () => {
    addGames('16.9', 5);
    addGames('16.10', 5);
    addGames('16.24', 9);
    expect(store.resolvePatch(777, 'MIDDLE', '16.11')?.patch).toBe('16.10'); // 16.10 > 16.9 numéricamente
    expect(store.resolvePatch(777, 'MIDDLE', '16.10')?.patch).toBe('16.10');
  });

  it('si ningún parche alcanza la muestra → null (la app cae a la heurística)', () => {
    addGames('16.22', 2);
    expect(store.resolvePatch(777, 'MIDDLE', '16.23')).toBeNull();
    expect(store.resolvePatch(999, 'TOP', '16.23')).toBeNull();
  });
});
