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

/** league-v4 `entries/{queue}/{tier}/{division}`: una página (hasta ~205 jugadores) de una liga con divisiones (Hierro a Diamante). */
export const LeaguePage = z.array(z.object({ puuid: z.string().optional() }));
export type LeaguePage = z.infer<typeof LeaguePage>;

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

/** summoner-v4: ícono y nivel del invocador (solo se usan para mostrar el perfil de otro jugador). */
export const SummonerPublic = z.object({
  profileIconId: z.number().int().default(0),
  summonerLevel: z.number().int().default(0),
});
export type SummonerPublic = z.infer<typeof SummonerPublic>;

/** account-v1: Riot ID → PUUID. */
export const Account = z.object({ puuid: z.string() });

/** league-v4: entradas de un jugador (solo nos importa la clasificatoria solo/dúo). */
export const LeagueEntries = z.array(
  z.object({
    queueType: z.string(),
    tier: z.string().default(''),
    rank: z.string().default(''),
    leaguePoints: z.number().default(0),
    wins: z.number().int().default(0),
    losses: z.number().int().default(0),
    hotStreak: z.boolean().default(false),
  }),
);
export type LeagueEntries = z.infer<typeof LeagueEntries>;

/** champion-mastery-v4: maestría de UN campeón. */
export const MasteryOne = z.object({
  championId: z.number().int(),
  championPoints: z.number().default(0),
  championLevel: z.number().default(0),
});
export type MasteryOne = z.infer<typeof MasteryOne>;

/** spectator-v5: partida en curso (se usa para mapear campeón → PUUID sin una consulta de cuenta por jugador). */
export const ActiveGame = z.object({
  participants: z.array(
    z.object({
      puuid: z.string().optional(),
      teamId: z.number().int(),
      championId: z.number().int(),
      riotId: z.string().optional(),
      bot: z.boolean().optional(),
    }),
  ),
});
export type ActiveGame = z.infer<typeof ActiveGame>;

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
  /** Presente en las partidas actuales; sirve para ubicar al jugador dentro de una partida de otro. */
  puuid: z.string().optional(),
  championId: z.number().int(),
  championName: z.string(),
  teamId: z.number().int(),
  teamPosition: z.string().default(''),
  win: z.boolean(),
  kills: z.number().int().default(0),
  deaths: z.number().int().default(0),
  assists: z.number().int().default(0),
  /** Para la referencia por liga (CS/min y visión/min). */
  totalMinionsKilled: z.number().int().default(0),
  neutralMinionsKilled: z.number().int().default(0),
  visionScore: z.number().int().default(0),
  /** Para el detalle expandible del historial (los 10 jugadores). */
  riotIdGameName: z.string().optional(),
  riotIdTagline: z.string().optional(),
  summonerName: z.string().optional(),
  champLevel: z.number().int().optional(),
  totalDamageDealtToChampions: z.number().optional(),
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
  /** Aumentos elegidos (Arena: hasta 6; ARAM Caos: hasta 4). 0/ausente = ninguno. */
  playerAugment1: z.number().int().optional(),
  playerAugment2: z.number().int().optional(),
  playerAugment3: z.number().int().optional(),
  playerAugment4: z.number().int().optional(),
  playerAugment5: z.number().int().optional(),
  playerAugment6: z.number().int().optional(),
  /** Arena: el dúo (1 a 8) y su puesto final (1 a 8). */
  playerSubteamId: z.number().int().optional(),
  subteamPlacement: z.number().int().optional(),
});
export type MatchParticipant = z.infer<typeof MatchParticipant>;

export const Match = z.object({
  metadata: z.object({ matchId: z.string() }),
  info: z.object({
    gameVersion: z.string(),
    /** Inicio de la partida (ms). Sirve para aprender dónde empezó el parche. */
    gameCreation: z.number().optional(),
    queueId: z.number().int(),
    /** `ARAM`, `KIWI` (ARAM Caos), `CHERRY` (Arena), `URF`… Sirve para descubrir colas nuevas de un modo. */
    gameMode: z.string().optional(),
    gameDuration: z.number(),
    participants: z.array(MatchParticipant),
    /** Bans de cada equipo (clasificatoria): sirven para el ban rate de la tier list. `championId` -1 = sin ban. */
    teams: z
      .array(z.object({ bans: z.array(z.object({ championId: z.number().int() })).default([]) }))
      .default([]),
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
  killerId: z.number().int().optional(),
  assistingParticipantIds: z.array(z.number().int()).optional(),
});
export type TimelineEvent = z.infer<typeof TimelineEvent>;

export const Timeline = z.object({
  info: z.object({
    frames: z.array(
      z.object({
        timestamp: z.number().optional(),
        events: z.array(TimelineEvent).default([]),
        /** Posición y conteo de monstruos de jungla de cada jugador, un cuadro por minuto (para las rutas de jungla). */
        participantFrames: z
          .record(
            z.string(),
            z.object({
              position: z.object({ x: z.number(), y: z.number() }).optional(),
              jungleMinionsKilled: z.number().optional(),
            }),
          )
          .optional(),
      }),
    ),
  }),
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

  /** Una página de una liga con divisiones. Devuelve `[]` al pasar la última página. */
  async leaguePage(
    platform: Platform,
    tier: string,
    division: string,
    page: number,
    queue = 'RANKED_SOLO_5x5',
  ): Promise<LeaguePage> {
    const res = await this.client.get(
      platformHost(platform),
      `/lol/league/v4/entries/${queue}/${tier.toUpperCase()}/${division}`,
      { schema: LeaguePage, priority: Priority.meta, ttlMs: TTL.ladder, query: { page } },
    );
    return res ?? [];
  }

  async matchIds(
    platform: Platform,
    puuid: string,
    o: {
      /** Número = esa cola; `null` = SIN filtro de cola (todas); sin indicar = clasificatoria solo/dúo. */
      queue?: number | null;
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
          queue: o.queue === null ? undefined : (o.queue ?? RANKED_SOLO_QUEUE_ID),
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

  // ── Scouting (prioridad `scouting`: nunca le saca turno a lo interactivo y siempre se la saca a la meta)

  account(
    platform: Platform,
    gameName: string,
    tagLine: string,
  ): Promise<{ puuid: string } | null> {
    return this.client.get(
      regionalHost(platform),
      `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`,
      {
        schema: Account,
        priority: Priority.scouting,
        ttlMs: TTL.account,
        notFound: 'throw',
        log404: true,
      },
    );
  }

  summoner(platform: Platform, puuid: string): Promise<SummonerPublic | null> {
    return this.client.get(
      platformHost(platform),
      `/lol/summoner/v4/summoners/by-puuid/${encodeURIComponent(puuid)}`,
      { schema: SummonerPublic, priority: Priority.scouting, ttlMs: TTL.rank },
    );
  }

  leagueEntries(platform: Platform, puuid: string): Promise<LeagueEntries | null> {
    return this.client.get(
      platformHost(platform),
      `/lol/league/v4/entries/by-puuid/${encodeURIComponent(puuid)}`,
      { schema: LeagueEntries, priority: Priority.scouting, ttlMs: TTL.rank },
    );
  }

  masteryOne(platform: Platform, puuid: string, championId: number): Promise<MasteryOne | null> {
    return this.client.get(
      platformHost(platform),
      `/lol/champion-mastery/v4/champion-masteries/by-puuid/${encodeURIComponent(puuid)}/by-champion/${championId}`,
      { schema: MasteryOne, priority: Priority.scouting, ttlMs: TTL.mastery },
    );
  }

  activeGame(platform: Platform, puuid: string): Promise<ActiveGame | null> {
    return this.client.get(
      platformHost(platform),
      `/lol/spectator/v5/active-games/by-summoner/${encodeURIComponent(puuid)}`,
      { schema: ActiveGame, priority: Priority.scouting },
    );
  }

  /** Partidas recientes de un jugador (clasificatoria solo/dúo). */
  recentMatchIds(platform: Platform, puuid: string, count = 10): Promise<string[]> {
    return this.matchIds(platform, puuid, { count, priority: Priority.scouting });
  }

  /** Detalle de una partida terminada. **Sin caché en disco**: el JSON de una partida nunca se guarda (el scouting lo reduce a victoria/campeón en memoria). */
  scoutMatch(platform: Platform, matchId: string): Promise<Match | null> {
    return this.client.get(
      regionalHost(platform),
      `/lol/match/v5/matches/${encodeURIComponent(matchId)}`,
      { schema: Match, priority: Priority.scouting },
    );
  }
}
