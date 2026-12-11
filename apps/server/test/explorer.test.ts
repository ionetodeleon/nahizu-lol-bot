import { describe, expect, it } from 'vitest';
import { openMemoryDb } from '../src/db';
import type { ParticipantRow } from '../src/meta/extract';
import { MetaStore } from '../src/meta/store';
import { ChampionExplorer } from '../src/explorer/service';

const row = (
  championId: number,
  role: string,
  win: boolean,
  o: Partial<ParticipantRow> = {},
): ParticipantRow => ({
  championId,
  role,
  win,
  runePage: '8000:8010,9111,9104,8299|8200:8226,8210|5005,5008,5011',
  keystone: 8010,
  shards: '5005,5008,5011',
  spells: '4,14',
  boots: 3006,
  itemsFinal: [3031],
  enemyTags: [],
  startItems: '1055,2003',
  first3: '3031>3036>3033>6694>3026',
  skillOrder: 'Q>E>W',
  skillStart: 'QEW',
  opponent: 134,
  ...o,
});

function seed() {
  const store = new MetaStore(openMemoryDb(), { minSample: 10 });
  let n = 0;
  const add = (
    champ: number,
    role: string,
    games: number,
    wins: number,
    o: Partial<ParticipantRow> = {},
  ) => {
    for (let i = 0; i < games; i++)
      store.insertMatch(
        {
          matchId: `m${n++}`,
          platform: 'la2',
          patch: '16.23',
          queue: 420,
          duration: 1800,
          hasTimeline: true,
        },
        [row(champ, role, i < wins, o)],
      );
  };
  add(777, 'MIDDLE', 40, 24); // Yone 60 %
  add(134, 'MIDDLE', 40, 18); // Syndra 45 %
  add(222, 'BOTTOM', 40, 22); // Jinx
  add(5, 'TOP', 4, 4); // muy pocas partidas: no entra a la tier list
  store.aggregateAll();
  return store;
}

describe('ChampionExplorer', () => {
  it('tier list: solo con muestra mínima, ordenada por winrate y con el uso en el rol; filtra por rol', () => {
    const ex = new ChampionExplorer(seed(), () => '16.23');
    const all = ex.tierList('standard', null);
    expect(all.patch).toBe('16.23');
    expect(all.rows.map((r) => r.championId)).toEqual([777, 222, 134]);
    expect(all.rows[0]).toMatchObject({ role: 'MIDDLE', games: 40, winrate: 0.6 });
    expect(all.rows[0]!.share).toBeCloseTo(0.5, 5); // 40 de las 80 partidas de mid
    expect(ex.tierList('standard', 'BOTTOM').rows.map((r) => r.championId)).toEqual([222]);
    expect(ex.tierList('high_elo', null).rows).toEqual([]);
  });

  it('perfiles con datos y parche: si el vigente no tiene, usa el más nuevo que sí', () => {
    const ex = new ChampionExplorer(seed(), () => '16.24');
    expect(ex.profiles()).toEqual([{ profile: 'standard', patch: '16.23', games: 124 }]);
    expect(ex.tierList('standard', null).patch).toBe('16.23');
  });

  it('detalle: runas, hechizos, core, botas, ranuras, habilidades y emparejamientos con su muestra', () => {
    const ex = new ChampionExplorer(seed(), () => '16.23');
    const d = ex.detail(777, 'MIDDLE', 'standard');
    expect(d).toMatchObject({ games: 40, winrate: 0.6, patch: '16.23' });
    expect(d.runePages[0]).toMatchObject({ games: 40 });
    expect(d.spells[0]!.key).toBe('4,14');
    expect(d.startItems[0]!.key).toBe('1055,2003');
    expect(d.core.map((c) => [c.step, c.key])).toEqual([
      [1, '3031'],
      [2, '3036'],
      [3, '3033'],
    ]);
    expect(d.boots[0]!.key).toBe('3006');
    expect(d.slots.map((s) => [s.slot, s.options[0]?.key])).toEqual([
      [4, '6694'],
      [5, '3026'],
      [6, undefined],
    ]);
    expect(d.skillOrder[0]!.key).toBe('Q>E>W');
    expect(d.bestMatchups[0]).toMatchObject({ key: '134', games: 40 });
    // Un campeón sin datos devuelve ceros, no rompe.
    expect(ex.detail(999, 'TOP', 'standard').games).toBe(0);
  });

  it('cara a cara: win rate y n contra cada rival; sin datos → games 0; muestra chica → no fiable', () => {
    const ex = new ChampionExplorer(seed(), () => '16.23');
    const r = ex.matchupsVs(777, 'MIDDLE', [134, 999], 'standard');
    expect(r.minSample).toBe(10);
    expect(r.rows[0]).toMatchObject({ opponentId: 134, games: 40, reliable: true });
    expect(r.rows[0]!.winrate).toBeCloseTo(0.6, 5);
    expect(r.rows[1]).toEqual({ opponentId: 999, games: 0, winrate: 0, reliable: false });
    // Campeón sin partidas en el rol: todo en cero, sin romper.
    expect(ex.matchupsVs(5, 'MIDDLE', [134], 'standard').rows[0]!.games).toBe(0);
  });

  it('camino de habilidades: el más común nivel por nivel, con n y win rate; sin timelines → null', () => {
    const store = new MetaStore(openMemoryDb(), { minSample: 10 });
    let n = 0;
    const add = (patch: string, games: number, seq: string | null) => {
      for (let i = 0; i < games; i++)
        store.insertMatch(
          {
            matchId: `s${n++}`,
            platform: 'la2',
            patch,
            queue: 420,
            duration: 1800,
            hasTimeline: true,
          },
          [row(777, 'MIDDLE', i % 2 === 0, { skillSeq: seq })],
        );
    };
    add('16.23', 20, 'QWEQQRQWQWRWWEEREE');
    add('16.23', 6, 'QEWQQRQEQEREEWWRWW');
    add('16.22', 12, null);
    store.aggregateAll();
    const ex = new ChampionExplorer(store, () => '16.23');
    const path = ex.detail(777, 'MIDDLE', 'standard').skillPath!;
    expect(path.map((s) => s.letter).join('')).toBe('QWEQQRQWQWRWWEEREE');
    expect(path[0]).toMatchObject({ level: 1, games: 26 });
    expect(path[1]).toMatchObject({ level: 2, letter: 'W', games: 20, winrate: 0.5 });
    // El parche anterior no tiene secuencias: no inventa nada.
    expect(ex.detail(777, 'MIDDLE', 'standard', 'previous').skillPath).toBeNull();
  });

  it('High elo sin 3+ niveles con muestra: usa el orden de Estándar y lo avisa; con muestra, el propio', () => {
    const store = new MetaStore(openMemoryDb(), { minSample: 10 });
    let n = 0;
    const add = (
      champ: number,
      games: number,
      seq: string,
      profiles: Array<'standard' | 'high_elo'>,
    ) => {
      for (let i = 0; i < games; i++)
        store.insertMatch(
          {
            matchId: `h${n++}`,
            platform: 'la2',
            patch: '16.23',
            queue: 420,
            duration: 1800,
            hasTimeline: true,
          },
          [row(champ, 'MIDDLE', i % 2 === 0, { skillSeq: seq })],
          { profiles },
        );
    };
    // 777: Estándar con muestra (20), High elo con apenas 4 partidas (hay camino, pero sin muestra).
    add(777, 20, 'QWEQQRQWQWRWWEEREE', ['standard']);
    add(777, 4, 'WQEWWRWQWQRQQEERE', ['high_elo']);
    // 134: High elo con muestra propia (12) y Estándar con otro orden.
    add(134, 12, 'EQWEERE', ['high_elo']);
    add(134, 20, 'QWEQQRQ', ['standard']);
    store.aggregateAll();
    const ex = new ChampionExplorer(store, () => '16.23');
    const fb = ex.detail(777, 'MIDDLE', 'high_elo');
    expect(fb.skillPathSource).toBe('standard');
    expect(
      fb
        .skillPath!.map((x) => x.letter)
        .join('')
        .slice(0, 6),
    ).toBe('QWEQQR');
    const own = ex.detail(134, 'MIDDLE', 'high_elo');
    expect(own.skillPathSource).toBe('profile');
    expect(own.skillPath!.map((x) => x.letter).join('')).toBe('EQWEERE');
    // Estándar nunca usa el respaldo.
    expect(ex.detail(777, 'MIDDLE', 'standard').skillPathSource).toBe('profile');
  });

  it('parche anterior: lista los dos y filtra la tier list con los agregados conservados', () => {
    const store = new MetaStore(openMemoryDb(), { minSample: 10 });
    let n = 0;
    for (const [patch, wins] of [
      ['16.22', 10],
      ['16.23', 20],
    ] as const)
      for (let i = 0; i < 30; i++)
        store.insertMatch(
          {
            matchId: `p${n++}`,
            platform: 'la2',
            patch,
            queue: 420,
            duration: 1800,
            hasTimeline: true,
          },
          [row(777, 'MIDDLE', i < wins)],
        );
    store.aggregateAll();
    const ex = new ChampionExplorer(store, () => '16.23');
    expect(ex.patchOptions('standard')).toEqual([
      { id: 'current', patch: '16.23' },
      { id: 'previous', patch: '16.22' },
    ]);
    expect(ex.tierList('standard', null, 'current').rows[0]!.winrate).toBeCloseTo(20 / 30, 5);
    const prev = ex.tierList('standard', null, 'previous');
    expect(prev.patch).toBe('16.22');
    expect(prev.rows[0]!.winrate).toBeCloseTo(10 / 30, 5);
    expect(ex.detail(777, 'MIDDLE', 'standard', 'previous').patch).toBe('16.22');
  });
});
