import type { Db } from '../db';

/** Caché clave → JSON con vencimiento. La implementación real es SQLite; los tests usan la de memoria. */
export interface RiotCache {
  get(key: string): string | undefined;
  set(key: string, body: string, ttlMs: number): void;
}

export class MemoryCache implements RiotCache {
  private readonly map = new Map<string, { body: string; expires: number }>();
  constructor(private readonly now: () => number = Date.now) {}
  get(key: string): string | undefined {
    const e = this.map.get(key);
    if (!e || e.expires <= this.now()) return undefined;
    return e.body;
  }
  set(key: string, body: string, ttlMs: number): void {
    this.map.set(key, { body, expires: this.now() + ttlMs });
  }
}

export class SqliteCache implements RiotCache {
  private readonly selectStmt;
  private readonly upsertStmt;
  private readonly purgeStmt;

  constructor(
    db: Db,
    private readonly now: () => number = Date.now,
  ) {
    this.selectStmt = db.prepare('SELECT body FROM riot_cache WHERE key = ? AND expires_at > ?');
    this.upsertStmt = db.prepare(
      'INSERT INTO riot_cache (key, body, expires_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET body = excluded.body, expires_at = excluded.expires_at',
    );
    this.purgeStmt = db.prepare('DELETE FROM riot_cache WHERE expires_at <= ?');
  }

  get(key: string): string | undefined {
    return (this.selectStmt.get(key, this.now()) as { body: string } | undefined)?.body;
  }

  set(key: string, body: string, ttlMs: number): void {
    this.upsertStmt.run(key, body, this.now() + ttlMs);
  }

  /** Borra lo vencido. Devuelve cuántas filas. */
  purge(): number {
    return this.purgeStmt.run(this.now()).changes;
  }
}

export const TTL = {
  /** Rango/LP de un jugador. */
  rank: 10 * 60_000,
  /** Lista de partidas de un jugador. */
  matchList: 5 * 60_000,
  /** Partidas ya terminadas no cambian. */
  matches: 60 * 60_000,
  mastery: 24 * 60 * 60_000,
  /** Riot ID → PUUID no cambia salvo que renombren la cuenta. */
  account: 24 * 60 * 60_000,
  /** Ligas de alto elo (Challenger/GM/Master). */
  ladder: 30 * 60_000,
} as const;
