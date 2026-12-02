import { z } from 'zod';

/** Fases de gameflow de la LCU (las que nos importan; el resto cae en `Unknown`). */
export const GameflowPhase = z.enum([
  'None',
  'Lobby',
  'Matchmaking',
  'ReadyCheck',
  'ChampSelect',
  'GameStart',
  'InProgress',
  'WaitingForStats',
  'PreEndOfGame',
  'EndOfGame',
  'Reconnect',
  'Unknown',
]);
export type GameflowPhase = z.infer<typeof GameflowPhase>;

export const Team = z.enum(['ORDER', 'CHAOS']);
export type Team = z.infer<typeof Team>;

export const PlayerItem = z.object({
  id: z.number().int(),
  slot: z.number().int(),
  count: z.number().int().default(1),
});
export type PlayerItem = z.infer<typeof PlayerItem>;

export const LivePlayer = z.object({
  /** Nombre visible (Riot ID). Solo existe cuando el juego ya lo muestra. */
  name: z.string(),
  championId: z.number().int().nullable(),
  championName: z.string(),
  team: Team,
  level: z.number().int(),
  position: z.string().default(''),
  kills: z.number().int(),
  deaths: z.number().int(),
  assists: z.number().int(),
  creepScore: z.number().int(),
  isDead: z.boolean(),
  items: z.array(PlayerItem),
  spells: z.tuple([z.string(), z.string()]),
  isBot: z.boolean().default(false),
  /** Es el jugador que usa la app. */
  isActive: z.boolean().default(false),
});
export type LivePlayer = z.infer<typeof LivePlayer>;

export const ActivePlayer = z.object({
  name: z.string(),
  level: z.number().int(),
  currentGold: z.number(),
  /** Runas activas (ids). */
  runeIds: z.array(z.number().int()),
  stats: z.record(z.string(), z.number()),
  /** Rango de cada habilidad (`abilities.Q.abilityLevel` de la Live API). Vacío si no vino. */
  abilityRanks: z.record(z.string(), z.number().int()).default({}),
});
export type ActivePlayer = z.infer<typeof ActivePlayer>;

export const GameEvent = z.object({
  id: z.number().int(),
  name: z.string(),
  time: z.number(),
  data: z.record(z.string(), z.unknown()).default({}),
});
export type GameEvent = z.infer<typeof GameEvent>;

/** Snapshot normalizado de la Live Client Data API. */
export const LiveSnapshot = z.object({
  gameTime: z.number(),
  gameMode: z.string(),
  mapNumber: z.number().int(),
  activePlayer: ActivePlayer,
  players: z.array(LivePlayer),
  events: z.array(GameEvent),
  /** Aumentos que la Live API informe (Arena / ARAM Caos): elegidos y, si los expone, ofrecidos en la ronda. Ausente = la API no los da. */
  augments: z
    .object({ chosen: z.array(z.number().int()), offered: z.array(z.number().int()) })
    .optional(),
});
export type LiveSnapshot = z.infer<typeof LiveSnapshot>;

/** Eventos derivados del diff entre dos snapshots consecutivos (`diffSnapshots`). `at` = tiempo de partida en segundos. */
export const DiffEvent = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('enemy_item_bought'),
    player: z.string(),
    championName: z.string(),
    itemId: z.number().int(),
    at: z.number(),
  }),
  z.object({
    type: z.literal('enemy_item_sold'),
    player: z.string(),
    championName: z.string(),
    itemId: z.number().int(),
    at: z.number(),
  }),
  /**
   * Mejora automática de un ítem que NO pasó por la tienda: misión de rol (botas mejoradas), ítem de soporte o compañero de jungla que evoluciona.
   * No es una compra ni una venta.
   */
  z.object({
    type: z.literal('own_item_upgraded'),
    fromId: z.number().int(),
    toId: z.number().int(),
    at: z.number(),
  }),
  z.object({
    type: z.literal('enemy_item_upgraded'),
    player: z.string(),
    championName: z.string(),
    fromId: z.number().int(),
    toId: z.number().int(),
    at: z.number(),
  }),
  z.object({ type: z.literal('own_item_bought'), itemId: z.number().int(), at: z.number() }),
  z.object({ type: z.literal('own_item_sold'), itemId: z.number().int(), at: z.number() }),
  z.object({
    type: z.literal('level_up'),
    from: z.number().int(),
    level: z.number().int(),
    at: z.number(),
  }),
  z.object({ type: z.literal('player_died'), at: z.number() }),
  z.object({ type: z.literal('player_respawned'), at: z.number() }),
  /**
   * La Live API no da posición, así que "volviste a base" se infiere: reapareciste (siempre en la fuente)
   * o compraste algo (solo se puede en la tienda).
   */
  z.object({
    type: z.literal('back_at_base'),
    reason: z.enum(['respawn', 'purchase']),
    gold: z.number(),
    at: z.number(),
  }),
]);
export type DiffEvent = z.infer<typeof DiffEvent>;
