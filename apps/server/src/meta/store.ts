import type { Db } from '../db';
import type { ParticipantRow } from './extract';
import { MIN_ROLE_SHARE } from '@lolcoach/shared';
import { comparePatches, makeStat, wilsonLowerBound, type MetaStat } from './stats';

export type MetaCategory =
  | 'total'
  | 'rune_page'
  | 'keystone'
  | 'shards'
  | 'spells'
  | 'boots'
  | 'item'
  | 'start_items'
  | 'first3'
  | 'skill_order'
  | 'skill_start';

export interface Group {
  patch: string;
  championId: number;
  role: string;
}
export interface MatchRow {
  matchId: string;
  platform: string;
  patch: string;
  queue: number;
  duration: number;
  hasTimeline: boolean;
  /** Motivo por el que se descarta (la partida igual queda registrada para no volver a pedirla). */
  skipped?: string;
}

export interface ResolvedPatch {
  patch: string;
  /** Partidas de ese campeón/rol en ese parche. */
  games: number;
  /** `true` si no alcanzó la muestra en el parche actual y se usa uno anterior. */
  fallback: boolean;
  currentPatch: string;
  /** Partidas que había del parche actual (para el aviso en la UI). */
  currentGames: number;
}

const groupKey = (g: Group) => `${g.patch}|${g.championId}|${g.role}`;

export class MetaStore {
  constructor(
    private readonly db: Db,
    readonly opts: { minSample: number; now?: () => number } = { minSample: 30 },
  ) {}

  private now(): number {
    return (this.opts.now ?? Date.now)();
  }

  // ───────── escritura ─────────

  hasMatch(matchId: string): boolean {
    return (
      this.db.prepare('SELECT 1 FROM meta_matches WHERE match_id = ?').get(matchId) !== undefined
    );
  }

  /** Registra la partida y sus filas en una transacción. Devuelve los grupos tocados (para reagregar). Ignora una partida ya registrada. */
  insertMatch(m: MatchRow, participants: ParticipantRow[]): Group[] {
    if (this.hasMatch(m.matchId)) return [];
    const insMatch = this.db.prepare(
      'INSERT INTO meta_matches (match_id, platform, patch, queue, duration, collected_at, has_timeline, skipped) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    const insPart = this.db.prepare(
      `INSERT INTO meta_participants (match_id, patch, champion_id, role, win, rune_page, keystone, shards, spells, boots, items_final, enemy_tags, start_items, first3, skill_order, skill_start)
       VALUES (@matchId, @patch, @championId, @role, @win, @runePage, @keystone, @shards, @spells, @boots, @itemsFinal, @enemyTags, @startItems, @first3, @skillOrder, @skillStart)`,
    );
    const touched = new Map<string, Group>();
    this.db.transaction(() => {
      insMatch.run(
        m.matchId,
        m.platform,
        m.patch,
        m.queue,
        m.duration,
        this.now(),
        m.hasTimeline ? 1 : 0,
        m.skipped ?? null,
      );
      for (const p of participants) {
        if (!p.role) continue; // sin rol asignado (modos raros): no sirve para la meta
        insPart.run({
          matchId: m.matchId,
          patch: m.patch,
          championId: p.championId,
          role: p.role,
          win: p.win ? 1 : 0,
          runePage: p.runePage,
          keystone: p.keystone,
          shards: p.shards,
          spells: p.spells,
          boots: p.boots,
          itemsFinal: JSON.stringify(p.itemsFinal),
          enemyTags: JSON.stringify(p.enemyTags),
          startItems: p.startItems,
          first3: p.first3,
          skillOrder: p.skillOrder,
          skillStart: p.skillStart,
        });
        const g = { patch: m.patch, championId: p.championId, role: p.role };
        touched.set(groupKey(g), g);
      }
    })();
    return [...touched.values()];
  }

  upsertPlayers(platform: string, tier: string, puuids: string[]): number {
    const ins = this.db.prepare(
      'INSERT INTO meta_players (puuid, platform, tier) VALUES (?, ?, ?) ON CONFLICT(puuid, platform) DO UPDATE SET tier = excluded.tier',
    );
    this.db.transaction(() => puuids.forEach((p) => ins.run(p, platform, tier)))();
    return puuids.length;
  }

  /**
   * Jugadores que hace más de `olderThanMs` que no se revisan. Con `onlyUseful` (hay filtro de campeones): solo los que ya se evaluaron por maestría
   * y sirven, los de mayor prioridad (OTP) primero. Sin filtro: todos, los nunca revisados primero.
   */
  duePlayers(
    platform: string,
    olderThanMs: number,
    limit: number,
    o: { onlyUseful?: boolean } = {},
  ): Array<{ puuid: string; tier: string }> {
    const useful = o.onlyUseful ? 'AND mastery_checked > 0 AND useful = 1' : '';
    return this.db
      .prepare(
        `SELECT puuid, tier FROM meta_players WHERE platform = ? AND last_checked < ? ${useful} ORDER BY priority DESC, last_checked ASC LIMIT ?`,
      )
      .all(platform, this.now() - olderThanMs, limit) as Array<{ puuid: string; tier: string }>;
  }

  /** Jugadores sin evaluar por maestría (o con la evaluación vencida), de las ligas más altas primero. */
  needsMastery(platform: string, staleAfterMs: number, limit: number): Array<{ puuid: string }> {
    return this.db
      .prepare(
        `SELECT puuid FROM meta_players WHERE platform = ? AND mastery_checked < ?
         ORDER BY CASE tier WHEN 'CHALLENGER' THEN 0 WHEN 'GRANDMASTER' THEN 1 ELSE 2 END, puuid LIMIT ?`,
      )
      .all(platform, this.now() - staleAfterMs, limit) as Array<{ puuid: string }>;
  }

  setMastery(platform: string, puuid: string, r: { useful: boolean; priority: number }): void {
    this.db
      .prepare(
        'UPDATE meta_players SET mastery_checked = ?, useful = ?, priority = ? WHERE platform = ? AND puuid = ?',
      )
      .run(this.now(), r.useful ? 1 : 0, r.priority, platform, puuid);
  }

  /** Si cambian los campeones de interés, hay que volver a evaluar a todos. */
  resetMastery(): void {
    this.db.prepare('UPDATE meta_players SET mastery_checked = 0, useful = 1, priority = 0').run();
  }

  masteryCounts(platform?: string): { evaluated: number; useful: number; pending: number } {
    const where = platform ? 'WHERE platform = ?' : '';
    const args = platform ? [platform] : [];
    const r = this.db
      .prepare(
        `SELECT SUM(mastery_checked > 0) AS evaluated, SUM(mastery_checked > 0 AND useful = 1) AS useful, SUM(mastery_checked = 0) AS pending FROM meta_players ${where}`,
      )
      .get(...args) as { evaluated: number | null; useful: number | null; pending: number | null };
    return { evaluated: r.evaluated ?? 0, useful: r.useful ?? 0, pending: r.pending ?? 0 };
  }

  /** Mejor rol de cada campeón en un parche, con sus partidas: para "Yone 12/30 · Samira 7/30". */
  championProgress(
    championIds: Iterable<number>,
    patch: string,
  ): Array<{ championId: number; role: string | null; games: number }> {
    return [...championIds].map((championId) => {
      const role = this.mostPlayedRole(championId, patch);
      return { championId, role, games: role ? this.total({ patch, championId, role }).games : 0 };
    });
  }

  markChecked(platform: string, puuid: string): void {
    this.db
      .prepare('UPDATE meta_players SET last_checked = ? WHERE platform = ? AND puuid = ?')
      .run(this.now(), platform, puuid);
  }

  kvGet(key: string): string | undefined {
    return (
      this.db.prepare('SELECT value FROM meta_kv WHERE key = ?').get(key) as
        { value: string } | undefined
    )?.value;
  }
  kvSet(key: string, value: string): void {
    this.db
      .prepare(
        'INSERT INTO meta_kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      )
      .run(key, value);
  }

  // ───────── agregación ─────────

  /** Fracción de las partidas del campeón (en ese parche) que se jugaron en `role`, de las filas crudas de participantes. */
  roleShare(championId: number, patch: string, role: string): number {
    const rows = this.db
      .prepare(
        'SELECT role, COUNT(*) AS n FROM meta_participants WHERE patch = ? AND champion_id = ? GROUP BY role',
      )
      .all(patch, championId) as Array<{ role: string; n: number }>;
    const total = rows.reduce((a, r) => a + r.n, 0);
    return total > 0 ? (rows.find((r) => r.role === role)?.n ?? 0) / total : 0;
  }

  /** Un rol con menos del 5 % de las partidas del campeón es ruido (off-role, autofill): no se agrega ni se muestra. */
  isMinorRole(championId: number, patch: string, role: string): boolean {
    return this.roleShare(championId, patch, role) < MIN_ROLE_SHARE;
  }

  /** Recalcula todos los agregados de un (parche, campeón, rol) desde las filas de participantes. */
  aggregateGroup(g: Group): void {
    if (this.isMinorRole(g.championId, g.patch, g.role)) {
      this.db
        .prepare('DELETE FROM meta_agg WHERE patch = ? AND champion_id = ? AND role = ?')
        .run(g.patch, g.championId, g.role);
      return;
    }
    const rows = this.db
      .prepare('SELECT * FROM meta_participants WHERE patch = ? AND champion_id = ? AND role = ?')
      .all(g.patch, g.championId, g.role) as Array<Record<string, unknown>>;
    const acc = new Map<
      string,
      { category: string; key: string; ctx: string; games: number; wins: number }
    >();
    const add = (category: MetaCategory, key: string, win: number, ctx = '') => {
      const id = `${category}\u0000${key}\u0000${ctx}`;
      const e = acc.get(id) ?? { category, key, ctx, games: 0, wins: 0 };
      e.games++;
      e.wins += win;
      acc.set(id, e);
    };
    for (const r of rows) {
      const win = r.win as number;
      add('total', '', win);
      add('rune_page', r.rune_page as string, win);
      add('keystone', String(r.keystone), win);
      add('shards', r.shards as string, win);
      add('spells', r.spells as string, win);
      if ((r.boots as number) > 0) add('boots', String(r.boots), win);
      for (const k of ['start_items', 'first3', 'skill_order', 'skill_start'] as const) {
        const v = r[k] as string | null;
        if (v) add(k, v, win);
      }
      const tags = JSON.parse(r.enemy_tags as string) as string[];
      for (const id of JSON.parse(r.items_final as string) as number[]) {
        add('item', String(id), win); // winrate base del ítem
        for (const tag of tags) add('item', String(id), win, tag); // y según la composición enemiga
      }
    }
    const del = this.db.prepare(
      'DELETE FROM meta_agg WHERE patch = ? AND champion_id = ? AND role = ?',
    );
    const ins = this.db.prepare(
      'INSERT INTO meta_agg (patch, champion_id, role, category, key, ctx, games, wins) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    this.db.transaction(() => {
      del.run(g.patch, g.championId, g.role);
      for (const e of acc.values())
        ins.run(g.patch, g.championId, g.role, e.category, e.key, e.ctx, e.games, e.wins);
    })();
  }

  aggregateGroups(groups: Group[]): void {
    for (const g of groups) this.aggregateGroup(g);
  }

  aggregateAll(): number {
    const groups = this.db
      .prepare('SELECT DISTINCT patch, champion_id AS championId, role FROM meta_participants')
      .all() as unknown as Group[];
    this.aggregateGroups(groups);
    return groups.length;
  }

  // ───────── lectura ─────────

  total(g: Group): { games: number; wins: number } {
    const r = this.db
      .prepare(
        "SELECT games, wins FROM meta_agg WHERE patch = ? AND champion_id = ? AND role = ? AND category = 'total'",
      )
      .get(g.patch, g.championId, g.role) as { games: number; wins: number } | undefined;
    return r ?? { games: 0, wins: 0 };
  }

  /** Parches con datos de ese campeón/rol, del más nuevo al más viejo. */
  patches(championId: number, role: string): string[] {
    const rows = this.db
      .prepare('SELECT DISTINCT patch FROM meta_agg WHERE champion_id = ? AND role = ?')
      .all(championId, role) as Array<{ patch: string }>;
    return rows.map((r) => r.patch).sort((a, b) => comparePatches(b, a));
  }

  /**
   * Parche a usar: el actual si tiene muestra suficiente; si no, el más reciente anterior que sí la tenga (con `fallback: true`
   * para avisar en la UI). `null` si ninguno alcanza.
   */
  resolvePatch(championId: number, role: string, currentPatch: string): ResolvedPatch | null {
    const currentGames = this.total({ patch: currentPatch, championId, role }).games;
    if (currentGames >= this.opts.minSample)
      return {
        patch: currentPatch,
        games: currentGames,
        fallback: false,
        currentPatch,
        currentGames,
      };
    for (const patch of this.patches(championId, role)) {
      if (comparePatches(patch, currentPatch) >= 0) continue;
      const games = this.total({ patch, championId, role }).games;
      if (games >= this.opts.minSample)
        return { patch, games, fallback: true, currentPatch, currentGames };
    }
    return null;
  }

  /** Rol en el que más se juega un campeón en un parche (para partidas sin posición asignada). `null` si no hay datos. */
  mostPlayedRole(championId: number, patch: string): string | null {
    const r = this.db
      .prepare(
        "SELECT role FROM meta_agg WHERE patch = ? AND champion_id = ? AND category = 'total' ORDER BY games DESC LIMIT 1",
      )
      .get(patch, championId) as { role: string } | undefined;
    return r?.role ?? null;
  }

  /**
   * Core de la meta ítem por ítem: `first3` entero casi nunca se repite (cada orden es una clave distinta y ninguna llega a la muestra mínima),
   * así que se arma de forma voraz: el primer legendario con mejor Wilson entre los frecuentes; entre las partidas que lo compraron primero,
   * el segundo; y así. `reliable` pide que el PRIMER paso tenga la muestra mínima. `rows` = partidas con timeline (las únicas con orden de compra).
   */
  coreSlots(
    g: Group,
    o: { minShare?: number; minGames?: number } = {},
  ):
    | {
        ids: number[];
        steps: Array<{ id: number; games: number; wins: number }>;
        rows: number;
        reliable: boolean;
      }
    | undefined {
    const data = (
      this.db
        .prepare(
          "SELECT first3, win FROM meta_participants WHERE patch = ? AND champion_id = ? AND role = ? AND first3 IS NOT NULL AND first3 != ''",
        )
        .all(g.patch, g.championId, g.role) as Array<{ first3: string; win: number }>
    ).map((r) => ({
      ids: r.first3
        .split('>')
        .map(Number)
        .filter((n) => Number.isInteger(n) && n > 0),
      win: r.win,
    }));
    if (data.length === 0) return undefined;
    const minShare = o.minShare ?? 0.1;
    const minGames = o.minGames ?? 3;
    let cur = data;
    const steps: Array<{ id: number; games: number; wins: number }> = [];
    for (let k = 0; k < 3; k++) {
      const acc = new Map<number, { games: number; wins: number }>();
      for (const r of cur) {
        const id = r.ids[k];
        if (id === undefined) continue;
        const e = acc.get(id) ?? { games: 0, wins: 0 };
        e.games++;
        e.wins += r.win;
        acc.set(id, e);
      }
      const floor = Math.max(minGames, Math.ceil(minShare * cur.length));
      const best = [...acc.entries()]
        .filter(([, e]) => e.games >= floor)
        .map(([id, e]) => ({ id, ...e, w: wilsonLowerBound(e.wins, e.games) }))
        .sort((a, b) => b.w - a.w || b.games - a.games || a.id - b.id)[0];
      if (!best) break;
      steps.push({ id: best.id, games: best.games, wins: best.wins });
      cur = cur.filter((r) => r.ids[k] === best.id);
    }
    if (steps.length === 0) return undefined;
    return {
      ids: steps.map((x) => x.id),
      steps,
      rows: data.length,
      reliable: steps[0]!.games >= this.opts.minSample,
    };
  }

  /** Conjunto de ítems iniciales más usado (moda) con la muestra mínima. */
  startMode(g: Group): { ids: number[]; games: number; reliable: boolean } | undefined {
    const top = this.stats(g, 'start_items', { limit: 50 }).sort(
      (a, b) => b.games - a.games || b.wilson - a.wilson,
    )[0];
    if (!top) return undefined;
    const ids = top.key
      .split(',')
      .map(Number)
      .filter((n) => Number.isInteger(n) && n > 0);
    return ids.length
      ? { ids, games: top.games, reliable: top.games >= this.opts.minSample }
      : undefined;
  }

  /** Partidas por rol de un campeón (último parche con datos); `undefined` si nunca se recolectó. */
  roleCounts(championId: number): Record<string, number> | undefined {
    const rows = this.db
      .prepare(
        "SELECT patch, role, games FROM meta_agg WHERE champion_id = ? AND category = 'total'",
      )
      .all(championId) as Array<{ patch: string; role: string; games: number }>;
    if (rows.length === 0) return undefined;
    const latest = rows
      .map((r) => r.patch)
      .sort(comparePatches)
      .at(-1)!;
    const out: Record<string, number> = {};
    for (const r of rows) if (r.patch === latest) out[r.role] = (out[r.role] ?? 0) + r.games;
    return out;
  }

  /** Estadísticas de una categoría, ordenadas por límite inferior de Wilson (mejor primero). `ctx` = rasgo enemigo ('' = sin condicionar). */
  stats(
    g: Group,
    category: MetaCategory,
    o: { ctx?: string; limit?: number; onlyReliable?: boolean } = {},
  ): MetaStat[] {
    const total = this.total(g).games;
    const rows = this.db
      .prepare(
        'SELECT key, games, wins FROM meta_agg WHERE patch = ? AND champion_id = ? AND role = ? AND category = ? AND ctx = ?',
      )
      .all(g.patch, g.championId, g.role, category, o.ctx ?? '') as Array<{
      key: string;
      games: number;
      wins: number;
    }>;
    const stats = rows.map((r) => makeStat(r.key, r.games, r.wins, total, this.opts.minSample));
    const filtered = o.onlyReliable ? stats.filter((s) => s.reliable) : stats;
    filtered.sort((a, b) => b.wilson - a.wilson || b.games - a.games || a.key.localeCompare(b.key));
    return o.limit ? filtered.slice(0, o.limit) : filtered;
  }

  /** Las N mejores páginas de runas COMPLETAS con muestra suficiente: son las únicas que podrá elegir el LLM. */
  topRunePages(g: Group, n = 5): MetaStat[] {
    return this.stats(g, 'rune_page', { limit: n, onlyReliable: true });
  }

  /** Resumen para `pnpm meta:status`. */
  summary(): {
    matches: number;
    used: number;
    skipped: number;
    participants: number;
    players: number;
    byPatch: Array<{ patch: string; matches: number }>;
    topChampions: Array<{ patch: string; championId: number; role: string; games: number }>;
  } {
    const one = (sql: string) => (this.db.prepare(sql).get() as { n: number }).n;
    return {
      matches: one('SELECT COUNT(*) n FROM meta_matches'),
      used: one('SELECT COUNT(*) n FROM meta_matches WHERE skipped IS NULL'),
      skipped: one('SELECT COUNT(*) n FROM meta_matches WHERE skipped IS NOT NULL'),
      participants: one('SELECT COUNT(*) n FROM meta_participants'),
      players: one('SELECT COUNT(*) n FROM meta_players'),
      byPatch: this.db
        .prepare(
          'SELECT patch, COUNT(*) AS matches FROM meta_matches WHERE skipped IS NULL GROUP BY patch ORDER BY patch DESC',
        )
        .all() as Array<{ patch: string; matches: number }>,
      topChampions: this.db
        .prepare(
          "SELECT patch, champion_id AS championId, role, games FROM meta_agg WHERE category = 'total' ORDER BY games DESC LIMIT 15",
        )
        .all() as Array<{ patch: string; championId: number; role: string; games: number }>,
    };
  }
}
