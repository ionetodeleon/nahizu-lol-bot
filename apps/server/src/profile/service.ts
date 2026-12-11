import {
  PROFILE_MATCH_LIMIT,
  ROLE_BENCHMARK,
  TIER_NAME_ES,
  approxReference,
  benchReference,
  duosFrom,
  parseMastery,
  parseMatchDetail,
  parseMatchHistory,
  parseRankedStats,
  roleDistribution,
  type BenchRow,
  type DuoRow,
  type LpPoint,
  type MatchDetail,
  type ProfileData,
  type SummonerInfo,
} from '@lolcoach/shared';
import type { Db } from '../db';

/** De dónde salen los datos: la LCU real (o el cliente falso del simulador). */
export interface ProfileSource {
  rankedStats(): Promise<unknown>;
  matchHistory(begIndex: number, endIndex: number): Promise<unknown>;
  matchDetail?(gameId: number): Promise<unknown>;
  championMastery?(): Promise<unknown>;
}

export interface ProfileServiceOptions {
  db: Db;
  source: () => ProfileSource | null;
  summoner: () => SummonerInfo | null;
  log: { warn(o: object, m?: string): void };
  now?: () => number;
  /** Cuánto vale la respuesta guardada (se vuelve a pedir al cliente después). */
  ttlMs?: number;
  /** Referencia por liga (de la meta): totales por liga y rol. */
  bench?: () => BenchRow[];
}

const SOLO = 'RANKED_SOLO_5x5';

/**
 * Perfil del jugador a partir de la LCU: rango (cola solo/dúo), últimas 20 partidas, maestrías, el historial de LP (que se arma acá guardando un punto
 * cada vez que cambia el rango) y la referencia de su liga (de la meta). Sin key de Riot. Lo guardado son derivados (liga, división, LP); las partidas se
 * piden al cliente en cada consulta.
 */
export class ProfileService {
  private cache: { at: number; data: ProfileData } | null = null;
  private readonly details = new Map<number, MatchDetail | null>();
  private duosCache: { at: number; rows: DuoRow[] } | null = null;
  private readonly now: () => number;

  constructor(private readonly o: ProfileServiceOptions) {
    this.now = o.now ?? Date.now;
  }

  /** Guarda un punto de LP si cambió respecto del último. Devuelve si se guardó. */
  recordLp(puuid: string, p: Omit<LpPoint, 'at'>, at = this.now()): boolean {
    const last = this.o.db
      .prepare(
        'SELECT tier, division, lp FROM lp_snapshots WHERE puuid = ? AND queue = ? ORDER BY at DESC, id DESC LIMIT 1',
      )
      .get(puuid, SOLO) as { tier: string; division: string; lp: number } | undefined;
    if (last && last.tier === p.tier && last.division === p.division && last.lp === p.lp)
      return false;
    this.o.db
      .prepare(
        'INSERT INTO lp_snapshots (puuid, queue, at, tier, division, lp) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(puuid, SOLO, at, p.tier, p.division, p.lp);
    return true;
  }

  lpHistory(puuid: string, limit = 60): LpPoint[] {
    return (
      this.o.db
        .prepare(
          'SELECT at, tier, division, lp FROM lp_snapshots WHERE puuid = ? AND queue = ? ORDER BY at DESC, id DESC LIMIT ?',
        )
        .all(puuid, SOLO, limit) as unknown as LpPoint[]
    ).reverse();
  }

  invalidate(): void {
    this.cache = null;
  }

  async get(force = false): Promise<ProfileData> {
    const ttl = this.o.ttlMs ?? 60_000;
    if (!force && this.cache && this.now() - this.cache.at < ttl) return this.cache.data;
    const data = await this.build();
    if (data.available) this.cache = { at: this.now(), data };
    return data;
  }

  private empty(reason: string, summoner: ProfileData['summoner']): ProfileData {
    return {
      available: false,
      reason,
      summoner,
      ranked: [],
      highest: null,
      matches: [],
      playedWith: [],
      lpHistory: [],
      masteries: [],
      reference: null,
      updatedAt: this.now(),
    };
  }

  private who() {
    const s = this.o.summoner();
    return { puuid: s?.puuid, name: s ? `${s.gameName}#${s.tagLine}` : undefined };
  }

  private async build(): Promise<ProfileData> {
    const updatedAt = this.now();
    const source = this.o.source();
    const summoner = this.o.summoner();
    if (!source) return this.empty('El cliente de LoL no está conectado.', null);
    try {
      const [rankedRaw, historyRaw, masteryRaw] = await Promise.all([
        source.rankedStats().catch(() => null),
        // `endIndex` es inclusivo: 0..19 son 20 partidas.
        source.matchHistory(0, PROFILE_MATCH_LIMIT - 1).catch(() => null),
        source.championMastery?.().catch(() => null) ?? Promise.resolve(null),
      ]);
      const { queues, highest } = parseRankedStats(rankedRaw);
      const matches = parseMatchHistory(historyRaw);
      const key = summoner?.puuid ?? 'local';
      const solo = queues.find((q) => q.queueType === SOLO && q.tier && q.tier !== 'NONE');
      if (solo) this.recordLp(key, { tier: solo.tier, division: solo.division, lp: solo.lp });
      // Referencia: la de tu liga (de la meta) si hay muestra; si no, la aproximada por rol.
      const shares = roleDistribution(matches).map((r) => ({ role: r.role, share: r.share }));
      const tier = solo?.tier ?? highest?.tier ?? null;
      const real = tier
        ? benchReference(
            this.o.bench?.() ?? [],
            tier,
            shares,
            (TIER_NAME_ES as Record<string, string>)[tier] ?? tier,
          )
        : null;
      return {
        available: true,
        summoner: summoner
          ? {
              gameName: summoner.gameName,
              tagLine: summoner.tagLine,
              level: summoner.summonerLevel,
              profileIconId: summoner.profileIconId ?? 0,
            }
          : null,
        ranked: queues,
        highest,
        matches,
        playedWith: [],
        lpHistory: this.lpHistory(key),
        masteries: parseMastery(masteryRaw),
        reference: real ?? approxReference(ROLE_BENCHMARK, shares),
        updatedAt,
      };
    } catch (err) {
      this.o.log.warn({ err: String(err) }, 'Perfil: no pude leer los datos del cliente');
      return this.empty(
        'No pude leer los datos del cliente. Probá de nuevo en un momento.',
        summoner
          ? {
              gameName: summoner.gameName,
              tagLine: summoner.tagLine,
              level: summoner.summonerLevel,
              profileIconId: summoner.profileIconId ?? 0,
            }
          : null,
      );
    }
  }

  /** Detalle de UNA partida terminada (rival de línea, compañeros). Se guarda en memoria: una partida terminada no cambia. */
  async detail(gameId: number): Promise<MatchDetail | null> {
    if (this.details.has(gameId)) return this.details.get(gameId) ?? null;
    const source = this.o.source();
    if (!source?.matchDetail) return null;
    let parsed: MatchDetail | null;
    try {
      parsed = parseMatchDetail(await source.matchDetail(gameId), this.who());
    } catch (err) {
      this.o.log.warn(
        { err: String(err), gameId },
        'Perfil: no pude leer el detalle de la partida',
      );
      return null; // un fallo puntual no se recuerda: se reintenta
    }
    if (this.details.size >= 60) this.details.delete(this.details.keys().next().value as number);
    this.details.set(gameId, parsed);
    return parsed;
  }

  /** "Jugaste con": compañeros que se repiten en tus últimas partidas (pide el detalle de cada una, de a pocas a la vez). */
  async duos(): Promise<DuoRow[]> {
    if (this.duosCache && this.now() - this.duosCache.at < 5 * 60_000) return this.duosCache.rows;
    const profile = await this.get();
    const ids = profile.matches.map((m) => m.gameId);
    const found: MatchDetail[] = [];
    for (let i = 0; i < ids.length; i += 4) {
      const batch = await Promise.all(ids.slice(i, i + 4).map((id) => this.detail(id)));
      for (const d of batch) if (d) found.push(d);
    }
    const rows = duosFrom(found);
    this.duosCache = { at: this.now(), rows };
    return rows;
  }
}
