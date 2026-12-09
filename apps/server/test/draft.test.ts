import { describe, expect, it } from 'vitest';
import type { ChampSelectState, DraftAdvice } from '@lolcoach/shared';
import { CHAMPS, CHAMPION_MAP } from '../../../packages/shared/test/helpers/catalog';
import { DraftService } from '../src/draft/service';
import { openMemoryDb } from '../src/db';
import { duoPartner, laneOpponent, type ParticipantRow } from '../src/meta/extract';
import { MetaStore } from '../src/meta/store';
import { apMatch } from './helpers/meta-fixtures';

describe('emparejamientos y sinergias en la recolección', () => {
  it('saca el rival de línea (misma posición, otro equipo) y el compañero de dúo', () => {
    const m = apMatch('M1');
    const yone = m.info.participants.find((p) => p.championName === 'Yone')!; // MIDDLE
    expect(laneOpponent(m, yone)).toBe(CHAMPS.Syndra!.key); // Syndra es la mid rival
    expect(duoPartner(m, yone)).toBe(64); // la jungla aliada (Lee Sin) es su dúo
    const jinx = m.info.participants.find((p) => p.championName === 'Jinx')!;
    expect(duoPartner(m, jinx)).toBe(16); // Soraka, el soporte
    const noRole = { ...yone, teamPosition: '' };
    expect(laneOpponent(m, noRole)).toBe(0);
  });

  it('la tabla de agregados guarda el emparejamiento y la sinergia con su winrate', () => {
    const store = new MetaStore(openMemoryDb(), { minSample: 10 });
    const row = (win: boolean, opponent: number): ParticipantRow => ({
      championId: 777,
      role: 'MIDDLE',
      win,
      runePage: 'p',
      keystone: 1,
      shards: '1',
      spells: '4,14',
      boots: 0,
      itemsFinal: [],
      enemyTags: [],
      startItems: null,
      first3: null,
      skillOrder: null,
      skillStart: null,
      opponent,
      partner: 64,
    });
    for (let i = 0; i < 20; i++)
      store.insertMatch(
        {
          matchId: `m${i}`,
          platform: 'la2',
          patch: '16.23',
          queue: 420,
          duration: 1800,
          hasTimeline: false,
        },
        [row(i < 14, 134)],
      );
    store.aggregateAll();
    const g = { patch: '16.23', championId: 777, role: 'MIDDLE' };
    expect(store.rate(g, 'matchup', '134')).toEqual({ games: 20, wins: 14 });
    expect(store.rate(g, 'synergy', '64')).toEqual({ games: 20, wins: 14 });
    expect(store.rate(g, 'matchup', '999')).toBeNull();
    expect(store.roleTable('16.23', 'MIDDLE')).toEqual([{ championId: 777, games: 20, wins: 14 }]);
    expect(store.latestPatchWithData()).toBe('16.23');
  });
});

describe('DraftService', () => {
  const cs = (over: Partial<ChampSelectState> = {}): ChampSelectState => ({
    phase: 'BAN_PICK',
    localCellId: 0,
    myTeam: [],
    theirTeam: [],
    myChampionId: 0,
    myChampionLocked: false,
    myPosition: 'middle',
    laneOpponentChampionId: null,
    bans: [],
    enemyRoles: [],
    laneOpponents: [],
    queueId: 420,
    mySide: null,
    timer: null,
    ...over,
  });

  it('publica sugerencias con la meta y el pool, y se retira al salir del champ select y en ARAM', async () => {
    const store = new MetaStore(openMemoryDb(), { minSample: 10 });
    for (const [champ, games, wins] of [
      [777, 40, 20],
      [134, 40, 26],
    ] as const)
      for (let i = 0; i < games; i++)
        store.insertMatch(
          {
            matchId: `${champ}-${i}`,
            platform: 'la2',
            patch: '16.23',
            queue: 420,
            duration: 1800,
            hasTimeline: false,
          },
          [
            {
              championId: champ,
              role: 'MIDDLE',
              win: i < wins,
              runePage: 'p',
              keystone: 1,
              shards: '1',
              spells: '4,14',
              boots: 0,
              itemsFinal: [],
              enemyTags: [],
              startItems: null,
              first3: null,
              skillOrder: null,
              skillStart: null,
            },
          ],
        );
    store.aggregateAll();
    const published: Array<DraftAdvice | null> = [];
    const state = { setDraft: (a: DraftAdvice | null) => published.push(a) } as never;
    const svc = new DraftService({
      state,
      store,
      champions: () => [...CHAMPION_MAP.values()],
      currentPatch: () => '16.23',
      profile: () => 'standard',
      player: async () => null,
      minSample: 10,
      log: { warn() {} },
    });
    svc.onChampSelect(cs());
    await new Promise((r) => setTimeout(r, 20));
    const advice = published.at(-1)!;
    expect(advice.phase).toBe('ban');
    expect(advice.role).toBe('middle');
    expect(advice.picks[0]!.championName).toBe('Syndra'); // 65 % contra 50 %
    expect(advice.notes.join(' ')).toMatch(/pool/);
    // El mismo estado no recalcula; una elección nueva sí y pasa a la fase de picks.
    const n = published.length;
    svc.onChampSelect(cs());
    expect(published.length).toBe(n);
    svc.onChampSelect(
      cs({
        theirTeam: [
          {
            cellId: 5,
            championId: 45,
            championPickIntent: 0,
            position: '',
            isLocalPlayer: false,
            locked: true,
          },
        ],
      }),
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(published.at(-1)!.phase).toBe('pick');
    svc.onChampSelect(cs({ queueId: 450, myPosition: '' }));
    expect(published.at(-1)).toBeNull();
  });
});
