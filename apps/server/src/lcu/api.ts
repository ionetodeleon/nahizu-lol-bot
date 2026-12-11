import { SummonerInfo, type ChampSelectState, type GameflowPhase } from '@lolcoach/shared';
import { parseChampSelectSession } from './champ-select';
import { toGameflowPhase } from './gameflow';
import { LcuHttpError, type LcuHttp } from './http';

const RawSummoner = SummonerInfo.partial({ gameName: true, tagLine: true }).extend({
  displayName: SummonerInfo.shape.gameName.optional(),
});

/** Endpoints de la LCU que usa la app: lectura de estado y escritura de lo que el usuario pide importar (runas, hechizos, item set). */
export class LcuApi {
  constructor(readonly http: LcuHttp) {}

  async currentSummoner(): Promise<SummonerInfo | null> {
    try {
      return parseSummoner(await this.http.get('/lol-summoner/v1/current-summoner'));
    } catch (err) {
      if (err instanceof LcuHttpError && (err.status === 404 || err.status === 500)) return null; // sin sesión todavía
      throw err;
    }
  }

  async gameflowPhase(): Promise<GameflowPhase> {
    return toGameflowPhase(await this.http.get('/lol-gameflow/v1/gameflow-phase'));
  }

  gameflowSession(): Promise<unknown> {
    return this.http.get('/lol-gameflow/v1/session');
  }

  async champSelect(): Promise<ChampSelectState | null> {
    try {
      return parseChampSelectSession(await this.http.get('/lol-champ-select/v1/session')) ?? null;
    } catch (err) {
      if (err instanceof LcuHttpError && err.status === 404) return null; // no hay champ select
      throw err;
    }
  }

  /** Modo de ventana del juego (`General.WindowMode` de los ajustes del cliente: 0 pantalla completa, 1 ventana, 2 sin bordes). `null` si no se puede leer. */
  async windowMode(): Promise<WindowMode | null> {
    try {
      return parseWindowMode(await this.http.get('/lol-game-settings/v1/game-settings'));
    } catch {
      return null;
    }
  }

  /** Colas del cliente (id, nombre, modo y disponibilidad). */
  queues(): Promise<unknown> {
    return this.http.get('/lol-game-queues/v1/queues');
  }

  /** Rango del jugador (liga, división, LP, victorias y derrotas por cola). */
  rankedStats(): Promise<unknown> {
    return this.http.get('/lol-ranked/v1/current-ranked-stats');
  }
  /** Partidas recientes del propio jugador (la LCU las trae del cliente: no hace falta key de Riot). */
  matchHistory(begIndex: number, endIndex: number): Promise<unknown> {
    return this.http.get(
      `/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=${begIndex}&endIndex=${endIndex}`,
    );
  }

  /** Detalle de una partida terminada (los 10 jugadores): sirve para el rival de línea y "Jugaste con". */
  matchDetail(gameId: number): Promise<unknown> {
    return this.http.get(`/lol-match-history/v1/games/${gameId}`);
  }
  /** Maestrías del propio jugador. */
  championMastery(): Promise<unknown> {
    return this.http.get('/lol-champion-mastery/v1/local-player/champion-mastery');
  }

  perkPages(): Promise<unknown> {
    return this.http.get('/lol-perks/v1/pages');
  }
  currentPerkPage(): Promise<unknown> {
    return this.http.get('/lol-perks/v1/currentpage');
  }
  perkInventory(): Promise<unknown> {
    return this.http.get('/lol-perks/v1/inventory');
  }
  itemSets(summonerId: number): Promise<unknown> {
    return this.http.get(`/lol-item-sets/v1/item-sets/${summonerId}/sets`);
  }

  // ── Escrituras (solo importan lo que la app recomienda; no automatizan nada del juego) ──
  deletePerkPage(id: number): Promise<unknown> {
    return this.http.delete(`/lol-perks/v1/pages/${id}`);
  }
  createPerkPage(page: Record<string, unknown>): Promise<unknown> {
    return this.http.post('/lol-perks/v1/pages', page);
  }
  setCurrentPerkPage(id: number): Promise<unknown> {
    return this.http.put('/lol-perks/v1/currentpage', id);
  }
  /** Selección actual del jugador en el champ select (hechizos y aspecto): sirve para verificar lo que quedó. */
  mySelection(): Promise<unknown> {
    return this.http.get('/lol-champ-select/v1/session/my-selection');
  }
  /** Hechizos: `spell1Id` = tecla D, `spell2Id` = tecla F. */
  setMySelection(sel: { spell1Id: number; spell2Id: number }): Promise<unknown> {
    return this.http.patch('/lol-champ-select/v1/session/my-selection', sel);
  }
  putItemSets(summonerId: number, body: unknown): Promise<unknown> {
    return this.http.put(`/lol-item-sets/v1/item-sets/${summonerId}/sets`, body);
  }
}

export function parseSummoner(raw: unknown): SummonerInfo | null {
  const p = RawSummoner.safeParse(raw);
  if (!p.success) return null;
  const r = p.data;
  return {
    summonerId: r.summonerId,
    puuid: r.puuid,
    gameName: r.gameName ?? r.displayName ?? '',
    tagLine: r.tagLine ?? '',
    summonerLevel: r.summonerLevel,
    ...(r.profileIconId !== undefined ? { profileIconId: r.profileIconId } : {}),
  };
}

export type WindowMode = 'fullscreen' | 'windowed' | 'borderless';

/** `General.WindowMode`: 0 = pantalla completa, 1 = ventana, 2 = sin bordes. Cualquier otra forma, `null` (no se inventa). */
export function parseWindowMode(raw: unknown): WindowMode | null {
  const general = (raw as { General?: { WindowMode?: unknown } } | null)?.General;
  const v = general?.WindowMode;
  return v === 0 ? 'fullscreen' : v === 1 ? 'windowed' : v === 2 ? 'borderless' : null;
}
