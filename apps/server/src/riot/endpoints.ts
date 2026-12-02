import { z } from 'zod';
import type { Platform } from '@lolcoach/shared';
import { TTL } from './cache';
import { platformHost, regionalHost, type RiotClient } from './client';
import { Priority } from './limiter';

export const RANKED_SOLO_QUEUE_ID = 420;
export type LadderTier = 'challenger' | 'grandmaster' | 'master';
export const LADDER_TIERS: readonly LadderTier[] = ['challenger', 'grandmaster', 'master'];

export const LeagueList = z.object({
  tier: z.string(),
  queue: z.string(),
  entries: z.array(
    z.object({
      /** Las ligas actuales traen el puuid; sin él no se puede pedir partidas. */
      puuid: z.string().optional(),
      leaguePoints: z.number().default(0),
      wins: z.number().default(0),
      losses: z.number().default(0),
    }),
  ),
});
export type LeagueList = z.infer<typeof LeagueList>;

export const PlatformData = z.object({ id: z.string() });

export const MasteryTop = z.array(
  z.object({
    championId: z.number().int(),
    championPoints: z.number().default(0),
    championLevel: z.number().default(0),
  }),
);
export type MasteryTop = z.infer<typeof MasteryTop>;

export const MatchIds = z.array(z.string());

const Perks = z.object({
  statPerks: z.object({ defense: z.number(), flex: z.number(), offense: z.number() }),
  styles: z.array(
    z.object({
      description: z.string(),
      style: z.number(),
      selections: z.array(z.object({ perk: z.number() })),
    }),
  ),
});

export const MatchParticipant = z.object({
  participantId: z.number().int(),
  championId: z.number().int(),
  championName: z.string(),
  teamId: z.number().int(),
  teamPosition: z.string().default(''),
  win: z.boolean(),
  kills: z.number().int().default(0),
  deaths: z.number().int().default(0),
  assists: z.number().int().default(0),
  summoner1Id: z.number().int(),
  summoner2Id: z.number().int(),
  item0: z.number().int().default(0),
  item1: z.number().int().default(0),
  item2: z.number().int().default(0),
  item3: z.number().int().default(0),
  item4: z.number().int().default(0),
  item5: z.number().int().default(0),
  item6: z.number().int().default(0),
  perks: Perks,
});
export type MatchParticipant = z.infer<typeof MatchParticipant>;

export const Match = z.object({
  metadata: z.object({ matchId: z.string() }),
  info: z.object({
    gameVersion: z.string(),
    /** Inicio de la partida (ms). Sirve para aprender dónde empezó el parche. */
    gameCreation: z.number().optional(),
    queueId: z.number().int(),
    gameDuration: z.number(),
    participants: z.array(MatchParticipant),
  }),
});
export type Match = z.infer<typeof Match>;

export const TimelineEvent = z.object({
  type: z.string(),
  timestamp: z.number(),
  participantId: z.number().int().optional(),
  itemId: z.number().int().optional(),
  beforeId: z.number().int().optional(),
  afterId: z.number().int().optional(),
  skillSlot: z.number().int().optional(),
  levelUpType: z.string().optional(),
});
export type TimelineEvent = z.infer<typeof TimelineEvent>;

export const Timeline = z.object({
  info: z.object({ frames: z.array(z.object({ events: z.array(TimelineEvent).default([]) })) }),
});
export type Timeline = z.infer<typeof Timeline>;

/** "16.23.614.1234" → "16.23" */
export function patchOf(gameVersion: string): string {
  const [major, minor] = gameVersion.split('.');
  return `${major ?? '?'}.${minor ?? '?'}`;
}

/** Endpoints de Riot que usa la app, con sus schemas, TTL y prioridad. La meta pasa `Priority.meta`. */
export class RiotApi {
  constructor(private readonly client: RiotClient) {}

  /** Llamada barata para comprobar que la key funciona (no trae datos de personas). */
  platformStatus(platform: Platform): Promise<{ id: string } | null> {
    return this.client.get(platformHost(platform), '/lol/status/v4/platform-data', {
      schema: PlatformData,
      priority: Priority.interactive,
    });
  }

  ladder(
    platform: Platform,
    tier: LadderTier,
    queue = 'RANKED_SOLO_5x5',
    priority: number = Priority.meta,
  ): Promise<LeagueList | null> {
    return this.client.get(
      platformHost(platform),
      `/lol/league/v4/${tier}leagues/by-queue/${queue}`,
      {
        schema: LeagueList,
        priority,
        ttlMs: TTL.ladder,
      },
    );
  }

  async matchIds(
    platform: Platform,
    puuid: string,
    o: {
      queue?: number;
      start?: number;
      count?: number;
      startTime?: number;
      priority?: number;
    } = {},
  ): Promise<string[]> {
    const ids = await this.client.get(
      regionalHost(platform),
      `/lol/match/v5/matches/by-puuid/${encodeURIComponent(puuid)}/ids`,
      {
        schema: MatchIds,
        priority: o.priority ?? Priority.meta,
        ttlMs: TTL.matchList,
        query: {
          queue: o.queue ?? RANKED_SOLO_QUEUE_ID,
          start: o.start ?? 0,
          count: o.count ?? 20,
          startTime: o.startTime,
        },
      },
    );
    return ids ?? [];
  }

  /** Campeones más jugados de un jugador (por puntos de maestría), de más a menos. 1 pedido por jugador. */
  async masteryTop(
    platform: Platform,
    puuid: string,
    count = 5,
    priority: number = Priority.meta,
  ): Promise<MasteryTop> {
    const top = await this.client.get(
      platformHost(platform),
      `/lol/champion-mastery/v4/champion-masteries/by-puuid/${encodeURIComponent(puuid)}/top`,
      {
        schema: MasteryTop,
        priority,
        query: { count },
      },
    );
    return top ?? [];
  }

  /** Sin caché: la meta guarda lo que necesita en SQLite y no duplica el cuerpo completo. */
  match(
    platform: Platform,
    matchId: string,
    priority: number = Priority.meta,
  ): Promise<Match | null> {
    return this.client.get(
      regionalHost(platform),
      `/lol/match/v5/matches/${encodeURIComponent(matchId)}`,
      { schema: Match, priority },
    );
  }

  timeline(
    platform: Platform,
    matchId: string,
    priority: number = Priority.meta,
  ): Promise<Timeline | null> {
    return this.client.get(
      regionalHost(platform),
      `/lol/match/v5/matches/${encodeURIComponent(matchId)}/timeline`,
      { schema: Timeline, priority },
    );
  }
}
