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
            spell1Id: lane === 'JUNGLE' ? 11 : 4,
            spell2Id: lane === 'UTILITY' ? 3 : lane === 'JUNGLE' ? 4 : 14,
            timeline: {
              lane: lane === 'UTILITY' ? 'BOTTOM' : lane,
              role: lane === 'UTILITY' ? 'DUO_SUPPORT' : 'SOLO',
            },
            stats: {
              perk0: 8112,
              perkPrimaryStyle: 8100,
              perkSubStyle: 8300,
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

const MATES = ['Aiko#LAS', 'Bruno#LAS', 'Carla#LAS', 'Dante#LAS'];
// Compañeros que van rotando (cada uno aparece pocas veces).
const POOL = [
  'Eli#LAS',
  'Fede#LAS',
  'Gus#LAS',
  'Hana#LAS',
  'Ivo#LAS',
  'Juli#LAS',
  'Kai#LAS',
  'Lola#LAS',
  'Mara#LAS',
];
const FOES = [
  'Gala#NA1',
  'Hugo#LAS',
  'Ines#BR1',
  'Joaquin#LAS',
  'Kira#EUW',
  'Lara#LAS',
  'Mateo#LAS',
  'Nora#LAS',
  'Omar#LAS',
  'Pia#LAS',
];

/** Detalle FALSO de una partida (formato de `/lol-match-history/v1/games/{id}`): vos + 4 compañeros + 5 rivales. Aiko y Bruno se repiten (para "Jugaste con"). */
export function fakeMatchDetail(gameId: number, now = Date.now()): unknown {
  const idx = gameId - 9_000_000;
  const game = (
    fakeMatchHistory(now) as {
      games: {
        games: Array<{
          gameId: number;
          participants: Array<{
            championId: number;
            timeline: { lane: string; role: string };
            stats: Record<string, number | boolean>;
          }>;
        }>;
      };
    }
  ).games.games.find((g) => g.gameId === gameId);
  if (!game) return null;
  const me = game.participants[0]!;
  const win = me.stats.win === true;
  const mine = (
    teamId: number,
    participantId: number,
    champ: number,
    lane: string,
    role: string,
    k: number,
    d: number,
    a: number,
    cs: number,
    name: string,
    puuid: string,
  ) => ({
    participantId,
    teamId,
    championId: champ,
    timeline: { lane, role },
    stats: {
      win: teamId === 100 ? win : !win,
      kills: k,
      deaths: d,
      assists: a,
      totalMinionsKilled: cs,
      neutralMinionsKilled: 0,
      goldEarned: 8000 + cs * 25 + k * 300,
      totalDamageDealtToChampions: 6000 + k * 1500 + cs * 20,
      visionScore: 10 + (idx % 7) * 4,
      champLevel: 12 + (cs % 6),
      item0: [3031, 3153, 3089, 3157, 3020][(participantId + idx) % 5],
      item1: [3006, 3047, 3111][(participantId + idx) % 3],
      item2: 6676,
      item3: participantId % 2 ? 3036 : 3033,
      item4: participantId % 3 ? 3072 : 0,
      item5: 0,
      item6: 3340,
    },
    _id: {
      participantId,
      player: { gameName: name.split('#')[0], tagLine: name.split('#')[1], puuid },
    },
  });
  const lane = me.timeline.lane;
  const role = me.timeline.role;
  const duoA = idx % 3 !== 2; // Aiko juega en 2 de cada 3 partidas
  const duoB = idx % 2 === 0; // Bruno, en la mitad
  const all = [
    mine(
      100,
      1,
      me.championId,
      lane,
      role,
      Number(me.stats.kills),
      Number(me.stats.deaths),
      Number(me.stats.assists),
      Number(me.stats.totalMinionsKilled),
      'Simulador#LAS',
      'sim',
    ),
    mine(
      100,
      2,
      89,
      'TOP',
      'SOLO',
      3,
      4,
      8,
      150,
      duoA ? MATES[0]! : MATES[2]!,
      duoA ? 'mate-aiko' : 'mate-carla',
    ),
    mine(
      100,
      3,
      64,
      'JUNGLE',
      'NONE',
      5,
      3,
      9,
      90,
      duoB ? MATES[1]! : MATES[3]!,
      duoB ? 'mate-bruno' : 'mate-dante',
    ),
    mine(
      100,
      4,
      103,
      lane === 'MIDDLE' ? 'BOTTOM' : 'MIDDLE',
      lane === 'MIDDLE' ? 'DUO_CARRY' : 'SOLO',
      6,
      3,
      7,
      200,
      POOL[(idx * 3) % POOL.length]!,
      `pool-${(idx * 3) % POOL.length}`,
    ),
    mine(
      100,
      5,
      412,
      'BOTTOM',
      'DUO_SUPPORT',
      1,
      5,
      14,
      30,
      POOL[(idx * 5 + 1) % POOL.length]!,
      `pool-${(idx * 5 + 1) % POOL.length}`,
    ),
    mine(
      200,
      6,
      222,
      lane,
      role,
      5 + (idx % 4),
      4,
      6,
      Math.round(Number(me.stats.totalMinionsKilled) * 0.93),
      FOES[0]!,
      'foe-0',
    ),
    mine(200, 7, 54, 'TOP', 'SOLO', 4, 5, 6, 160, FOES[1]!, 'foe-1'),
    mine(200, 8, 19, 'JUNGLE', 'NONE', 5, 6, 8, 100, FOES[2]!, 'foe-2'),
    mine(200, 9, 99, 'MIDDLE', 'SOLO', 7, 4, 5, 210, FOES[3]!, 'foe-3'),
    mine(200, 10, 16, 'BOTTOM', 'DUO_SUPPORT', 1, 6, 12, 28, FOES[4]!, 'foe-4'),
  ];
  return {
    gameId,
    participants: all.map(({ _id, ...p }) => p),
    participantIdentities: all.map((p) => p._id),
  };
}

/** Maestrías FALSAS (formato de `/lol-champion-mastery/v1/local-player/champion-mastery`). */
export function fakeMastery(): unknown {
  return [
    {
      championId: 360,
      championLevel: 10,
      championPoints: 412_300,
      lastPlayTime: Date.now() - 3_600_000,
    },
    {
      championId: 777,
      championLevel: 7,
      championPoints: 96_800,
      lastPlayTime: Date.now() - 86_400_000,
    },
    {
      championId: 89,
      championLevel: 6,
      championPoints: 61_250,
      lastPlayTime: Date.now() - 2 * 86_400_000,
    },
    {
      championId: 103,
      championLevel: 5,
      championPoints: 33_400,
      lastPlayTime: Date.now() - 6 * 86_400_000,
    },
    {
      championId: 222,
      championLevel: 4,
      championPoints: 18_900,
      lastPlayTime: Date.now() - 9 * 86_400_000,
    },
    { championId: 55, championLevel: 3, championPoints: 7_200 },
  ];
}
