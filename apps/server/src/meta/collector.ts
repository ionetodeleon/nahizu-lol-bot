import type { Champion, ItemIndex, Platform, ThreatTag } from '@lolcoach/shared';
import { RiotAuthError } from '../riot/client';
import {
  LADDER_TIERS,
  RANKED_SOLO_QUEUE_ID,
  patchOf,
  type LadderTier,
  type RiotApi,
} from '../riot/endpoints';
import { participantRow, type ParticipantRow } from './extract';
import type { Group, MetaStore } from './store';
import { comparePatches } from './stats';

export interface CollectorOptions {
  api: RiotApi;
  store: MetaStore;
  log: {
    info(o: object | string, m?: string): void;
    warn(o: object | string, m?: string): void;
    debug(o: object | string, m?: string): void;
  };
  platforms: Platform[];
  tiers?: LadderTier[];
  /** Ids numéricos de campeones de interés. Vacío/ausente = todos. */
  champions?: ReadonlySet<number> | undefined;
  /** Parche vigente (de Data Dragon): se descartan partidas de parches ANTERIORES. */
  currentPatch: () => string;
  items: ItemIndex;
  championsMap: ReadonlyMap<number, Champion>;
  matchesPerPlayer?: number;
  maxAgeDays?: number;
  minDurationSec?: number;
  ladderRefreshMs?: number;
  recheckMs?: number;
  /** Cada cuántas partidas nuevas se recalculan los agregados. */
  aggregateEvery?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export interface CollectorStats {
  players: number;
  matchesSeen: number;
  matchesUsed: number;
  matchesSkipped: number;
  timelines: number;
  errors: number;
  ladderEntriesWithoutPuuid: number;
}

const HOUR = 3_600_000;

/**
 * Recolector de la meta: league-v4 (Challenger/GM/Master) → match-v5 por jugador, solo ranked solo/duo del parche vigente.
 * Dedup por matchId (también se registran las descartadas para no volver a pedirlas). Reanudable: todo el estado vive en SQLite.
 */
export class MetaCollector {
  readonly stats: CollectorStats = {
    players: 0,
    matchesSeen: 0,
    matchesUsed: 0,
    matchesSkipped: 0,
    timelines: 0,
    errors: 0,
    ladderEntriesWithoutPuuid: 0,
  };
  private readonly pending = new Map<string, Group>();
  private newSinceAggregate = 0;
  private readonly now: () => number;

  constructor(private readonly o: CollectorOptions) {
    this.now = o.now ?? Date.now;
  }

  private get matchesPerPlayer() {
    return this.o.matchesPerPlayer ?? 20;
  }

  /** Actualiza la lista de jugadores desde la escalera si pasó el intervalo. */
  async refreshLadders(signal?: AbortSignal, force = false): Promise<void> {
    for (const platform of this.o.platforms) {
      const stamp = `ladder:${platform}`;
      const last = Number(this.o.store.kvGet(stamp) ?? 0);
      if (!force && this.now() - last < (this.o.ladderRefreshMs ?? 6 * HOUR)) continue;
      for (const tier of this.o.tiers ?? LADDER_TIERS) {
        if (signal?.aborted) return;
        const list = await this.o.api.ladder(platform, tier);
        const puuids = (list?.entries ?? []).flatMap((e) => (e.puuid ? [e.puuid] : []));
        this.stats.ladderEntriesWithoutPuuid += (list?.entries.length ?? 0) - puuids.length;
        this.o.store.upsertPlayers(platform, tier, puuids);
        this.o.log.info({ platform, tier, players: puuids.length }, 'Meta: escalera actualizada');
      }
      this.o.store.kvSet(stamp, String(this.now()));
    }
  }

  private flush(): void {
    if (this.pending.size === 0) return;
    this.o.store.aggregateGroups([...this.pending.values()]);
    this.pending.clear();
    this.newSinceAggregate = 0;
  }

  /** Procesa una partida nueva. Devuelve `true` si se usó (no si se descartó). */
  private async collectMatch(
    platform: Platform,
    matchId: string,
    signal?: AbortSignal,
  ): Promise<boolean> {
    const { api, store, items, championsMap } = this.o;
    const match = await api.match(platform, matchId);
    this.stats.matchesSeen++;
    if (!match) {
      store.insertMatch(
        {
          matchId,
          platform,
          patch: '?',
          queue: 0,
          duration: 0,
          hasTimeline: false,
          skipped: 'no encontrada',
        },
        [],
      );
      this.stats.matchesSkipped++;
      return false;
    }
    const patch = patchOf(match.info.gameVersion);
    const base = {
      matchId,
      platform,
      patch,
      queue: match.info.queueId,
      duration: match.info.gameDuration,
    };
    const skip = (reason: string) => {
      store.insertMatch({ ...base, hasTimeline: false, skipped: reason }, []);
      this.stats.matchesSkipped++;
      return false;
    };
    if (match.info.queueId !== RANKED_SOLO_QUEUE_ID) return skip('cola');
    if (match.info.gameDuration < (this.o.minDurationSec ?? 300)) return skip('remake');
    if (comparePatches(patch, this.o.currentPatch()) < 0) return skip('parche anterior');

    const wanted = this.o.champions && this.o.champions.size > 0 ? this.o.champions : undefined;
    const chosen = match.info.participants.filter((p) => !wanted || wanted.has(p.championId));
    if (chosen.length === 0) return skip('sin campeones de interés');
    if (signal?.aborted) return false;

    // El timeline cuesta 1 pedido más: solo si hay algo que registrar.
    let timeline: Awaited<ReturnType<RiotApi['timeline']>> = null;
    try {
      timeline = await api.timeline(platform, matchId);
      if (timeline) this.stats.timelines++;
    } catch (err) {
      if (err instanceof RiotAuthError) throw err;
      this.o.log.warn({ matchId, err: String(err) }, 'Meta: sin timeline (sigo sin él)');
    }
    const tagsByTeam = new Map<number, ThreatTag[]>();
    const rows: ParticipantRow[] = chosen.map((p) =>
      participantRow(match, p, {
        champions: championsMap,
        items,
        timeline: timeline ?? undefined,
        tagsByTeam,
      }),
    );
    const touched = store.insertMatch({ ...base, hasTimeline: timeline !== null }, rows);
    for (const g of touched) this.pending.set(`${g.patch}|${g.championId}|${g.role}`, g);
    this.stats.matchesUsed++;
    if (++this.newSinceAggregate >= (this.o.aggregateEvery ?? 25)) this.flush();
    return true;
  }

  /** Todas las partidas nuevas de un jugador. Devuelve cuántas se usaron. */
  async collectPlayer(platform: Platform, puuid: string, signal?: AbortSignal): Promise<number> {
    const startTime = Math.floor((this.now() - (this.o.maxAgeDays ?? 14) * 24 * HOUR) / 1000);
    const ids = await this.o.api.matchIds(platform, puuid, {
      count: this.matchesPerPlayer,
      startTime,
    });
    let used = 0;
    for (const id of ids) {
      if (signal?.aborted) return used;
      if (this.o.store.hasMatch(id)) continue; // dedup por matchId: ni se pide
      try {
        if (await this.collectMatch(platform, id, signal)) used++;
      } catch (err) {
        if (err instanceof RiotAuthError) throw err;
        this.stats.errors++;
        this.o.log.warn(
          { matchId: id, err: String(err) },
          'Meta: error con una partida (sigo con la próxima)',
        );
      }
    }
    return used;
  }

  /** Una pasada por los jugadores que tocan revisar. Devuelve cuántos jugadores procesó. */
  async runOnce(signal?: AbortSignal, batch = 50): Promise<number> {
    let processed = 0;
    for (const platform of this.o.platforms) {
      const due = this.o.store.duePlayers(platform, this.o.recheckMs ?? 6 * HOUR, batch);
      for (const { puuid } of due) {
        if (signal?.aborted) {
          this.flush();
          return processed;
        }
        try {
          await this.collectPlayer(platform, puuid, signal);
          this.o.store.markChecked(platform, puuid);
          this.stats.players++;
          processed++;
        } catch (err) {
          if (err instanceof RiotAuthError) {
            this.flush();
            throw err;
          }
          this.stats.errors++;
          this.o.log.warn(
            { err: String(err) },
            'Meta: error con un jugador (queda para la próxima pasada)',
          );
        }
      }
    }
    this.flush();
    return processed;
  }

  /** Corre hasta que se aborte la señal. Si no hay jugadores pendientes, espera y vuelve a mirar la escalera. */
  async run(signal: AbortSignal, idleMs = 10 * 60_000): Promise<void> {
    const sleep =
      this.o.sleep ??
      ((ms: number) =>
        new Promise<void>((r) => {
          const t = setTimeout(r, ms);
          signal.addEventListener(
            'abort',
            () => {
              clearTimeout(t);
              r();
            },
            { once: true },
          );
        }));
    while (!signal.aborted) {
      await this.refreshLadders(signal);
      const n = await this.runOnce(signal);
      if (n === 0 && !signal.aborted) {
        this.o.log.info({ stats: this.stats }, 'Meta: no hay jugadores pendientes; espero');
        await sleep(idleMs);
      }
    }
    this.flush();
  }
}
