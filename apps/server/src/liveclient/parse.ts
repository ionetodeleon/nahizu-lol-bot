import { readLiveAugments, type LiveSnapshot } from '@lolcoach/shared';
import { z } from 'zod';

/** Dado el nombre interno (`Yone`, `MonkeyKing`) y el visible, devuelve el id numérico del campeón. */
export type ChampionResolver = (internalName: string, displayName: string) => number | null;

const RawItem = z.object({
  itemID: z.number().int(),
  slot: z.number().int(),
  count: z.number().int().default(1),
});

const RawPlayer = z.object({
  championName: z.string(),
  rawChampionName: z.string().default(''),
  isBot: z.boolean().default(false),
  isDead: z.boolean().default(false),
  items: z.array(RawItem).default([]),
  level: z.number().int().default(1),
  position: z.string().default(''),
  riotId: z.string().default(''),
  summonerName: z.string().default(''),
  scores: z
    .object({
      assists: z.number().int().default(0),
      creepScore: z.number().int().default(0),
      deaths: z.number().int().default(0),
      kills: z.number().int().default(0),
    })
    .default({ assists: 0, creepScore: 0, deaths: 0, kills: 0 }),
  summonerSpells: z
    .object({
      summonerSpellOne: z
        .object({ displayName: z.string().default('') })
        .default({ displayName: '' }),
      summonerSpellTwo: z
        .object({ displayName: z.string().default('') })
        .default({ displayName: '' }),
    })
    .default({ summonerSpellOne: { displayName: '' }, summonerSpellTwo: { displayName: '' } }),
  team: z.enum(['ORDER', 'CHAOS']),
});

const RawRune = z.object({ id: z.number().int() });
const RawActive = z
  .object({
    currentGold: z.number(),
    level: z.number().int(),
    riotId: z.string().default(''),
    summonerName: z.string().default(''),
    championStats: z.record(z.string(), z.unknown()).default({}),
    abilities: z
      .record(z.string(), z.object({ abilityLevel: z.number().int().optional() }).passthrough())
      .default({}),
    fullRunes: z
      .object({
        keystone: RawRune.optional(),
        generalRunes: z.array(RawRune).default([]),
        statRunes: z.array(RawRune).default([]),
      })
      .partial()
      .default({}),
  })
  .passthrough();

const RawAllGameData = z.object({
  activePlayer: RawActive,
  allPlayers: z.array(RawPlayer).min(1),
  events: z
    .object({ Events: z.array(z.record(z.string(), z.unknown())).default([]) })
    .default({ Events: [] }),
  gameData: z.object({
    gameMode: z.string().default(''),
    gameTime: z.number(),
    mapNumber: z.number().int().default(0),
  }),
});

const displayName = (p: { riotId: string; summonerName: string; championName: string }) =>
  p.riotId || p.summonerName || p.championName;

/** `game_character_displayname_MonkeyKing` → `MonkeyKing` */
const POSITIONS = new Set(['top', 'jungle', 'middle', 'bottom', 'utility']);

/** La Live API manda «NONE» (o vacío) cuando el modo no tiene líneas: eso no es un rol, queda `''` para que la meta use el rol más jugado. */
export function normalizePosition(raw: string): string {
  const v = raw.trim().toLowerCase();
  return POSITIONS.has(v) ? v : '';
}

export function internalChampionName(raw: string, fallback: string): string {
  const i = raw.lastIndexOf('_');
  return i >= 0 && i < raw.length - 1 ? raw.slice(i + 1) : fallback;
}

/**
 * Normaliza `GET /liveclientdata/allgamedata`. Devuelve `undefined` si los datos todavía no están
 * completos (pantalla de carga: `activePlayer` vacío, sin jugadores…): el llamador lo trata como "cargando".
 */
export function parseAllGameData(
  raw: unknown,
  resolve?: ChampionResolver,
): LiveSnapshot | undefined {
  const parsed = RawAllGameData.safeParse(raw);
  if (!parsed.success) return undefined;
  const d = parsed.data;
  const active = d.activePlayer;
  const activeName = active.riotId || active.summonerName;
  if (!activeName) return undefined;

  const players = d.allPlayers.map((p) => {
    const name = displayName(p);
    const internal = internalChampionName(p.rawChampionName, p.championName);
    return {
      name,
      championId: resolve?.(internal, p.championName) ?? null,
      championName: p.championName,
      team: p.team,
      level: p.level,
      position: normalizePosition(p.position),
      kills: p.scores.kills,
      deaths: p.scores.deaths,
      assists: p.scores.assists,
      creepScore: p.scores.creepScore,
      isDead: p.isDead,
      items: p.items.map((i) => ({ id: i.itemID, slot: i.slot, count: i.count })),
      spells: [
        p.summonerSpells.summonerSpellOne.displayName,
        p.summonerSpells.summonerSpellTwo.displayName,
      ] as [string, string],
      isBot: p.isBot,
      isActive:
        (p.riotId !== '' && p.riotId === active.riotId) ||
        (p.summonerName !== '' && p.summonerName === active.summonerName),
    };
  });
  if (!players.some((p) => p.isActive)) return undefined;

  const runeIds = [
    active.fullRunes.keystone?.id,
    ...(active.fullRunes.generalRunes ?? []).map((r) => r.id),
    ...(active.fullRunes.statRunes ?? []).map((r) => r.id),
  ].filter((id): id is number => typeof id === 'number');

  const stats: Record<string, number> = {};
  for (const [k, v] of Object.entries(active.championStats))
    if (typeof v === 'number') stats[k] = v;

  return {
    gameTime: d.gameData.gameTime,
    gameMode: d.gameData.gameMode,
    mapNumber: d.gameData.mapNumber,
    activePlayer: {
      name: activeName,
      level: active.level,
      currentGold: active.currentGold,
      runeIds,
      stats,
      abilityRanks: Object.fromEntries(
        ['Q', 'W', 'E', 'R']
          .filter((k) => typeof active.abilities[k]?.abilityLevel === 'number')
          .map((k) => [k, active.abilities[k]!.abilityLevel as number]),
      ),
    },
    players,
    ...(readLiveAugments(active) ? { augments: readLiveAugments(active)! } : {}),
    events: d.events.Events.map((e) => {
      const { EventID, EventName, EventTime, ...data } = e;
      return {
        id: typeof EventID === 'number' ? EventID : 0,
        name: typeof EventName === 'string' ? EventName : 'Unknown',
        time: typeof EventTime === 'number' ? EventTime : 0,
        data,
      };
    }),
  };
}
