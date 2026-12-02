import { describe, expect, it } from 'vitest';
import { anonymizeAllGameData, anonymizeChampSelect } from '../src/record/anonymize';

const game = () => ({
  activePlayer: {
    riotId: 'Invocador#9999',
    riotIdGameName: 'Invocador',
    summonerName: 'Invocador',
    currentGold: 1,
  },
  allPlayers: [
    {
      riotId: 'Invocador#9999',
      riotIdGameName: 'Invocador',
      summonerName: 'Invocador',
      team: 'ORDER',
    },
    {
      riotId: 'Amigo Pro#LAS',
      riotIdGameName: 'Amigo Pro',
      summonerName: 'Amigo Pro',
      team: 'ORDER',
    },
    { riotId: 'Troll#123', riotIdGameName: 'Troll', summonerName: 'Troll', team: 'CHAOS' },
  ],
  events: {
    Events: [
      {
        EventName: 'ChampionKill',
        KillerName: 'Troll',
        VictimName: 'Invocador',
        Assisters: ['Amigo Pro'],
      },
    ],
  },
});

describe('anonymizeAllGameData', () => {
  it('reemplaza nombres en jugadores y en los textos de los eventos', () => {
    const out = JSON.stringify(anonymizeAllGameData(game()));
    for (const real of ['Invocador', 'Amigo Pro', 'Troll', '9999']) expect(out).not.toContain(real);
    expect(out).toContain('Jugador#LAS');
    expect(out).toContain('Aliado 1#LAS');
    expect(out).toContain('Rival 1#LAS');
  });

  it('mantiene la coherencia: el activo sigue siendo identificable', () => {
    const out = anonymizeAllGameData(game()) as ReturnType<typeof game>;
    expect(out.activePlayer.riotId).toBe(out.allPlayers[0]!.riotId);
    expect(out.events.Events[0]).toMatchObject({
      KillerName: 'Rival 1',
      VictimName: 'Jugador',
      Assisters: ['Aliado 1'],
    });
  });

  it('--keep-names no toca nada', () => {
    expect(anonymizeAllGameData(game(), true)).toEqual(game());
  });

  it('no rompe con entradas raras', () => {
    expect(anonymizeAllGameData(null)).toBeNull();
    expect(anonymizeAllGameData({ foo: 1 })).toEqual({ foo: 1 });
  });
});

describe('anonymizeChampSelect', () => {
  it('quita summonerId, puuid y nombres, conserva campeones y posiciones', () => {
    const out = anonymizeChampSelect({
      localPlayerCellId: 2,
      myTeam: [
        {
          cellId: 2,
          championId: 777,
          assignedPosition: 'MIDDLE',
          summonerId: 123,
          puuid: 'abc',
          gameName: 'Invocador',
          tagLine: 'LAS',
        },
      ],
    });
    expect(JSON.stringify(out)).not.toMatch(/summonerId|puuid|Invocador|tagLine/);
    expect(out).toEqual({
      localPlayerCellId: 2,
      myTeam: [{ cellId: 2, championId: 777, assignedPosition: 'MIDDLE' }],
    });
  });
});
