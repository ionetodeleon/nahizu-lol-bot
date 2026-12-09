import type { Match, MatchParticipant, Timeline, TimelineEvent } from '../../src/riot/endpoints';

/** Participante de partida (formato match-v5) con defaults razonables. */
export function part(o: {
  id: number;
  team: 100 | 200;
  champ: { key: number; id: string };
  role?: string;
  win?: boolean;
  items?: number[];
  spells?: [number, number];
  sub?: [number, number];
  shards?: [number, number, number];
  kda?: [number, number, number];
}): MatchParticipant {
  const items = [...(o.items ?? []), 0, 0, 0, 0, 0, 0].slice(0, 6);
  const [offense, flex, defense] = o.shards ?? [5005, 5008, 5011];
  return {
    participantId: o.id,
    championId: o.champ.key,
    championName: o.champ.id,
    teamId: o.team,
    teamPosition: o.role ?? ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'][(o.id - 1) % 5]!,
    win: o.win ?? o.team === 100,
    kills: o.kda?.[0] ?? 0,
    deaths: o.kda?.[1] ?? 0,
    assists: o.kda?.[2] ?? 0,
    totalMinionsKilled: 150,
    neutralMinionsKilled: 10,
    visionScore: 20,
    summoner1Id: o.spells?.[0] ?? 4,
    summoner2Id: o.spells?.[1] ?? 14,
    item0: items[0]!,
    item1: items[1]!,
    item2: items[2]!,
    item3: items[3]!,
    item4: items[4]!,
    item5: items[5]!,
    item6: 3340,
    perks: {
      statPerks: { offense, flex, defense },
      styles: [
        {
          description: 'primaryStyle',
          style: 8000,
          selections: [8010, 9111, 9104, 8299].map((perk) => ({ perk })),
        },
        {
          description: 'subStyle',
          style: 8200,
          selections: (o.sub ?? [8226, 8210]).map((perk) => ({ perk })),
        },
      ],
    },
  };
}

export function mkMatch(o: {
  id: string;
  version?: string;
  queue?: number;
  gameMode?: string;
  duration?: number;
  /** gameCreation (ms). */
  created?: number;
  participants: MatchParticipant[];
  /** Bans por equipo (ids de campeón). */
  bans?: number[][];
}): Match {
  return {
    metadata: { matchId: o.id },
    info: {
      gameVersion: o.version ?? '16.23.614.1',
      ...(o.created ? { gameCreation: o.created } : {}),
      queueId: o.queue ?? 420,
      ...(o.gameMode ? { gameMode: o.gameMode } : {}),
      gameDuration: o.duration ?? 1800,
      participants: o.participants,
      teams: (o.bans ?? []).map((b) => ({ bans: b.map((championId) => ({ championId })) })),
    },
  };
}

export const ev = {
  buy: (participantId: number, itemId: number, timestamp: number): TimelineEvent => ({
    type: 'ITEM_PURCHASED',
    participantId,
    itemId,
    timestamp,
  }),
  undo: (participantId: number, beforeId: number, timestamp: number): TimelineEvent => ({
    type: 'ITEM_UNDO',
    participantId,
    beforeId,
    timestamp,
  }),
  skill: (participantId: number, skillSlot: number, timestamp: number): TimelineEvent => ({
    type: 'SKILL_LEVEL_UP',
    participantId,
    skillSlot,
    levelUpType: 'NORMAL',
    timestamp,
  }),
};

export const mkTimeline = (events: TimelineEvent[]): Timeline => ({
  info: { frames: [{ events }] },
});

/** Partida de 10 con un equipo AP enemigo (Syndra, Karma, Lux, Veigar, Evelynn) contra `blue` (equipo 100). */
export function apMatch(
  id: string,
  o: {
    yoneItems?: number[];
    yoneWins?: boolean;
    version?: string;
    created?: number;
    yoneRunes?: { sub?: [number, number] };
  } = {},
): Match {
  const C = {
    yone: { key: 777, id: 'Yone' },
    ornn: { key: 516, id: 'Ornn' },
    jinx: { key: 222, id: 'Jinx' },
    soraka: { key: 16, id: 'Soraka' },
    lee: { key: 64, id: 'LeeSin' },
  };
  const E = {
    karma: { key: 43, id: 'Karma' },
    eve: { key: 28, id: 'Evelynn' },
    syn: { key: 134, id: 'Syndra' },
    vei: { key: 45, id: 'Veigar' },
    lux: { key: 99, id: 'Lux' },
  };
  const win = o.yoneWins ?? true;
  return mkMatch({
    id,
    ...(o.version ? { version: o.version } : {}),
    ...(o.created ? { created: o.created } : {}),
    participants: [
      part({ id: 1, team: 100, champ: C.ornn, win }),
      part({ id: 2, team: 100, champ: C.lee, win }),
      part({
        id: 3,
        team: 100,
        champ: C.yone,
        win,
        items: o.yoneItems ?? [3006, 3031, 3156],
        ...(o.yoneRunes?.sub ? { sub: o.yoneRunes.sub } : {}),
      }),
      part({ id: 4, team: 100, champ: C.jinx, win }),
      part({ id: 5, team: 100, champ: C.soraka, win }),
      part({ id: 6, team: 200, champ: E.karma, win: !win, items: [3116] }),
      part({ id: 7, team: 200, champ: E.eve, win: !win, items: [6653] }),
      part({ id: 8, team: 200, champ: E.syn, win: !win, items: [3089, 3157], kda: [8, 2, 4] }),
      part({ id: 9, team: 200, champ: E.vei, win: !win, items: [3089] }),
      part({ id: 10, team: 200, champ: E.lux, win: !win, items: [3135] }),
    ],
  });
}
