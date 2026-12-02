import {
  parseMatchHistory,
  parseRankedStats,
  type LpPoint,
  type ProfileData,
  type SummonerInfo,
} from '@lolcoach/shared';
import type { Db } from '../db';

/** De dónde salen los datos: la LCU real (o el cliente falso del simulador). */
export interface ProfileSource {
  rankedStats(): Promise<unknown>;
  matchHistory(begIndex: number, endIndex: number): Promise<unknown>;
}

export interface ProfileServiceOptions {
  db: Db;
  source: () => ProfileSource | null;
  summoner: () => SummonerInfo | null;
  log: { warn(o: object, m?: string): void };
  now?: () => number;
  /** Cuánto vale la respuesta guardada (se vuelve a pedir al cliente después). */
  ttlMs?: number;
}

const SOLO = 'RANKED_SOLO_5x5';

/**
 * Perfil del jugador a partir de la LCU: rango (cola solo/dúo), últimas 20 partidas y el historial de LP, que se arma acá guardando un punto
 * cada vez que cambia el rango. Sin key de Riot. Lo guardado son derivados (liga, división, LP); las partidas se piden al cliente en cada consulta.
 */
export class ProfileService {
  private cache: { at: number; data: ProfileData } | null = null;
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

  private async build(): Promise<ProfileData> {
    const updatedAt = this.now();
    const source = this.o.source();
    const summoner = this.o.summoner();
    if (!source)
      return {
        available: false,
        reason: 'El cliente de LoL no está conectado.',
        summoner: null,
        ranked: [],
        highest: null,
        matches: [],
        lpHistory: [],
        updatedAt,
      };
    try {
      const [rankedRaw, historyRaw] = await Promise.all([
        source.rankedStats().catch(() => null),
        source.matchHistory(0, 20).catch(() => null),
      ]);
      const { queues, highest } = parseRankedStats(rankedRaw);
      const matches = parseMatchHistory(historyRaw);
      const key = summoner?.puuid ?? 'local';
      const solo = queues.find((q) => q.queueType === SOLO && q.tier && q.tier !== 'NONE');
      if (solo) this.recordLp(key, { tier: solo.tier, division: solo.division, lp: solo.lp });
      return {
        available: true,
        summoner: summoner
          ? {
              gameName: summoner.gameName,
              tagLine: summoner.tagLine,
              level: summoner.summonerLevel,
            }
          : null,
        ranked: queues,
        highest,
        matches,
        lpHistory: this.lpHistory(key),
        updatedAt,
      };
    } catch (err) {
      this.o.log.warn({ err: String(err) }, 'Perfil: no pude leer los datos del cliente');
      return {
        available: false,
        reason: 'No pude leer los datos del cliente. Probá de nuevo en un momento.',
        summoner,
        ranked: [],
        highest: null,
        matches: [],
        lpHistory: [],
        updatedAt,
      } as ProfileData;
    }
  }
}
