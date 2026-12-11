import type { Platform } from '@lolcoach/shared';
import type { LookupApi } from '../lookup/service';
import type { LeagueEntries, Match } from '../riot/endpoints';

/** Jugadores del simulador: cualquier otro Riot ID da «no encontré». Sin red ni key. */
const KNOWN = new Map([['hide on bush#kr1', 'puuid-hob']]);
const CHAMPS = [103, 238, 51, 64, 99, 412, 222, 134, 777, 360];

function fakeMatch(puuid: string, i: number): Match {
  const win = i % 3 !== 1;
  const me = {
    participantId: 1,
    puuid,
    riotIdGameName: 'Hide on bush',
    riotIdTagline: 'KR1',
    champLevel: 16,
    totalDamageDealtToChampions: 24000,
    championId: CHAMPS[i % CHAMPS.length]!,
    championName: 'Fake',
    teamId: 100,
    teamPosition: 'MIDDLE',
    win,
    kills: 4 + (i % 7),
    deaths: 2 + (i % 4),
    assists: 3 + (i % 9),
    totalMinionsKilled: 180 + i * 4,
    neutralMinionsKilled: 8,
    visionScore: 18 + i,
    summoner1Id: 4,
    summoner2Id: 14,
    item0: 3031,
    item1: 6676,
    item2: 3006,
    item3: 3036,
    item4: 0,
    item5: 0,
    item6: 3363,
    perks: {
      statPerks: { defense: 5002, flex: 5008, offense: 5005 },
      styles: [
        { description: 'primaryStyle', style: 8100, selections: [{ perk: 8112 }] },
        { description: 'subStyle', style: 8300, selections: [{ perk: 8304 }] },
      ],
    },
  };
  const NAMES = [
    'Aiko#LAS',
    'Bruno#LAS',
    'Carla#LAS',
    'Dante#LAS',
    'Eli#LAS',
    'Fede#LAS',
    'Gus#LAS',
    'Hana#LAS',
    'Ivo#LAS',
  ];
  const others = NAMES.map((n, k) => ({
    ...me,
    participantId: k + 2,
    puuid: `p-${n}-${k < 2 ? 0 : i}`,
    riotIdGameName: n.split('#')[0],
    riotIdTagline: n.split('#')[1],
    championId: CHAMPS[(i + k + 1) % CHAMPS.length]!,
    teamId: k < 4 ? 100 : 200,
    teamPosition: [
      'TOP',
      'JUNGLE',
      'BOTTOM',
      'UTILITY',
      'TOP',
      'JUNGLE',
      'MIDDLE',
      'BOTTOM',
      'UTILITY',
    ][k]!,
    win: k < 4 ? win : !win,
    kills: (k * 3 + i) % 9,
    deaths: (k + i) % 7,
    assists: (k * 2 + i) % 12,
    champLevel: 11 + (k % 6),
    totalDamageDealtToChampions: 9000 + k * 2600 + i * 400,
  }));
  return {
    metadata: { matchId: `LA2_${9_100_000 + i}` },
    info: {
      gameVersion: '14.1.1',
      gameCreation: Date.now() - (i * 0.6 + 0.1) * 86_400_000,
      queueId: 420,
      gameDuration: 1500 + i * 60,
      participants: [me, ...others],
      teams: [],
    },
  };
}

export const fakeLookupApi: LookupApi = {
  async summoner() {
    return { profileIconId: 29, summonerLevel: 612 };
  },
  async account(_p: Platform, gameName: string, tagLine: string) {
    const puuid = KNOWN.get(`${gameName}#${tagLine}`.toLowerCase());
    return puuid ? { puuid } : null;
  },
  async leagueEntries(): Promise<LeagueEntries> {
    return [
      {
        queueType: 'RANKED_SOLO_5x5',
        tier: 'DIAMOND',
        rank: 'II',
        leaguePoints: 47,
        wins: 142,
        losses: 118,
        hotStreak: false,
      },
    ];
  },
  async masteryTop() {
    return [
      { championId: 103, championPoints: 812_345 },
      { championId: 238, championPoints: 402_110 },
    ];
  },
  async recentMatchIds() {
    return Array.from({ length: 10 }, (_, i) => `LA2_${9_100_000 + i}`);
  },
  async scoutMatch(_p: Platform, id: string) {
    return fakeMatch('puuid-hob', Number(id.split('_')[1]) - 9_100_000);
  },
};
