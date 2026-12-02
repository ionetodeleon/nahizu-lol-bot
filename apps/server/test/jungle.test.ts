import { describe, expect, it } from 'vitest';
import { JUNGLE_CAMPS } from '@lolcoach/shared';
import { CHAMPION_MAP, INDEX } from '../../../packages/shared/test/helpers/catalog';
import { openMemoryDb } from '../src/db';
import { participantRow, type ParticipantRow } from '../src/meta/extract';
import { MetaStore } from '../src/meta/store';
import { JungleRoutes } from '../src/jungle/service';
import type { Timeline } from '../src/riot/endpoints';
import { apMatch } from './helpers/meta-fixtures';

const camp = (id: string) => JUNGLE_CAMPS.camps.blue.find((c) => c.id === id)!;
const frames = (steps: Array<[string, number]>): Timeline => ({
  info: {
    frames: steps.map(([id, killed], i) => ({
      timestamp: (i + 1) * 60_000,
      events: [],
      participantFrames: {
        '2': { position: { x: camp(id).x, y: camp(id).y }, jungleMinionsKilled: killed },
      },
    })),
  },
});

describe('rutas de jungla en la recolección', () => {
  it('un jungla con timeline guarda su ruta y su lado; los demás roles no', () => {
    const m = apMatch('M1');
    const jg = m.info.participants.find((p) => p.participantId === 2)!; // Lee Sin, JUNGLE, equipo azul
    const tl = frames([
      ['blue', 3],
      ['gromp', 6],
      ['wolves', 9],
      ['raptors', 12],
      ['red', 15],
    ]);
    const row = participantRow(m, jg, {
      champions: CHAMPION_MAP,
      items: INDEX,
      timeline: tl,
      tagsByTeam: new Map(),
    });
    expect(row.jgRoute).toBe('blue:blue>gromp>wolves>raptors>red');
    const top = participantRow(m, m.info.participants[0]!, {
      champions: CHAMPION_MAP,
      items: INDEX,
      timeline: tl,
      tagsByTeam: new Map(),
    });
    expect(top.jgRoute).toBeUndefined();
    const sinTimeline = participantRow(m, jg, {
      champions: CHAMPION_MAP,
      items: INDEX,
      tagsByTeam: new Map(),
    });
    expect(sinTimeline.jgRoute).toBeUndefined();
  });
});

describe('JungleRoutes', () => {
  const row = (route: string, first: number | null, win: boolean): ParticipantRow => ({
    championId: 64,
    role: 'JUNGLE',
    win,
    runePage: 'p',
    keystone: 1,
    shards: '1',
    spells: '4,11',
    boots: 0,
    itemsFinal: [],
    enemyTags: [],
    startItems: null,
    first3: null,
    skillOrder: null,
    skillStart: null,
    jgRoute: route,
    jgFirst: first,
  });
  function seed(min = 30) {
    const store = new MetaStore(openMemoryDb(), { minSample: min });
    let n = 0;
    const add = (route: string, first: number, games: number, wins: number) => {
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
          [row(route, first + (i % 2), i < wins)],
        );
    };
    add('blue:blue>gromp>wolves>raptors>red>krugs', 3, 40, 24);
    add('blue:gromp>blue>red>krugs', 4, 20, 8);
    add('red:red>krugs>raptors>blue>wolves', 3, 25, 15);
    add('blue:raro>x', 3, 4, 4); // muy poca muestra: no entra
    store.aggregateAll();
    return store;
  }

  it('top rutas del lado pedido con su n, winrate y minuto típico del primer gank/cangrejo', () => {
    const r = new JungleRoutes(seed(), () => '16.23').routes(64, 'blue');
    expect(r.games).toBe(89);
    expect(r.routes.map((x) => [x.side, x.route.join('>'), x.games])).toEqual([
      ['blue', 'blue>gromp>wolves>raptors>red>krugs', 40],
      ['blue', 'gromp>blue>red>krugs', 20],
    ]);
    expect(r.routes[0]!.winrate).toBeCloseTo(0.6, 5);
    expect(r.routes[0]!.firstMin).toBe(3);
    // Sin lado: de los dos, la más jugada primero.
    expect(new JungleRoutes(seed(), () => '16.23').routes(64, null).routes[0]!.games).toBe(40);
    expect(
      new JungleRoutes(seed(), () => '16.23').routes(64, 'red').routes.map((x) => x.side),
    ).toEqual(['red']);
  });

  it('sin datos suficientes del campeón no devuelve rutas (no se muestra nada)', () => {
    const svc = new JungleRoutes(seed(200), () => '16.23');
    expect(svc.routes(64, 'blue').routes).toEqual([]);
    expect(svc.routes(999, 'blue').routes).toEqual([]);
  });
});
