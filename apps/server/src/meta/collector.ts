import {
  DIVISIONS,
  EXCLUDED_QUEUES,
  MODE_PROFILES,
  MODE_QUEUES,
  MODE_ROLE,
  TIERS,
  isApex,
  isModeProfile,
  tierRank,
  tiersFrom,
  type Champion,
  type ItemIndex,
  type MetaProfile,
  type ModeProfile,
  type Platform,
  type ThreatTag,
  type Tier,
} from '@lolcoach/shared';
import { RiotAuthError } from '../riot/client';
import {
  LADDER_TIERS,
  RANKED_SOLO_QUEUE_ID,
  patchOf,
  type LadderTier,
  type RiotApi,
} from '../riot/endpoints';
import { participantRow, type ParticipantRow } from './extract';
import { comparePatches } from './stats';
import type { Group, MetaStore } from './store';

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
  /**
   * Perfiles de la meta. Sin esto (modo simple) todo va al perfil estándar y solo se mira Master+.
   * Con esto: "Builds (estándar)" muestrea desde `standardMinTier` en `standardPlatforms` (parejo entre ligas y regiones) y
   * "High elo" toma Master+ de `highEloPlatforms`; `highEloShare` es la parte del esfuerzo que va a Master+ en esas plataformas.
   */
  profiles?: {
    standardMinTier: Tier;
    standardPlatforms: Platform[];
    highEloPlatforms: Platform[];
    highEloShare: number;
  };
  /**
   * Parte de los jugadores que se dedica a cada modo (`{ aram: 0.2, mayhem: 0.05 }`); el resto va a la Grieta. En un modo se piden SUS partidas
   * (sin filtro de liga ni de campeón) y se guardan con rol `ALL`. Un modo que no devuelve partidas (URF fuera de temporada) se apaga un rato.
   */
  modes?: Partial<Record<ModeProfile, number>>;
  /** Colas que se saben ACTIVAS (p. ej. 2400 por `queues:list`): su modo nunca se saltea ni se apaga; se busca con presupuesto fijo en cada corrida. */
  activeQueues?: number[];
  /** Jugadores conocidos de un modo (p. ej. alguien que juega Caos): se suman como semillas del modo. */
  extraSeeds?: Array<{ platform: string; puuid: string }>;
  /** Tope de jugadores de ARAM que se revisan por plataforma buscando un modo activo sin partidas (por defecto 300). */
  huntPlayers?: number;
  /** Partidas por jugador en un modo (por defecto, las mismas que en la Grieta). */
  modeMatchesPerPlayer?: number;
  /** Páginas de una liga con divisiones que se piden cuando quedan pocos jugadores sin revisar en ella. */
  cellRefillBelow?: number;
  /** Ids numéricos de campeones de interés. Vacío/ausente = todos (sin filtro por maestría). */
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
  /** Con filtro de campeones: cuántos de la maestría de cada jugador se miran (por defecto 5). */
  masteryTop?: number;
  /** Cada cuánto se vuelve a evaluar la maestría de un jugador (por defecto 7 días). */
  masteryTtlMs?: number;
  /** Jugadores evaluados por maestría entre dos tandas de partidas (por defecto 15). */
  masteryBatch?: number;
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
  /** Jugadores evaluados por maestría / de ellos, los que sirven. */
  masteryChecked: number;
  playersUseful: number;
  /** Partidas que NO se pidieron porque la lista ya había llegado a un parche anterior. */
  matchesSpared: number;
  /** Partidas útiles por perfil (una partida de un Master de Corea cuenta en los dos). */
  byProfile: Record<MetaProfile, number>;
  /** Por modo: jugadores revisados (de la escalera / semillas vistas en partidas del modo), ids encontrados y partidas usadas. */
  modes: Record<ModeProfile, ModeStats>;
}

export interface ModeStats {
  ladderPlayers: number;
  seedPlayers: number;
  idsFound: number;
  matchesUsed: number;
  /** Ids que ya estaban guardados (se saltean sin pedirlos). */
  dupes: number;
  /** Partidas descartadas por motivo (`cola`, `remake`, `parche anterior`…). */
  skips: Record<string, number>;
  /** Primeros errores (para diagnosticar sin los logs). */
  errorSamples: string[];
}

/** A qué perfiles sirve un jugador (según su liga y plataforma). */
interface Member {
  /** Un solo perfil de modo (ARAM, Caos, URF), o los de la Grieta. */
  profiles: MetaProfile[];
  tier: string;
}

type MatchOutcome = 'used' | 'skipped' | 'old' | 'aborted';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Jugadores semilla que se revisan por turno de un modo. */
/** `gameMode` de la partida (Match-v5) → perfil del modo. */
const MODE_BY_GAME_MODE: Record<string, ModeProfile> = {
  ARAM: 'aram',
  KIWI: 'mayhem',
  URF: 'urf',
  ARURF: 'urf',
  CHERRY: 'arena',
};

const SEEDS_PER_TURN = 3;
/** Semillas que un modo sin jugadores toma de ARAM cuando arranca. */
const BORROWED_SEEDS = 30;

/**
 * Recolector de la meta: league-v4 (Challenger/GM/Master) → match-v5 por jugador, solo ranked solo/duo del parche vigente.
 *
 * - **Una cola por plataforma, en paralelo**: cada plataforma tiene su trabajador. (Los pedidos de `match-v5` comparten el límite de su
 *   región de routing —`la2` y `na1` van por `americas`, `kr` por `asia`—: el `RiotClient` ya lo respeta.)
 * - **Filtro por maestría** (con `META_CHAMPIONS`): 1 pedido por jugador (`champion-mastery-v4`, top 5) decide si vale la pena bajar sus partidas;
 *   los que juegan esos campeones de forma intensiva (OTP) van primero. El resultado queda en SQLite.
 * - **Sin pedir de más**: las listas vienen del más nuevo al más viejo, así que al ver una partida de un parche anterior se corta el resto;
 *   y `startTime` se ajusta al final del parche anterior apenas se aprende.
 * - Dedup por matchId (también se registran las descartadas). Reanudable: todo el estado vive en SQLite.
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
    masteryChecked: 0,
    playersUseful: 0,
    matchesSpared: 0,
    byProfile: { standard: 0, high_elo: 0, aram: 0, mayhem: 0, urf: 0, arena: 0, personal: 0 },
    modes: Object.fromEntries(
      MODE_PROFILES.map((m) => [
        m,
        {
          ladderPlayers: 0,
          seedPlayers: 0,
          idsFound: 0,
          matchesUsed: 0,
          dupes: 0,
          skips: {},
          errorSamples: [],
        },
      ]),
    ) as unknown as Record<ModeProfile, ModeStats>,
  };
  private readonly pending = new Map<string, Group>();
  private readonly modeAcc = new Map<string, number>();
  private readonly modeMiss = new Map<ModeProfile, number>();
  private readonly modeOff = new Map<ModeProfile, number>();
  private newSinceAggregate = 0;
  private lastSkip = '';
  private readonly now: () => number;

  constructor(private readonly o: CollectorOptions) {
    this.now = o.now ?? Date.now;
    // Si cambió el conjunto de campeones de interés, lo evaluado por maestría ya no vale.
    const wanted = [...(o.champions ?? [])].sort((a, b) => a - b).join(',');
    if (o.store.kvGet('mastery_set') !== wanted) {
      o.store.resetMastery();
      o.store.kvSet('mastery_set', wanted);
    }
  }

  private get wanted(): ReadonlySet<number> | undefined {
    return this.o.champions && this.o.champions.size > 0 ? this.o.champions : undefined;
  }
  private get matchesPerPlayer() {
    return this.o.matchesPerPlayer ?? 20;
  }

  /** Perfiles a los que sirve un jugador de esa plataforma y liga. */
  profilesFor(platform: Platform, tier: string): MetaProfile[] {
    const cfg = this.o.profiles;
    if (!cfg) return ['standard'];
    const out: MetaProfile[] = [];
    if (cfg.standardPlatforms.includes(platform) && tierRank(tier) >= tierRank(cfg.standardMinTier))
      out.push('standard');
    if (cfg.highEloPlatforms.includes(platform) && isApex(tier)) out.push('high_elo');
    return out;
  }

  /** Ligas que hay que mirar en una plataforma. */
  private tiersFor(platform: Platform): Tier[] {
    const cfg = this.o.profiles;
    if (!cfg) return [];
    const set = new Set<Tier>();
    if (cfg.standardPlatforms.includes(platform))
      for (const t of tiersFrom(cfg.standardMinTier)) set.add(t);
    if (cfg.highEloPlatforms.includes(platform)) for (const t of tiersFrom('MASTER')) set.add(t);
    return TIERS.filter((t) => set.has(t));
  }

  /**
   * Actualiza la lista de jugadores de UNA plataforma. Master+ se pide entero cada tanto; las ligas con divisiones (Esmeralda y abajo)
   * se piden por páginas y de a una celda (liga × división) cuando quedan pocos jugadores sin revisar en ella: así el muestreo es parejo
   * entre ligas y no se pide de más (cada página son ~205 jugadores).
   */
  async refreshLadder(platform: Platform, signal?: AbortSignal, force = false): Promise<void> {
    const cfg = this.o.profiles;
    const tiers: LadderTier[] = cfg
      ? this.tiersFor(platform)
          .filter(isApex)
          .map((t) => t.toLowerCase() as LadderTier)
      : [...(this.o.tiers ?? LADDER_TIERS)];
    const stamp = `ladder:${platform}`;
    const last = Number(this.o.store.kvGet(stamp) ?? 0);
    if (force || this.now() - last >= (this.o.ladderRefreshMs ?? 6 * HOUR)) {
      for (const tier of tiers) {
        if (signal?.aborted) return;
        const list = await this.o.api.ladder(platform, tier);
        const puuids = (list?.entries ?? []).flatMap((e) => (e.puuid ? [e.puuid] : []));
        this.stats.ladderEntriesWithoutPuuid += (list?.entries.length ?? 0) - puuids.length;
        this.o.store.upsertPlayers(platform, tier.toUpperCase(), puuids);
        this.o.log.info({ platform, tier, players: puuids.length }, 'Meta: escalera actualizada');
      }
      this.o.store.kvSet(stamp, String(this.now()));
    }
    if (!cfg) return;
    const recheck = this.o.recheckMs ?? 6 * HOUR;
    for (const tier of this.tiersFor(platform).filter((t) => !isApex(t))) {
      for (const division of DIVISIONS) {
        if (signal?.aborted) return;
        const cell = this.o.store.cell(platform, tier, division);
        if (cell.exhausted) {
          // Pasó la última página: se reinicia cuando ya se revisó a todos (las ligas cambian con el tiempo).
          if (this.o.store.pendingInCell(platform, tier, division, recheck) === 0)
            this.o.store.saveCell(platform, tier, division, 1, false);
          continue;
        }
        if (
          this.o.store.pendingInCell(platform, tier, division, recheck) >=
          (this.o.cellRefillBelow ?? 40)
        )
          continue;
        const page = await this.o.api.leaguePage(platform, tier, division, cell.nextPage);
        const puuids = page.flatMap((e) => (e.puuid ? [e.puuid] : []));
        this.o.store.upsertPlayers(platform, tier, puuids, division);
        this.o.store.saveCell(platform, tier, division, cell.nextPage + 1, page.length === 0);
        this.o.log.info(
          { platform, tier, division, page: cell.nextPage, players: puuids.length },
          'Meta: página de liga agregada',
        );
      }
    }
  }

  /** Todas las plataformas (en paralelo). */
  async refreshLadders(signal?: AbortSignal, force = false): Promise<void> {
    await Promise.all(this.o.platforms.map((p) => this.refreshLadder(p, signal, force)));
  }

  private queue(groups: Group[]): void {
    for (const g of groups)
      this.pending.set(`${g.patch}|${g.championId}|${g.role}|${g.profile ?? ''}`, g);
  }

  private flush(): void {
    if (this.pending.size === 0) return;
    this.o.store.aggregateGroups([...this.pending.values()]);
    this.pending.clear();
    this.newSinceAggregate = 0;
  }

  /** ¿Sirve este jugador para los campeones de interés? 1 pedido; el resultado se guarda para no repetirlo. */
  async evaluateMastery(platform: Platform, puuid: string): Promise<boolean> {
    const wanted = this.wanted;
    if (!wanted) return true;
    const n = this.o.masteryTop ?? 5;
    const top = await this.o.api.masteryTop(platform, puuid, n);
    const total = top.reduce((a, m) => a + m.championPoints, 0);
    let priority = 0;
    top.forEach((m, rank) => {
      if (!wanted.has(m.championId)) return;
      // Más arriba en su maestría y más peso de sus puntos totales = más OTP = más prioridad.
      priority = Math.max(priority, (n - rank) / n + (total > 0 ? m.championPoints / total : 0));
    });
    const useful = priority > 0;
    this.o.store.setMastery(platform, puuid, { useful, priority });
    this.stats.masteryChecked++;
    if (useful) this.stats.playersUseful++;
    return useful;
  }

  /** Procesa una partida nueva. */
  private async collectMatch(
    platform: Platform,
    matchId: string,
    member: Member,
    signal?: AbortSignal,
  ): Promise<MatchOutcome> {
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
      return 'skipped';
    }
    const patch = patchOf(match.info.gameVersion);
    const base = {
      matchId,
      platform,
      patch,
      queue: match.info.queueId,
      duration: match.info.gameDuration,
    };
    const skip = (reason: string): MatchOutcome => {
      this.lastSkip = reason;
      store.insertMatch({ ...base, hasTimeline: false, skipped: reason }, []);
      this.stats.matchesSkipped++;
      return 'skipped';
    };
    const mode = member.profiles.length === 1 ? member.profiles[0]! : null;
    const modeProfile = mode && isModeProfile(mode) ? mode : null;
    const queueOk = modeProfile
      ? this.queuesOf(modeProfile).includes(match.info.queueId)
      : match.info.queueId === RANKED_SOLO_QUEUE_ID;
    if (!queueOk) return skip('cola');
    if (match.info.gameDuration < (this.o.minDurationSec ?? 300)) return skip('remake');
    if (comparePatches(patch, this.o.currentPatch()) < 0) {
      // Final del parche anterior: de acá en adelante todo es del parche vigente (se usa como `startTime`).
      const end = match.info.gameCreation;
      const key = `oldpatch_end:${platform}`;
      if (end && end > Number(store.kvGet(key) ?? 0)) store.kvSet(key, String(end));
      skip('parche anterior');
      return 'old';
    }

    const wanted = modeProfile ? undefined : this.wanted; // el filtro por maestría es de la Grieta
    const chosen = match.info.participants.filter((p) => !wanted || wanted.has(p.championId));
    if (chosen.length === 0) return skip('sin campeones de interés');
    if (signal?.aborted) return 'aborted';

    const arena = modeProfile === 'arena';
    // El timeline cuesta 1 pedido más: solo si hay algo que registrar (en Arena no: los ítems y aumentos salen de la partida).
    let timeline: Awaited<ReturnType<RiotApi['timeline']>> = null;
    try {
      timeline = arena ? null : await api.timeline(platform, matchId);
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
        ...(modeProfile ? { role: MODE_ROLE } : {}),
        ...(arena ? { arena: true } : {}),
      }),
    );
    const touched = store.insertMatch({ ...base, hasTimeline: timeline !== null }, rows, member);
    // Ban rate: solo clasificatoria (los demás modos no tienen fase de bans).
    if (!modeProfile)
      store.addBans(
        patch,
        member.profiles.length ? member.profiles : ['standard'],
        match.info.teams.flatMap((t) => t.bans.map((b) => b.championId)),
      );
    // Referencia por liga: lo que hizo CADA participante de esta partida nueva (todos de una liga parecida a la del jugador recolectado).
    if (member.tier)
      for (const p of match.info.participants)
        store.addBench(member.tier, p.teamPosition || '', {
          win: p.win,
          kills: p.kills,
          deaths: p.deaths,
          assists: p.assists,
          cs: p.totalMinionsKilled + p.neutralMinionsKilled,
          vision: p.visionScore,
          durationSec: match.info.gameDuration,
        });
    this.queue(touched);
    for (const pr of member.profiles) this.stats.byProfile[pr]++;
    // Los modos no tienen escalera: los jugadores de esta partida son los próximos a revisar en ese modo.
    if (modeProfile)
      store.addModeSeeds(
        platform,
        modeProfile,
        match.info.participants.flatMap((p) => (p.puuid ? [p.puuid] : [])),
      );
    this.stats.matchesUsed++;
    if (++this.newSinceAggregate >= (this.o.aggregateEvery ?? 25)) this.flush();
    return 'used';
  }

  /** Modos con partidas recientes vistas por el descubrimiento de esta corrida, por plataforma (`null` = no corrió o falló: no se asume nada). */
  private readonly discovered = new Map<string, Set<ModeProfile>>();
  /** Búsquedas de jugadores que se salteó la última corrida porque el modo no tiene partidas recientes. */
  readonly huntSkipped: string[] = [];

  /** ¿Alguna de las colas del modo está declarada activa? Entonces no se saltea ni se apaga. */
  isActive(mode: ModeProfile): boolean {
    const act = this.o.activeQueues ?? [];
    return this.queuesOf(mode).some((q) => act.includes(q));
  }

  /** Colas de un modo: las conocidas (`MODE_QUEUES`) más las que se descubrieron jugando (`discoverQueues`). */
  queuesOf(mode: ModeProfile): number[] {
    const extra = this.readJson<Record<string, number[]>>('mode_queues_extra') ?? {};
    return [...new Set([...MODE_QUEUES[mode], ...(extra[mode] ?? [])])];
  }

  private readJson<T>(key: string): T | null {
    try {
      const raw = this.o.store.kvGet(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  /** Cuándo se vio por última vez una partida de cada modo (para decir «activo» o «sin partidas desde…»). */
  private markModeSeen(mode: ModeProfile): void {
    const st = this.readJson<Record<string, number>>('mode_last_seen') ?? {};
    st[mode] = this.now();
    this.o.store.kvSet('mode_last_seen', JSON.stringify(st));
  }

  modeLastSeen(): Record<string, number> {
    return this.readJson<Record<string, number>>('mode_last_seen') ?? {};
  }

  /**
   * Descubre qué se está jugando de verdad: mira las partidas más nuevas de unos pocos jugadores (SIN filtrar por cola) y cuenta
   * `queueId` + `gameMode`. Si aparece una cola de un modo que todavía no teníamos (Caos, URF o Arena con otro id, o una rotación nueva),
   * se agrega sola a ese modo. El resultado queda en `queues_seen` y sale en `meta-status.json`. Cuesta ≈ 1 pedido de ids por jugador
   * más una partida por id nuevo (tope `maxMatches`); nada de esto se guarda como partida de la meta.
   */
  async discoverQueues(
    platform: Platform,
    signal?: AbortSignal,
    opts: { players?: number; perPlayer?: number; maxMatches?: number } = {},
  ): Promise<Record<string, { mode: string; n: number; profile: ModeProfile | null }>> {
    const { store, api } = this.o;
    const players = opts.players ?? 12;
    const budget = { left: opts.maxMatches ?? 40 };
    const pool = [
      ...store.nextModeSeeds(platform, 'aram', -1, players), // -1: sin importar cuándo se revisaron
      ...MODE_PROFILES.filter((m) => m !== 'aram').flatMap((m) =>
        store.nextModeSeeds(platform, m, -1, 2),
      ),
    ];
    const seen =
      this.readJson<Record<string, { mode: string; n: number; profile: ModeProfile | null }>>(
        'queues_seen',
      ) ?? {};
    const extra = this.readJson<Record<string, number[]>>('mode_queues_extra') ?? {};
    const found = new Set<ModeProfile>();
    const startTime = Math.floor((this.now() - 3 * DAY) / 1000);
    for (const puuid of [...new Set(pool)].slice(0, players)) {
      if (signal?.aborted || budget.left <= 0) break;
      let ids: string[];
      try {
        ids = await api.matchIds(platform, puuid, {
          queue: null, // SIN filtro de cola: por defecto matchIds pide solo/dúo y nunca se vería Caos, URF ni Arena
          count: opts.perPlayer ?? 10,
          startTime,
        });
      } catch (err) {
        if (err instanceof RiotAuthError) throw err;
        continue;
      }
      for (const id of ids) {
        if (signal?.aborted || budget.left <= 0) break;
        if (store.hasMatch(id)) continue;
        budget.left--;
        try {
          const match = await api.match(platform, id);
          if (!match) continue;
          const q = match.info.queueId;
          const gm = (match.info.gameMode ?? '').toUpperCase();
          const profile = MODE_BY_GAME_MODE[gm] ?? null;
          const cur = seen[String(q)] ?? { mode: gm || '?', n: 0, profile };
          seen[String(q)] = { ...cur, mode: gm || cur.mode, n: cur.n + 1, profile };
          if (profile) found.add(profile);
          if (profile && !EXCLUDED_QUEUES.includes(q) && !this.queuesOf(profile).includes(q)) {
            extra[profile] = [...new Set([...(extra[profile] ?? []), q])];
            this.o.log.info(
              { queue: q, gameMode: gm, profile },
              'Meta: cola nueva descubierta para un modo',
            );
          }
        } catch (err) {
          if (err instanceof RiotAuthError) throw err;
        }
      }
    }
    store.kvSet('queues_seen', JSON.stringify(seen));
    store.kvSet('mode_queues_extra', JSON.stringify(extra));
    this.discovered.set(platform, found);
    return seen;
  }

  /**
   * Búsqueda de jugadores de un modo que todavía no dio ninguna partida (por ejemplo ARAM Caos con la cola activa pero semillas que no la juegan):
   * revisa jugadores de ARAM en tandas, con la cola del modo, hasta encontrar partidas o llegar al tope (`max` jugadores). Cada partida
   * encontrada siembra a sus 10 jugadores, así que de ahí en más la bola de nieve sigue sola en el flujo normal.
   */
  async huntMode(
    platform: Platform,
    mode: ModeProfile,
    signal?: AbortSignal,
    max?: number,
  ): Promise<number> {
    const { store } = this.o;
    const active = this.isActive(mode);
    // Un modo activo se busca con un presupuesto mayor y fijo (jugadores de ARAM, que casi siempre son los que juegan Caos).
    const limit = max ?? (active ? (this.o.huntPlayers ?? 300) : 80);
    if (mode === 'aram' || (store.countMatches(mode) > 0 && this.modeLastSeen()[mode])) return 0;
    for (const e of this.o.extraSeeds ?? [])
      if (e.platform === platform) store.addModeSeeds(platform, mode, [e.puuid]);
    store.borrowModeSeeds(platform, mode, 'aram', limit);
    let used = 0;
    let checked = 0;
    const tried: string[] = [];
    // Primero los jugadores conocidos (semillas extra), después los de ARAM en tandas.
    while (checked < limit && !signal?.aborted) {
      const batch = store.nextModeSeeds(platform, mode, 0, 5);
      if (batch.length === 0) break;
      for (const puuid of batch) {
        if (signal?.aborted) return used;
        const r = await this.collectModeOne(platform, puuid, mode, signal);
        used += r.used;
        this.stats.modes[mode].seedPlayers++;
        store.markModeSeed(platform, mode, puuid);
        tried.push(puuid);
        checked++;
      }
      if (used > 0) break; // ya hay partidas: sus jugadores quedaron sembrados
    }
    // Respaldo: si Riot reporta el modo con otro `queueId` que el esperado, se busca SIN filtro de cola y se reconoce por `gameMode`.
    if (used === 0 && active && !signal?.aborted)
      used += await this.huntByGameMode(platform, mode, tried.slice(0, 60), signal);
    this.o.log.info({ mode, checked, used, active }, 'Meta: búsqueda de jugadores del modo');
    return used;
  }

  /** Mira las partidas más nuevas SIN filtro de cola de estos jugadores y se queda con las de `gameMode` del modo (aprende su `queueId`). */
  private async huntByGameMode(
    platform: Platform,
    mode: ModeProfile,
    puuids: string[],
    signal?: AbortSignal,
  ): Promise<number> {
    const { api, store } = this.o;
    const member: Member = { profiles: [mode], tier: '' };
    let used = 0;
    let fetched = 0;
    for (const puuid of puuids) {
      if (signal?.aborted || fetched >= 150 || used > 0) break;
      let ids: string[];
      try {
        ids = await api.matchIds(platform, puuid, {
          queue: null,
          count: 20,
          startTime: this.startTimeSec(platform),
        });
      } catch (err) {
        if (err instanceof RiotAuthError) throw err;
        continue;
      }
      for (const id of ids) {
        if (signal?.aborted || fetched >= 150) break;
        if (store.hasMatch(id)) continue;
        fetched++;
        try {
          const match = await api.match(platform, id);
          if (!match) continue;
          const gm = (match.info.gameMode ?? '').toUpperCase();
          const q = match.info.queueId;
          if (MODE_BY_GAME_MODE[gm] !== mode || EXCLUDED_QUEUES.includes(q)) continue;
          if (!this.queuesOf(mode).includes(q)) {
            const extra = this.readJson<Record<string, number[]>>('mode_queues_extra') ?? {};
            extra[mode] = [...new Set([...(extra[mode] ?? []), q])];
            store.kvSet('mode_queues_extra', JSON.stringify(extra));
            this.o.log.info(
              { queue: q, gameMode: gm, mode },
              'Meta: cola descubierta por gameMode',
            );
          }
          this.stats.modes[mode].idsFound++;
          this.markModeSeen(mode);
          const out = await this.collectMatch(platform, id, member, signal);
          if (out === 'used') {
            used++;
            this.stats.modes[mode].matchesUsed++;
          }
        } catch (err) {
          if (err instanceof RiotAuthError) throw err;
          this.stats.errors++;
        }
      }
    }
    return used;
  }

  /** Desde cuándo pedir ids: lo más nuevo entre el límite por antigüedad y el final del parche anterior (si ya se aprendió). */
  private startTimeSec(platform: Platform): number {
    const byAge = this.now() - (this.o.maxAgeDays ?? 14) * DAY;
    const oldEnd = Number(this.o.store.kvGet(`oldpatch_end:${platform}`) ?? 0);
    return Math.floor(Math.max(byAge, oldEnd + 1) / 1000);
  }

  /** Todas las partidas nuevas de un jugador (del más nuevo al más viejo; se corta al llegar a un parche anterior). Devuelve cuántas se usaron. */
  async collectPlayer(
    platform: Platform,
    puuid: string,
    signal?: AbortSignal,
    tier = '',
  ): Promise<number> {
    const member: Member = { profiles: this.profilesFor(platform, tier), tier };
    if (member.profiles.length === 0) return 0;
    const kind = this.nextKind();
    if (kind !== 'sr') return this.collectModePlayer(platform, puuid, kind, signal);
    const ids = await this.o.api.matchIds(platform, puuid, {
      count: this.matchesPerPlayer,
      startTime: this.startTimeSec(platform),
    });
    let used = 0;
    for (const [i, id] of ids.entries()) {
      if (signal?.aborted) return used;
      if (this.o.store.hasMatch(id)) {
        // Dedup por matchId: ni se pide. Pero si ya está y ahora sirve a otro perfil, se copian sus filas.
        this.queue(this.o.store.addMatchProfiles(id, member.profiles, tier));
        continue;
      }
      try {
        const out = await this.collectMatch(platform, id, member, signal);
        if (out === 'used') used++;
        if (out === 'old') {
          this.stats.matchesSpared += ids.length - i - 1; // el resto es todavía más viejo: no se pide
          break;
        }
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

  /** A qué se dedica el próximo jugador: la Grieta o un modo (reparto suave según `modes`; la Grieta es el resto). */
  private nextKind(): 'sr' | ModeProfile {
    const cfg = this.o.modes;
    if (!cfg) return 'sr';
    const now = this.now();
    const w: Array<['sr' | ModeProfile, number]> = [];
    let total = 0;
    for (const m of MODE_PROFILES) {
      const share = cfg[m] ?? 0;
      if (share <= 0 || (this.modeOff.get(m) ?? 0) > now) continue;
      w.push([m, share]);
      total += share;
    }
    if (w.length === 0) return 'sr';
    w.push(['sr', Math.max(0, 1 - total)]);
    const norm = Math.max(1, total);
    let best: 'sr' | ModeProfile = 'sr';
    let bestAcc = -Infinity;
    for (const [k, share] of w) {
      const acc = (this.modeAcc.get(k) ?? 0) + share / norm;
      this.modeAcc.set(k, acc);
      if (acc > bestAcc) {
        bestAcc = acc;
        best = k;
      }
    }
    this.modeAcc.set(best, bestAcc - 1);
    return best;
  }

  /**
   * Un turno de modo (ARAM, Caos, URF, Arena). Los modos no tienen escalera: se revisan primero los jugadores vistos en partidas de ese modo
   * (`meta_mode_seeds`) y, si no hay ninguno, el jugador de la escalera sirve de arranque. Si el modo no devuelve nada varias veces seguidas
   * sin semillas, se apaga 6 h.
   */
  private async collectModePlayer(
    platform: Platform,
    ladderPuuid: string,
    mode: ModeProfile,
    signal?: AbortSignal,
  ): Promise<number> {
    const { store } = this.o;
    let seeds = store.nextModeSeeds(platform, mode, 12 * HOUR, SEEDS_PER_TURN);
    // Sin semillas propias: se toman prestadas las de ARAM (la cola con más gente) para arrancar los demás modos.
    if (seeds.length === 0 && mode !== 'aram') {
      store.borrowModeSeeds(platform, mode, 'aram', BORROWED_SEEDS);
      seeds = store.nextModeSeeds(platform, mode, 12 * HOUR, SEEDS_PER_TURN);
    }
    const ms = this.stats.modes[mode];
    let used = 0;
    if (seeds.length > 0) {
      let found = 0;
      for (const puuid of seeds) {
        if (signal?.aborted) return used;
        const r = await this.collectModeOne(platform, puuid, mode, signal);
        used += r.used;
        found += r.found;
        ms.seedPlayers++;
        store.markModeSeed(platform, mode, puuid);
      }
      this.noteModeTurn(mode, found, 30);
      return used;
    }
    const r = await this.collectModeOne(platform, ladderPuuid, mode, signal);
    ms.ladderPlayers++;
    this.noteModeTurn(mode, r.found, 15);
    return r.used;
  }

  /** Turnos seguidos sin ninguna partida: pasado el límite, el modo se apaga 6 h (¿fuera de temporada?). */
  private noteModeTurn(mode: ModeProfile, found: number, limit: number): void {
    const miss = found === 0 ? (this.modeMiss.get(mode) ?? 0) + 1 : 0;
    this.modeMiss.set(mode, miss);
    if (miss >= limit && this.isActive(mode)) {
      this.modeMiss.set(mode, 0); // cola declarada activa: no se apaga, se sigue intentando con el presupuesto normal
      return;
    }
    if (miss >= limit) {
      this.modeOff.set(mode, this.now() + 6 * HOUR);
      this.modeMiss.set(mode, 0);
      this.o.log.info(
        { mode },
        'Meta: el modo no devuelve partidas (¿fuera de temporada?); lo salteo 6 h',
      );
    }
  }

  /** Partidas de un jugador en las colas de un modo. */
  private async collectModeOne(
    platform: Platform,
    puuid: string,
    mode: ModeProfile,
    signal?: AbortSignal,
  ): Promise<{ used: number; found: number }> {
    const member: Member = { profiles: [mode], tier: '' };
    let used = 0;
    let found = 0;
    for (const queue of this.queuesOf(mode)) {
      const ids = await this.o.api.matchIds(platform, puuid, {
        queue,
        count: this.o.modeMatchesPerPlayer ?? this.matchesPerPlayer,
        startTime: this.startTimeSec(platform),
      });
      found += ids.length;
      this.stats.modes[mode].idsFound += ids.length;
      if (ids.length > 0) this.markModeSeen(mode);
      for (const [i, id] of ids.entries()) {
        if (signal?.aborted) return { used, found };
        if (this.o.store.hasMatch(id)) {
          this.stats.modes[mode].dupes++;
          continue;
        }
        try {
          const out = await this.collectMatch(platform, id, member, signal);
          if (out === 'used') {
            used++;
            this.stats.modes[mode].matchesUsed++;
          } else if (out === 'skipped' || out === 'old') {
            const sk = this.stats.modes[mode].skips;
            sk[this.lastSkip] = (sk[this.lastSkip] ?? 0) + 1;
          }
          if (out === 'old') {
            this.stats.matchesSpared += ids.length - i - 1;
            break;
          }
        } catch (err) {
          if (err instanceof RiotAuthError) throw err;
          this.stats.errors++;
          const samples = this.stats.modes[mode].errorSamples;
          if (samples.length < 3) samples.push(String(err).slice(0, 240));
          this.o.log.warn(
            { matchId: id, err: String(err) },
            'Meta: error con una partida de modo (sigo con la próxima)',
          );
        }
      }
    }
    return { used, found };
  }

  /** Próximos jugadores. En una plataforma de alto elo, `highEloShare` del lote son Master+ y el resto las demás ligas (muestreo parejo). */
  private duePlayers(platform: Platform, recheck: number, batch: number) {
    const onlyUseful = !!this.wanted;
    const cfg = this.o.profiles;
    if (!cfg || !cfg.highEloPlatforms.includes(platform))
      return this.o.store.duePlayers(platform, recheck, batch, { onlyUseful });
    const apex = ['MASTER', 'GRANDMASTER', 'CHALLENGER'];
    const nHigh = cfg.standardPlatforms.includes(platform)
      ? Math.max(1, Math.round(batch * cfg.highEloShare))
      : batch;
    return [
      ...this.o.store.duePlayers(platform, recheck, nHigh, { onlyUseful, tiers: apex }),
      ...(batch - nHigh > 0
        ? this.o.store.duePlayers(platform, recheck, batch - nHigh, {
            onlyUseful,
            excludeTiers: apex,
          })
        : []),
    ];
  }

  /**
   * Una pasada de UNA plataforma. Con filtro de campeones alterna: evaluar por maestría a un lote de jugadores → bajar las partidas de los que sirven
   * (los OTP primero) → repetir, hasta que no quede nada por hacer. Devuelve cuántos jugadores procesó.
   */
  async runOncePlatform(platform: Platform, signal?: AbortSignal, batch = 50): Promise<number> {
    const { store } = this.o;
    const recheck = this.o.recheckMs ?? 6 * HOUR;
    let processed = 0;
    const doneThisPass = new Set<string>(); // una pasada no repite jugadores, aunque `recheckMs` los vuelva a dejar pendientes
    for (;;) {
      if (signal?.aborted) break;
      let didWork = false;

      if (this.wanted) {
        const todo = store.needsMastery(
          platform,
          this.o.masteryTtlMs ?? 7 * DAY,
          this.o.masteryBatch ?? 15,
        );
        for (const { puuid } of todo) {
          if (signal?.aborted) break;
          try {
            await this.evaluateMastery(platform, puuid);
          } catch (err) {
            if (err instanceof RiotAuthError) {
              this.flush();
              throw err;
            }
            this.stats.errors++;
            this.o.log.warn(
              { err: String(err) },
              'Meta: error al evaluar la maestría (queda para la próxima)',
            );
            // Para que un jugador problemático no trabe el lote: se marca como evaluado "no útil" por ahora.
            store.setMastery(platform, puuid, { useful: false, priority: 0 });
          }
          didWork = true;
        }
      }

      const due = this.duePlayers(platform, recheck, batch).filter(
        (p) => !doneThisPass.has(p.puuid),
      );
      for (const { puuid, tier } of due) {
        if (signal?.aborted) break;
        doneThisPass.add(puuid);
        try {
          await this.collectPlayer(platform, puuid, signal, tier);
          store.markChecked(platform, puuid);
          this.stats.players++;
          processed++;
          didWork = true;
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
      if (!didWork) break;
      // Sin filtro no hay lotes de maestría: una pasada alcanza.
      if (!this.wanted) break;
    }
    this.flush();
    return processed;
  }

  /** Una pasada por todas las plataformas, **en paralelo**. Devuelve cuántos jugadores procesó. */
  async runOnce(signal?: AbortSignal, batch = 50): Promise<number> {
    const counts = await Promise.all(
      this.o.platforms.map((p) => this.runOncePlatform(p, signal, batch)),
    );
    return counts.reduce((a, b) => a + b, 0);
  }

  /** Corre hasta que se aborte la señal: un trabajador por plataforma, cada uno con su propio ritmo. */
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
    const worker = async (platform: Platform) => {
      while (!signal.aborted) {
        await this.refreshLadder(platform, signal);
        const n = await this.runOncePlatform(platform, signal);
        if (n === 0 && !signal.aborted) {
          this.o.log.info(
            { platform, stats: this.stats },
            'Meta: no hay jugadores pendientes; espero',
          );
          this.prune();
          await sleep(idleMs);
        }
      }
    };
    try {
      // Antes de recolectar: ver qué colas se están jugando de verdad y sumar las que no conocíamos.
      for (const p of this.o.platforms)
        await this.discoverQueues(p, signal).catch((err) => {
          if (err instanceof RiotAuthError) throw err;
          this.o.log.warn({ err: String(err) }, 'Meta: no pude descubrir colas (sigo igual)');
        });
      // Modos con la cola activa pero sin una sola partida todavía: buscar jugadores que sí la jueguen antes del flujo normal.
      for (const p of this.o.platforms)
        for (const m of MODE_PROFILES) {
          if ((this.o.modes?.[m] ?? 0) <= 0) continue;
          // El descubrimiento corrió y no vio NI UNA partida reciente de este modo (hoy URF): no se gastan pedidos buscando jugadores.
          const d = this.discovered.get(p);
          if (d && !d.has(m) && !this.isActive(m)) {
            this.huntSkipped.push(`${p}:${m}`);
            this.o.log.info(
              { platform: p, mode: m },
              'Meta: sin partidas recientes de este modo en el descubrimiento; salteo la búsqueda de jugadores',
            );
            continue;
          }
          await this.huntMode(p, m, signal).catch((err) => {
            if (err instanceof RiotAuthError) throw err;
            this.o.log.warn(
              { err: String(err), mode: m },
              'Meta: falló la búsqueda de jugadores del modo',
            );
          });
        }
      await Promise.all(this.o.platforms.map(worker));
    } finally {
      this.flush();
      this.prune(true);
    }
  }

  /** Retención: filas por participante solo del parche vigente y el anterior (los agregados se mantienen). */
  private prune(vacuum = false): void {
    try {
      const r = this.o.store.pruneParticipants(this.o.currentPatch(), { vacuum });
      if (r.deleted > 0)
        this.o.log.info(
          { ...r },
          'Meta: poda de filas de parches viejos (los agregados se mantienen)',
        );
    } catch (err) {
      this.o.log.warn({ err: String(err) }, 'Meta: no pude podar');
    }
  }

  /** Avance por campeón de interés (mejor rol) contra la muestra mínima: "Yone 12/30 (MIDDLE)". */
  progress(): Array<{
    championId: number;
    name: string;
    role: string | null;
    games: number;
    minSample: number;
  }> {
    const patch = this.o.currentPatch();
    return this.o.store.championProgress(this.wanted ?? [], patch).map((p) => ({
      ...p,
      name: this.o.championsMap.get(p.championId)?.name ?? `#${p.championId}`,
      minSample: this.o.store.opts.minSample,
    }));
  }
}

/** "Yone 12/30 · Samira 7/30". */
export function formatProgress(rows: ReturnType<MetaCollector['progress']>): string {
  return rows.length === 0
    ? ''
    : rows
        .map((r) => `${r.name} ${r.games}/${r.minSample}${r.role ? ` (${r.role})` : ''}`)
        .join(' · ');
}
