import {
  splitRiotId,
  type MatchPlayer,
  type Mastery,
  type Platform,
  type ProfileData,
  type ProfileMatch,
} from '@lolcoach/shared';
import type { LeagueEntries, Match } from '../riot/endpoints';
import { RiotApiError, RiotAuthError } from '../riot/client';

/** Lo que la búsqueda necesita de la API de Riot (el `RiotApi` real lo cumple; los tests usan uno falso). */
export interface LookupApi {
  account(platform: Platform, gameName: string, tagLine: string): Promise<{ puuid: string } | null>;
  leagueEntries(platform: Platform, puuid: string): Promise<LeagueEntries | null>;
  /** Ícono y nivel (summoner-v4). Opcional: sin esto el perfil queda sin ícono. */
  summoner?(
    platform: Platform,
    puuid: string,
  ): Promise<{ profileIconId: number; summonerLevel: number } | null>;
  masteryTop(
    platform: Platform,
    puuid: string,
    count?: number,
    priority?: number,
  ): Promise<Array<{ championId: number; championPoints: number }>>;
  recentMatchIds(platform: Platform, puuid: string, count?: number): Promise<string[]>;
  scoutMatch(platform: Platform, matchId: string): Promise<Match | null>;
}

/** Partidas que se leen de otro jugador (cada una es un pedido a Riot: se cuida el límite de la key). */
export const LOOKUP_MATCHES = 10;

export type LookupResult =
  | { ok: true; profile: ProfileData }
  | {
      ok: false;
      code: 'invalid' | 'not_found' | 'no_key' | 'auth' | 'busy';
      message: string;
    };

const POSITION: Record<string, string> = {
  TOP: 'top',
  JUNGLE: 'jungle',
  MIDDLE: 'middle',
  BOTTOM: 'bottom',
  UTILITY: 'utility',
};

/** Una partida de match-v5 como la «partida de perfil» del jugador `puuid` (solo ids de runas/hechizos/ítems). */
export function matchToProfile(m: Match, puuid: string): ProfileMatch | null {
  const p = m.info.participants.find((x) => x.puuid === puuid);
  if (!p) return null;
  const teamKills = m.info.participants
    .filter((x) => x.teamId === p.teamId)
    .reduce((a, x) => a + x.kills, 0);
  const keystone = p.perks.styles[0]?.selections[0]?.perk ?? 0;
  return {
    gameId: Number(m.metadata.matchId.split('_')[1] ?? 0),
    championId: p.championId,
    queueId: m.info.queueId,
    role: POSITION[p.teamPosition] ?? '',
    win: p.win,
    kills: p.kills,
    deaths: p.deaths,
    assists: p.assists,
    cs: p.totalMinionsKilled + p.neutralMinionsKilled,
    durationSec: m.info.gameDuration,
    vision: p.visionScore,
    items: [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.item6].filter((i) => i > 0),
    createdAt: m.info.gameCreation ?? 0,
    teamKills,
    players: m.info.participants
      .map((x): MatchPlayer => {
        const name = [x.riotIdGameName ?? x.summonerName ?? '', x.riotIdTagline ?? ''];
        return {
          teamId: x.teamId,
          championId: x.championId,
          name: name[0] ? (name[1] ? `${name[0]}#${name[1]}` : name[0]) : 'Jugador',
          ...(x.puuid ? { puuid: x.puuid } : {}),
          role: POSITION[x.teamPosition] ?? '',
          level: x.champLevel ?? 0,
          kills: x.kills,
          deaths: x.deaths,
          assists: x.assists,
          cs: x.totalMinionsKilled + x.neutralMinionsKilled,
          damage: x.totalDamageDealtToChampions ?? 0,
          items: [x.item0, x.item1, x.item2, x.item3, x.item4, x.item5, x.item6].filter(
            (i) => i > 0,
          ),
          win: x.win,
          me: x.puuid === puuid,
        };
      })
      .sort((a, b) => (a.teamId === p.teamId ? -1 : 1) - (b.teamId === p.teamId ? -1 : 1)),
    spells: [p.summoner1Id, p.summoner2Id].filter((i) => i > 0),
    runes:
      keystone > 0
        ? {
            keystoneId: keystone,
            primaryStyleId: p.perks.styles[0]?.style ?? 0,
            subStyleId: p.perks.styles[1]?.style ?? 0,
          }
        : null,
  };
}

/** «Jugaste con»: compañeros que se repiten (2 partidas o más) en las partidas leídas. */
export function playedWith(matches: readonly ProfileMatch[], limit = 5): ProfileData['playedWith'] {
  const by = new Map<string, { name: string; games: number; wins: number }>();
  for (const m of matches) {
    const mine = m.players?.find((x) => x.me);
    if (!mine) continue;
    for (const x of m.players ?? []) {
      if (x.me || x.teamId !== mine.teamId) continue;
      const key = x.puuid ?? x.name.toLowerCase();
      const e = by.get(key) ?? { name: x.name, games: 0, wins: 0 };
      e.games++;
      if (m.win) e.wins++;
      by.set(key, e);
    }
  }
  return [...by.values()]
    .filter((e) => e.games >= 2)
    .map((e) => ({ ...e, winrate: e.wins / e.games }))
    .sort((a, b) => b.games - a.games || b.winrate - a.winrate)
    .slice(0, limit);
}

export interface LookupOptions {
  api: LookupApi | undefined;
  platform: () => Platform;
  now?: () => number;
  /** Cuánto vale un perfil ya consultado (evita repetir ~12 pedidos a Riot si lo abrís dos veces). */
  ttlMs?: number;
  log?: { warn(o: object, m?: string): void };
}

/**
 * Buscador de jugadores: Riot ID → account-v1 → league-v4 → match-v5, con la misma forma de datos que el perfil propio
 * para reutilizar la pantalla. Solo datos públicos de la API; nada de lo que la partida oculta.
 */
export class LookupService {
  private readonly cache = new Map<string, { at: number; profile: ProfileData }>();
  private readonly now: () => number;
  constructor(private readonly o: LookupOptions) {
    this.now = o.now ?? Date.now;
  }

  async lookup(riotId: string): Promise<LookupResult> {
    const id = splitRiotId(riotId);
    if (!id)
      return {
        ok: false,
        code: 'invalid',
        message: 'Escribí el Riot ID completo, con su etiqueta: Nombre#TAG.',
      };
    const api = this.o.api;
    if (!api)
      return {
        ok: false,
        code: 'no_key',
        message: 'Para buscar jugadores hace falta la conexión con Riot (no está activa).',
      };
    const platform = this.o.platform();
    const key = `${platform}:${id.gameName.toLowerCase()}#${id.tagLine.toLowerCase()}`;
    const hit = this.cache.get(key);
    const ttl = this.o.ttlMs ?? 5 * 60_000;
    if (hit && this.now() - hit.at < ttl) return { ok: true, profile: hit.profile };
    try {
      const acc = await api.account(platform, id.gameName, id.tagLine);
      if (!acc) return this.notFound(id);
      const [entries, masteries, ids, sm] = await Promise.all([
        api.leagueEntries(platform, acc.puuid).catch(() => null),
        api.masteryTop(platform, acc.puuid, 5).catch(() => []),
        api.recentMatchIds(platform, acc.puuid, LOOKUP_MATCHES).catch(() => []),
        api.summoner?.(platform, acc.puuid).catch(() => null) ?? Promise.resolve(null),
      ]);
      const detail = await Promise.all(
        ids.slice(0, LOOKUP_MATCHES).map((mid) => api.scoutMatch(platform, mid).catch(() => null)),
      );
      const matches = detail
        .map((m) => (m ? matchToProfile(m, acc.puuid) : null))
        .filter((m): m is ProfileMatch => m !== null)
        .sort((a, b) => b.createdAt - a.createdAt);
      const profile: ProfileData = {
        available: true,
        reason: '',
        summoner: {
          gameName: id.gameName,
          tagLine: id.tagLine,
          // 0 = desconocido (la pantalla lo oculta).
          level: sm?.summonerLevel ?? 0,
          profileIconId: sm?.profileIconId ?? 0,
        },
        ranked: (entries ?? []).map((e) => ({
          queueType: e.queueType,
          tier: e.tier,
          division: e.rank || 'NA',
          lp: e.leaguePoints,
          wins: e.wins,
          losses: e.losses,
          hotStreak: e.hotStreak,
        })),
        highest: null,
        matches,
        playedWith: playedWith(matches),
        lpHistory: [],
        masteries: masteries.map((x): Mastery => ({
          championId: x.championId,
          level: 0,
          points: x.championPoints,
        })),
        reference: null,
        updatedAt: this.now(),
      };
      this.cache.set(key, { at: this.now(), profile });
      return { ok: true, profile };
    } catch (err) {
      if (err instanceof RiotAuthError)
        return { ok: false, code: 'auth', message: 'La key de Riot no es válida.' };
      if (err instanceof RiotApiError && err.status === 404) return this.notFound(id);
      if (err instanceof RiotApiError && err.status === 429)
        return {
          ok: false,
          code: 'busy',
          message: 'Riot pidió esperar un poco. Probá de nuevo en un minuto.',
        };
      this.o.log?.warn({ err: String(err) }, 'Búsqueda de jugador falló');
      return {
        ok: false,
        code: 'busy',
        message: 'No pude consultar a Riot ahora. Probá de nuevo.',
      };
    }
  }

  private notFound(id: { gameName: string; tagLine: string }): LookupResult {
    return {
      ok: false,
      code: 'not_found',
      message: `No encontré a ${id.gameName}#${id.tagLine} en esta región. Revisá el nombre, la etiqueta y la región.`,
    };
  }
}
