import {
  isScoutable,
  scoutTags,
  splitRiotId,
  type Champion,
  type LivePlayer,
  type LiveSnapshot,
  type Platform,
  type ScoutedPlayer,
} from '@lolcoach/shared';
import type { ActiveGame, LeagueEntries, Match, MasteryOne } from '../riot/endpoints';
import { RiotApiError, RiotAuthError } from '../riot/client';
import type { StateStore } from '../state';

/** Lo que el scouting necesita de la API de Riot (el `RiotApi` real lo cumple; los tests usan uno falso). */
export interface ScoutApi {
  account(platform: Platform, gameName: string, tagLine: string): Promise<{ puuid: string } | null>;
  leagueEntries(platform: Platform, puuid: string): Promise<LeagueEntries | null>;
  masteryOne(platform: Platform, puuid: string, championId: number): Promise<MasteryOne | null>;
  masteryTop(
    platform: Platform,
    puuid: string,
    count?: number,
    priority?: number,
  ): Promise<Array<{ championId: number; championPoints: number }>>;
  activeGame(platform: Platform, puuid: string): Promise<ActiveGame | null>;
  recentMatchIds(platform: Platform, puuid: string, count?: number): Promise<string[]>;
  scoutMatch(platform: Platform, matchId: string): Promise<Match | null>;
}

export interface ScoutingOptions {
  api: ScoutApi | undefined;
  state: StateStore;
  platform: () => Platform;
  champions: () => ReadonlyMap<number, Champion> | undefined;
  log: { info(o: object, m?: string): void; warn(o: object, m?: string): void };
  /** Cuántas partidas recientes se piden por jugador (cada una es 1 pedido; el límite de Riot manda). */
  recentMatches?: number;
}

/**
 * Scouting de los rivales con nombre visible: rango, maestría con el campeón actual y partidas recientes → etiquetas (OTP, Primera vez, En racha, Smurf probable…).
 * Solo consulta jugadores que la propia partida ya muestra con su Riot ID (nada de des-anonimizar el champ select) y solo datos públicos de la API.
 * Se hace por etapas para que lo barato (rango y maestría) aparezca enseguida y lo caro (partidas) llegue después.
 */
export class ScoutingService {
  private key = '';
  private generation = 0;
  private players: ScoutedPlayer[] = [];
  /** PUUID por Riot ID (nombre en minúsculas) para no repetir consultas durante la partida. */
  private readonly puuids = new Map<string, string>();
  /** Resumen (victoria, campeón) por partida y jugador, solo en MEMORIA: no se guarda ningún JSON de partidas. */
  private readonly summaries = new Map<
    string,
    { win: boolean; championId: number; role: string } | null
  >();

  constructor(private readonly o: ScoutingOptions) {}

  get current(): readonly ScoutedPlayer[] {
    return this.players;
  }

  /** Se llama con cada snapshot de la partida: arranca (una sola vez por conjunto de rivales) o ignora. */
  onSnapshot(snapshot: LiveSnapshot | null): void {
    if (!snapshot) return this.reset();
    if (!this.o.api) return;
    const me = snapshot.players.find((p) => p.isActive);
    if (!me) return;
    // Rivales primero y después los aliados (el aviso del lobby habla de los dos equipos); la prioridad de los aliados es la misma cola de Riot.
    const enemies = [
      ...snapshot.players.filter((p) => p.team !== me.team && isScoutable(p)),
      ...snapshot.players.filter((p) => p.team === me.team && !p.isActive && isScoutable(p)),
    ];
    if (enemies.length === 0) return;
    const key = enemies
      .map((e) => `${e.name}:${e.championId}`)
      .sort()
      .join('|');
    if (key === this.key) return;
    this.key = key;
    const gen = ++this.generation;
    const champs = this.o.champions();
    this.players = enemies.map((e) => ({
      name: e.name,
      side: e.team === me.team ? ('ally' as const) : ('enemy' as const),
      position: e.position,
      championId: e.championId,
      championName:
        e.championId !== null
          ? (champs?.get(e.championId)?.name ?? e.championName)
          : e.championName,
      status: 'pending' as const,
      error: null,
      rank: null,
      mastery: null,
      recent: null,
      tags: [],
    }));
    this.publish();
    void this.run(gen, me, enemies).catch((err) => {
      this.o.log.warn({ err: String(err) }, 'Scouting: falló');
    });
  }

  reset(): void {
    this.generation++;
    this.key = '';
    if (this.players.length > 0) {
      this.players = [];
      this.publish();
    }
  }

  private publish(): void {
    this.o.state.setScouting(this.players);
  }

  private update(i: number, patch: Partial<ScoutedPlayer>): void {
    const cur = this.players[i];
    if (!cur) return;
    this.players = this.players.map((p, k) => (k === i ? { ...p, ...patch } : p));
    this.publish();
  }

  private async run(gen: number, me: LivePlayer, enemies: LivePlayer[]): Promise<void> {
    const api = this.o.api!;
    const platform = this.o.platform();
    const live = () => gen === this.generation;
    const myPuuid = this.o.state.summoner?.puuid;

    // 1) Spectator: un solo pedido da el PUUID de todos (ahorra una consulta de cuenta por jugador).
    const byChampion = new Map<number, string>();
    if (myPuuid) {
      try {
        const game = await api.activeGame(platform, myPuuid);
        for (const p of game?.participants ?? [])
          if (p.puuid && !p.bot) byChampion.set(p.championId, p.puuid);
      } catch (err) {
        if (err instanceof RiotAuthError) return this.failAll(gen, 'La key de Riot no es válida');
        // sin spectator seguimos con la consulta de cuenta
      }
    }
    if (!live()) return;

    // 2) Etapa barata por jugador: PUUID, rango, maestría (en paralelo; el limitador de Riot ordena los pedidos).
    const puuids: Array<string | null> = enemies.map(() => null);
    await Promise.all(
      enemies.map(async (e, i) => {
        try {
          let puuid =
            (e.championId !== null ? byChampion.get(e.championId) : undefined) ??
            this.puuids.get(e.name.toLowerCase());
          if (!puuid) {
            const id = splitRiotId(e.name);
            if (!id) {
              this.o.log.warn(
                { name: e.name },
                'Scouting: el nombre no tiene #tag (no se puede buscar por Riot ID)',
              );
              return this.update(i, {
                status: 'error',
                error: 'Sin #tag: no puedo buscar la cuenta',
              });
            }
            try {
              const acc = await api.account(platform, id.gameName, id.tagLine);
              this.o.log.info(
                { platform, gameName: id.gameName, tagLine: id.tagLine, found: !!acc },
                'Scouting: cuenta por Riot ID',
              );
              puuid = acc?.puuid;
            } catch (err) {
              // Un 404 dice QUIÉN lo rechazó: el proxy (pedido no permitido) o Riot (cuenta inexistente).
              if (err instanceof RiotApiError && err.status === 404) {
                const blocked = /no está permitido|no permitido/i.test(err.message);
                this.o.log.warn(
                  {
                    platform,
                    gameName: id.gameName,
                    tagLine: id.tagLine,
                    host: err.host,
                    path: err.path,
                    message: err.message,
                  },
                  'Scouting: 404 al buscar la cuenta',
                );
                return this.update(i, {
                  status: 'error',
                  error: blocked
                    ? 'El proxy no permite esta consulta: actualizá la app'
                    : `Riot no encontró ${id.gameName}#${id.tagLine} en tu región`,
                });
              }
              throw err;
            }
          }
          if (!live()) return;
          if (!puuid) return this.update(i, { status: 'error', error: 'No encontré la cuenta' });
          this.puuids.set(e.name.toLowerCase(), puuid);
          puuids[i] = puuid;
          const [entries, one, top] = await Promise.all([
            api.leagueEntries(platform, puuid),
            e.championId !== null ? api.masteryOne(platform, puuid, e.championId) : null,
            api.masteryTop(platform, puuid, 5, 3),
          ]);
          if (!live()) return;
          const solo = entries?.find((x) => x.queueType === 'RANKED_SOLO_5x5');
          const topRank =
            e.championId !== null
              ? top.findIndex((t) => t.championId === e.championId) + 1 || null
              : null;
          const second = top.find((t) => t.championId !== e.championId)?.championPoints;
          const base = this.players[i]!;
          const rank = solo
            ? {
                tier: solo.tier,
                division: solo.rank,
                leaguePoints: solo.leaguePoints,
                wins: solo.wins,
                losses: solo.losses,
                hotStreak: solo.hotStreak,
              }
            : null;
          const mastery = {
            points: one?.championPoints ?? 0,
            level: one?.championLevel ?? 0,
            topRank,
          };
          this.facts.set(i, { second });
          this.update(i, {
            status: 'partial',
            rank,
            mastery,
            tags: scoutTags({
              championName: base.championName,
              rank,
              mastery,
              secondTopPoints: second,
              recent: null,
              masteryKnown: true,
            }),
          });
        } catch (err) {
          if (err instanceof RiotAuthError) return this.failAll(gen, 'La key de Riot no es válida');
          this.update(i, { status: 'error', error: 'No pude consultar a este jugador' });
        }
      }),
    );
    if (!live()) return;

    // 3) Etapa cara: partidas recientes (racha, OTP por historial, smurf).
    const count = this.o.recentMatches ?? 8;
    await Promise.all(
      enemies.map(async (e, i) => {
        const puuid = puuids[i];
        if (!puuid || this.players[i]?.status === 'error') return;
        try {
          const ids = await api.recentMatchIds(platform, puuid, count);
          const results: boolean[] = [];
          const roles: Record<string, number> = {};
          let onChampion = 0;
          for (const id of ids) {
            const key = `${id}:${puuid}`;
            let sum = this.summaries.get(key);
            if (sum === undefined) {
              const m = await api.scoutMatch(platform, id);
              const mine = m?.info.participants.find((p) => p.puuid === puuid);
              sum = mine
                ? { win: mine.win, championId: mine.championId, role: mine.teamPosition ?? '' }
                : null; // del JSON solo se conserva esto
              if (this.summaries.size > 500) this.summaries.clear();
              this.summaries.set(key, sum);
            }
            if (!live()) return;
            if (!sum) continue;
            results.push(sum.win);
            if (sum.role) roles[sum.role] = (roles[sum.role] ?? 0) + 1;
            if (e.championId !== null && sum.championId === e.championId) onChampion++;
          }
          const recent = {
            games: results.length,
            wins: results.filter(Boolean).length,
            onChampion,
            results,
            roles,
          };
          const cur = this.players[i]!;
          this.update(i, {
            status: 'done',
            recent,
            tags: scoutTags({
              championName: cur.championName,
              rank: cur.rank,
              mastery: cur.mastery,
              secondTopPoints: this.facts.get(i)?.second,
              recent,
              masteryKnown: true,
            }),
          });
        } catch (err) {
          if (err instanceof RiotAuthError) return this.failAll(gen, 'La key de Riot no es válida');
          // lo que ya se mostró (rango y maestría) queda; solo faltan las partidas
          this.update(i, { status: 'partial', error: 'Sin partidas recientes' });
        }
      }),
    );
    this.o.log.info({ players: this.players.length }, 'Scouting listo');
  }

  private readonly facts = new Map<number, { second: number | undefined }>();

  private failAll(gen: number, message: string): void {
    if (gen !== this.generation) return;
    this.players = this.players.map((p) => ({ ...p, status: 'error' as const, error: message }));
    this.publish();
  }
}
