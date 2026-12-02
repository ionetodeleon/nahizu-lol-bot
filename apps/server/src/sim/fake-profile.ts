/**
 * Datos FALSOS con la forma de la LCU para la pantalla de perfil del simulador: `/lol-ranked/v1/current-ranked-stats` y
 * `/lol-match-history/v1/products/lol/current-summoner/matches`. Determinísticos (siempre las mismas 20 partidas).
 */
const DAY = 86_400_000;

// [campeón, rol, ganó, kills, muertes, asistencias, súbditos, minutos]
const GAMES: Array<[number, string, boolean, number, number, number, number, number]> = [
  [360, 'BOTTOM', true, 11, 2, 8, 262, 31],
  [360, 'BOTTOM', true, 8, 3, 10, 231, 29],
  [360, 'BOTTOM', false, 4, 7, 5, 198, 33],
  [777, 'MIDDLE', true, 14, 4, 6, 241, 27],
  [360, 'BOTTOM', true, 9, 1, 12, 270, 35],
  [89, 'UTILITY', true, 1, 3, 22, 28, 30],
  [777, 'MIDDLE', false, 6, 9, 4, 205, 26],
  [360, 'BOTTOM', false, 3, 8, 6, 176, 24],
  [360, 'BOTTOM', true, 12, 3, 7, 255, 32],
  [103, 'MIDDLE', true, 7, 2, 9, 224, 28],
  [89, 'UTILITY', false, 0, 6, 14, 31, 25],
  [360, 'BOTTOM', true, 10, 4, 9, 248, 30],
  [777, 'MIDDLE', true, 9, 5, 5, 233, 29],
  [360, 'BOTTOM', false, 5, 6, 7, 214, 34],
  [222, 'BOTTOM', true, 13, 3, 6, 281, 33],
  [360, 'BOTTOM', true, 7, 2, 13, 239, 28],
  [89, 'UTILITY', true, 2, 4, 19, 36, 31],
  [777, 'MIDDLE', false, 8, 10, 3, 198, 31],
  [360, 'BOTTOM', true, 10, 1, 8, 266, 29],
  [360, 'BOTTOM', true, 9, 3, 11, 252, 32],
];

export function fakeMatchHistory(now = Date.now()): unknown {
  return {
    games: {
      games: GAMES.map(([champ, lane, win, k, d, a, cs, min], i) => ({
        gameId: 9_000_000 + i,
        gameCreation: now - (i * 0.7 + 0.2) * DAY,
        gameDuration: min * 60,
        queueId: 420,
        participants: [
          {
            championId: champ,
            timeline: {
              lane: lane === 'UTILITY' ? 'BOTTOM' : lane,
              role: lane === 'UTILITY' ? 'DUO_SUPPORT' : 'SOLO',
            },
            stats: {
              win,
              kills: k,
              deaths: d,
              assists: a,
              totalMinionsKilled: lane === 'UTILITY' ? cs : Math.round(cs * 0.93),
              neutralMinionsKilled: lane === 'UTILITY' ? 0 : Math.round(cs * 0.07),
              goldEarned: 9_000 + min * 380 + k * 250,
              totalDamageDealtToChampions: 8_000 + k * 1700 + min * 300,
              visionScore: lane === 'UTILITY' ? 55 + min : 12 + min,
              item0: 3031,
              item1: 6676,
              item2: 6673,
              item3: win ? 3036 : 3033,
              item4: 3006,
              item5: 0,
              item6: 3340,
            },
          },
        ],
      })),
    },
  };
}

export function fakeRankedStats(): unknown {
  return {
    queues: [
      {
        queueType: 'RANKED_SOLO_5x5',
        tier: 'PLATINUM',
        division: 'IV',
        leaguePoints: 38,
        wins: 71,
        losses: 63,
        isHotStreak: true,
      },
      {
        queueType: 'RANKED_FLEX_SR',
        tier: 'GOLD',
        division: 'I',
        leaguePoints: 12,
        wins: 9,
        losses: 7,
        isHotStreak: false,
      },
    ],
    highestRankedEntry: { tier: 'PLATINUM', division: 'III' },
  };
}

/** Historial de LP de los últimos días, para el gráfico del simulador. */
export function fakeLpPoints(
  now = Date.now(),
): Array<{ at: number; tier: string; division: string; lp: number }> {
  const steps: Array<[string, string, number]> = [
    ['GOLD', 'II', 45],
    ['GOLD', 'II', 67],
    ['GOLD', 'II', 49],
    ['GOLD', 'II', 71],
    ['GOLD', 'II', 93],
    ['GOLD', 'I', 8],
    ['GOLD', 'I', 31],
    ['GOLD', 'I', 14],
    ['GOLD', 'I', 39],
    ['GOLD', 'I', 66],
    ['GOLD', 'I', 90],
    ['PLATINUM', 'IV', 5],
    ['PLATINUM', 'IV', 27],
    ['PLATINUM', 'IV', 12],
    ['PLATINUM', 'IV', 38],
  ];
  return steps.map(([tier, division, lp], i) => ({
    at: now - (steps.length - i) * 0.9 * DAY,
    tier,
    division,
    lp,
  }));
}
