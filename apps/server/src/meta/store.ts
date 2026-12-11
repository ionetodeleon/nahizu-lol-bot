import type { Db } from '../db';
import type { ParticipantRow } from './extract';
import { MIN_ROLE_SHARE, type BenchRow, type MetaProfile } from '@lolcoach/shared';
import { rankRunePages, scoreCoreCandidates } from './core-score';
import { comparePatches, makeStat, type MetaStat } from './stats';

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
  | 'skill_start'
  /** Prefijos del orden de subida (`Q`, `QW`, `QWE`… hasta 18 niveles): el camino más común sale de recorrer el árbol de prefijos. */
  | 'skill_seq'
  /** Core de la meta ya calculado (un paso por fila: `1:3031`, `2:3036`…) para poder publicarlo sin las filas de participantes. */
  | 'core_step'
  /** Qué ítem se completó en la ranura 4, 5 o 6 (`4:6694`), con su winrate (y según la composición enemiga en `ctx`): lo que muestra MetaSRC por ranura. */
  | 'slot_item'
  /** Contra quién jugó en su línea (id del rival): winrate del emparejamiento. */
  | 'matchup'
  /** Con quién jugó de dúo (bot/soporte, jungla/mid): winrate de la sinergia. */
  | 'synergy'
  /** Ruta de apertura del jungla (`blue:blue>gromp>wolves`) y, en `jg_first`, el minuto de su primer gank/cangrejo (en `ctx`). */
  | 'jg_route'
  | 'jg_first'
  /** Aumento elegido (ARAM Caos y Arena): winrate y pickrate por campeón. */
  | 'augment';

/** Lo que hizo un jugador en una partida (para la referencia por liga). */
export interface BenchSample {
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  /** Súbditos + monstruos. */
  cs: number;
  vision: number;
  durationSec: number;
}

export interface Group {
  patch: string;
  /** Segundo parche, SOLO cuando el vigente no alcanza la muestra: se suman los dos últimos (nunca más de dos). */
  alsoPatch?: string | undefined;
  championId: number;
  role: string;
  /** Perfil de la meta (por defecto `standard`). */
  profile?: MetaProfile;
}

export const DEFAULT_PROFILE: MetaProfile = 'standard';
const prof = (g: { profile?: MetaProfile | undefined }): MetaProfile =>
  g.profile ?? DEFAULT_PROFILE;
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
  /** Parche anterior sumado porque el vigente no alcanzaba (los dos últimos, nunca más). */
  alsoPatch?: string;
  /** Partidas de ese campeón/rol en ese parche. */
  games: number;
  /** `true` si no alcanzó la muestra en el parche actual y se usa uno anterior. */
  fallback: boolean;
  currentPatch: string;
  /** Partidas que había del parche actual (para el aviso en la UI). */
  currentGames: number;
}

const groupKey = (g: Group) => `${g.patch}|${prof(g)}|${g.championId}|${g.role}`;
/** Parches de un grupo (1 o 2) y su `IN (?, ?)`. */
const patchesOf = (g: Group): string[] => (g.alsoPatch ? [g.patch, g.alsoPatch] : [g.patch]);
const patchIn = (g: Group): string =>
  `patch IN (${patchesOf(g)
    .map(() => '?')
    .join(', ')})`;

export interface CoreStep {
  id: number;
  games: number;
  wins: number;
  /** Proporción de compras en el paso (`null` si el core viene de los agregados guardados y no se conoce). */
  share: number | null;
}

/**
 * Core ítem por ítem (voraz): en cada paso se descartan los legendarios de muestra chica (≥10 % y ≥3 partidas) y gana el de mayor puntaje
 * que mezcla popularidad y win rate ajustado (`scoreCoreCandidates`, peso 50/50 por defecto); el paso siguiente sale de quienes
 * compraron el ganador. Función pura sobre `{ ids, win }` (orden de compra de cada partida).
 */
export function computeCoreSteps(
  data: Array<{ ids: number[]; win: number }>,
  o: { minShare?: number; minGames?: number; popularityWeight?: number } = {},
): CoreStep[] {
  const minShare = o.minShare ?? 0.1;
  const minGames = o.minGames ?? 3;
  let cur = data;
  const steps: CoreStep[] = [];
  for (let k = 0; k < 3; k++) {
    const acc = new Map<number, { games: number; wins: number }>();
    let reached = 0;
    for (const r of cur) {
      const id = r.ids[k];
      if (id === undefined) continue;
      reached++;
      const e = acc.get(id) ?? { games: 0, wins: 0 };
      e.games++;
      e.wins += r.win;
      acc.set(id, e);
    }
    const floor = Math.max(minGames, Math.ceil(minShare * cur.length));
    const best = scoreCoreCandidates(
      [...acc.entries()].filter(([, e]) => e.games >= floor).map(([id, e]) => ({ id, ...e })),
      reached,
      o.popularityWeight,
    )[0];
    if (!best) break;
    steps.push({ id: best.id, games: best.games, wins: best.wins, share: best.share });
    cur = cur.filter((r) => r.ids[k] === best.id);
  }
  return steps;
}

export class MetaStore {
  constructor(
    private readonly db: Db,
    readonly opts: { minSample: number; now?: () => number } = { minSample: 30 },
  ) {}

  private now(): number {
    return (this.opts.now ?? Date.now)();
  }

  // ───────── escritura ─────────

  /** Cuántas partidas de un perfil hay guardadas (para el perfil `personal`: mis partidas). */
  countMatches(profile: MetaProfile): number {
    return (
      this.db
        .prepare(
          "SELECT COUNT(*) AS n FROM meta_matches WHERE skipped IS NULL AND (',' || profiles || ',') LIKE ?",
        )
        .get(`%,${profile},%`) as { n: number }
    ).n;
  }

  /** Mis campeones y roles con partidas guardadas, los más jugados primero (pantalla «Mis estadísticas»). */
  personalChampions(): Array<{ championId: number; role: string; games: number; wins: number }> {
    return this.db
      .prepare(
        "SELECT champion_id AS championId, role, COUNT(*) AS games, SUM(win) AS wins FROM meta_participants WHERE profile = 'personal' GROUP BY champion_id, role ORDER BY games DESC LIMIT 40",
      )
      .all() as unknown as Array<{ championId: number; role: string; games: number; wins: number }>;
  }

  /** Suma los bans de una partida de clasificatoria nueva (una vez por perfil al que sirve). Sin bans (-1) no cuenta el ban pero sí la partida. */
  addBans(patch: string, profiles: MetaProfile[], championIds: number[]): void {
    const ids = [...new Set(championIds.filter((id) => id > 0))];
    this.db.transaction(() => {
      for (const profile of profiles) {
        this.db
          .prepare(
            'INSERT INTO meta_ban_matches (patch, profile, matches) VALUES (?, ?, 1) ON CONFLICT (patch, profile) DO UPDATE SET matches = matches + 1',
          )
          .run(patch, profile);
        for (const id of ids)
          this.db
            .prepare(
              'INSERT INTO meta_bans (patch, profile, champion_id, bans) VALUES (?, ?, ?, 1) ON CONFLICT (patch, profile, champion_id) DO UPDATE SET bans = bans + 1',
            )
            .run(patch, profile, id);
      }
    })();
  }

  /** Ban rate por campeón de un parche y perfil; `null` si todavía no se juntaron partidas con bans (la meta vieja no los traía). */
  banRates(
    patch: string,
    profile: MetaProfile,
  ): { matches: number; rates: Map<number, number> } | null {
    const m = this.db
      .prepare('SELECT matches FROM meta_ban_matches WHERE patch = ? AND profile = ?')
      .get(patch, profile) as { matches: number } | undefined;
    if (!m || m.matches < 30) return null;
    const rows = this.db
      .prepare('SELECT champion_id AS id, bans FROM meta_bans WHERE patch = ? AND profile = ?')
      .all(patch, profile) as Array<{ id: number; bans: number }>;
    return { matches: m.matches, rates: new Map(rows.map((r) => [r.id, r.bans / m.matches])) };
  }

  hasMatch(matchId: string): boolean {
    return (
      this.db.prepare('SELECT 1 FROM meta_matches WHERE match_id = ?').get(matchId) !== undefined
    );
  }

  /** Registra la partida y sus filas en una transacción. Devuelve los grupos tocados (para reagregar). Ignora una partida ya registrada. */
  insertMatch(
    m: MatchRow,
    participants: ParticipantRow[],
    o: { profiles?: MetaProfile[]; tier?: string } = {},
  ): Group[] {
    if (this.hasMatch(m.matchId)) return [];
    // Una partida puede servir a más de un perfil (la de un Master de Corea cuenta para el estándar y para el de alto elo): se guarda una fila por perfil.
    const profiles = o.profiles?.length ? o.profiles : [DEFAULT_PROFILE];
    const insMatch = this.db.prepare(
      'INSERT INTO meta_matches (match_id, platform, patch, queue, duration, collected_at, has_timeline, skipped, profiles) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    const insPart = this.db.prepare(
      `INSERT INTO meta_participants (match_id, patch, champion_id, role, win, rune_page, keystone, shards, spells, boots, items_final, enemy_tags, start_items, first3, skill_order, skill_start, skill_seq, platform, profile, tier, opponent, partner, jg_route, jg_first, augments)
       VALUES (@matchId, @patch, @championId, @role, @win, @runePage, @keystone, @shards, @spells, @boots, @itemsFinal, @enemyTags, @startItems, @first3, @skillOrder, @skillStart, @skillSeq, @platform, @profile, @tier, @opponent, @partner, @jgRoute, @jgFirst, @augments)`,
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
        profiles.join(','),
      );
      for (const p of participants) {
        if (!p.role) continue; // sin rol asignado (modos raros): no sirve para la meta
        for (const profile of profiles) {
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
            skillSeq: p.skillSeq ?? null,
            platform: m.platform,
            opponent: p.opponent ?? 0,
            partner: p.partner ?? 0,
            jgRoute: p.jgRoute ?? null,
            jgFirst: p.jgFirst ?? null,
            augments: p.augments?.length ? [...p.augments].sort((a, b) => a - b).join(',') : null,
            profile,
            tier: o.tier ?? '',
          });
          const g: Group = { patch: m.patch, championId: p.championId, role: p.role, profile };
          touched.set(groupKey(g), g);
        }
      }
    })();
    return [...touched.values()];
  }

  upsertPlayers(platform: string, tier: string, puuids: string[], division = ''): number {
    const ins = this.db.prepare(
      'INSERT INTO meta_players (puuid, platform, tier, division) VALUES (?, ?, ?, ?) ON CONFLICT(puuid, platform) DO UPDATE SET tier = excluded.tier, division = excluded.division',
    );
    this.db.transaction(() => puuids.forEach((p) => ins.run(p, platform, tier, division)))();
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
    o: { onlyUseful?: boolean; tiers?: string[]; excludeTiers?: string[] } = {},
  ): Array<{ puuid: string; tier: string }> {
    const useful = o.onlyUseful ? 'AND mastery_checked > 0 AND useful = 1' : '';
    const tiers =
      (o.tiers?.length ? `AND UPPER(tier) IN (${o.tiers.map(() => '?').join(',')})` : '') +
      (o.excludeTiers?.length
        ? ` AND UPPER(tier) NOT IN (${o.excludeTiers.map(() => '?').join(',')})`
        : '');
    return this.db
      .prepare(
        `SELECT puuid, tier FROM meta_players WHERE platform = ? AND last_checked < ? ${useful} ${tiers} ORDER BY priority DESC, last_checked ASC LIMIT ?`,
      )
      .all(
        platform,
        this.now() - olderThanMs,
        ...(o.tiers?.map((t) => t.toUpperCase()) ?? []),
        ...(o.excludeTiers?.map((t) => t.toUpperCase()) ?? []),
        limit,
      ) as Array<{
      puuid: string;
      tier: string;
    }>;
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
    profile: MetaProfile = DEFAULT_PROFILE,
  ): Array<{ championId: number; role: string | null; games: number }> {
    return [...championIds].map((championId) => {
      const role = this.mostPlayedRole(championId, patch, profile);
      return {
        championId,
        role,
        games: role ? this.total({ patch, championId, role, profile }).games : 0,
      };
    });
  }

  /** Jugadores vistos en partidas de un modo: candidatos para revisar sus partidas de ese modo. */
  addModeSeeds(platform: string, mode: string, puuids: string[]): void {
    const ins = this.db.prepare(
      'INSERT OR IGNORE INTO meta_mode_seeds (platform, mode, puuid) VALUES (?, ?, ?)',
    );
    for (const puuid of puuids) ins.run(platform, mode, puuid);
  }

  /** Los semilla de un modo que hace más de `olderThanMs` que no se revisan (los nunca revisados primero). */
  nextModeSeeds(platform: string, mode: string, olderThanMs: number, limit: number): string[] {
    return (
      this.db
        .prepare(
          'SELECT puuid FROM meta_mode_seeds WHERE platform = ? AND mode = ? AND checked_at < ? ORDER BY checked_at ASC, puuid LIMIT ?',
        )
        .all(platform, mode, this.now() - olderThanMs, limit) as Array<{ puuid: string }>
    ).map((r) => r.puuid);
  }

  /** Un modo sin semillas propias (Caos, URF, Arena) toma prestadas hasta `n` de otro modo con jugadores (ARAM): suelen jugar los dos. */
  borrowModeSeeds(platform: string, mode: string, fromMode: string, n: number): number {
    return Number(
      this.db
        .prepare(
          `INSERT OR IGNORE INTO meta_mode_seeds (platform, mode, puuid)
           SELECT platform, ?, puuid FROM meta_mode_seeds
           WHERE platform = ? AND mode = ?
             AND puuid NOT IN (SELECT puuid FROM meta_mode_seeds WHERE platform = ? AND mode = ?)
           ORDER BY RANDOM() LIMIT ?`,
        )
        .run(mode, platform, fromMode, platform, mode, n).changes,
    );
  }

  markModeSeed(platform: string, mode: string, puuid: string): void {
    this.db
      .prepare(
        'UPDATE meta_mode_seeds SET checked_at = ? WHERE platform = ? AND mode = ? AND puuid = ?',
      )
      .run(this.now(), platform, mode, puuid);
  }

  modeSeedCounts(): Array<{ mode: string; seeds: number }> {
    return this.db
      .prepare('SELECT mode, COUNT(*) AS seeds FROM meta_mode_seeds GROUP BY mode')
      .all() as Array<{ mode: string; seeds: number }>;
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

  /** Perfiles a los que ya se asignó esta partida (vacío si no está registrada). */
  matchProfiles(matchId: string): MetaProfile[] {
    const r = this.db
      .prepare('SELECT profiles FROM meta_matches WHERE match_id = ?')
      .get(matchId) as { profiles: string } | undefined;
    return r ? (r.profiles.split(',').filter(Boolean) as MetaProfile[]) : [];
  }

  /**
   * Una partida ya procesada que ahora también sirve a otro perfil (p. ej. la bajó un jugador de Esmeralda y después aparece en el historial de un Master
   * de Corea): se COPIAN sus filas derivadas al otro perfil, sin volver a pedirla a Riot. Devuelve los grupos tocados.
   */
  addMatchProfiles(matchId: string, profiles: MetaProfile[], tier = ''): Group[] {
    const have = this.matchProfiles(matchId);
    const missing = profiles.filter((p) => !have.includes(p));
    if (have.length === 0 || missing.length === 0) return [];
    const from = have[0]!;
    const touched = new Map<string, Group>();
    this.db.transaction(() => {
      for (const profile of missing) {
        this.db
          .prepare(
            `INSERT INTO meta_participants (match_id, patch, champion_id, role, win, rune_page, keystone, shards, spells, boots, items_final, enemy_tags, start_items, first3, skill_order, skill_start, skill_seq, platform, profile, tier, opponent, partner, jg_route, jg_first, augments)
             SELECT match_id, patch, champion_id, role, win, rune_page, keystone, shards, spells, boots, items_final, enemy_tags, start_items, first3, skill_order, skill_start, skill_seq, platform, ?, ?, opponent, partner, jg_route, jg_first, augments
             FROM meta_participants WHERE match_id = ? AND profile = ?`,
          )
          .run(profile, tier, matchId, from);
        const rows = this.db
          .prepare(
            'SELECT DISTINCT patch, champion_id AS championId, role FROM meta_participants WHERE match_id = ? AND profile = ?',
          )
          .all(matchId, profile) as unknown as Group[];
        for (const g of rows) {
          const gg = { ...g, profile };
          touched.set(groupKey(gg), gg);
        }
      }
      this.db
        .prepare('UPDATE meta_matches SET profiles = ? WHERE match_id = ?')
        .run([...have, ...missing].join(','), matchId);
    })();
    return [...touched.values()];
  }

  // ───────── agregación ─────────

  /** Fracción de las partidas del campeón (en ese parche) que se jugaron en `role`, de las filas crudas de participantes. */
  roleShare(
    championId: number,
    patch: string,
    role: string,
    profile: MetaProfile = DEFAULT_PROFILE,
  ): number {
    const rows = this.db
      .prepare(
        'SELECT role, COUNT(*) AS n FROM meta_participants WHERE patch = ? AND profile = ? AND champion_id = ? GROUP BY role',
      )
      .all(patch, profile, championId) as Array<{ role: string; n: number }>;
    const total = rows.reduce((a, r) => a + r.n, 0);
    return total > 0 ? (rows.find((r) => r.role === role)?.n ?? 0) / total : 0;
  }

  /** Un rol con menos del 5 % de las partidas del campeón es ruido (off-role, autofill): no se agrega ni se muestra. */
  isMinorRole(
    championId: number,
    patch: string,
    role: string,
    profile: MetaProfile = DEFAULT_PROFILE,
  ): boolean {
    return this.roleShare(championId, patch, role, profile) < MIN_ROLE_SHARE;
  }

  /**
   * Partidas ÚNICAS (por `matchId`) de un (parche, perfil): no filas ÷ 10, que fallaba en Arena (16 jugadores), en partidas con bots o a medias.
   * Se recuerda el máximo visto (kv) porque los participantes de parches viejos se podan; con un archivo importado vale el que trae.
   */
  matchCount(patch: string, profile: MetaProfile): number {
    const live = (
      this.db
        .prepare(
          'SELECT COUNT(DISTINCT match_id) AS n FROM meta_participants WHERE patch = ? AND profile = ?',
        )
        .get(patch, profile) as { n: number }
    ).n;
    const key = `matches_n:${patch}:${profile}`;
    const saved = Number(this.kvGet(key) ?? 0) || 0;
    const best = Math.max(live, saved);
    if (best !== saved) this.kvSet(key, String(best));
    return best;
  }

  /** Recalcula todos los agregados de un (parche, campeón, rol) desde las filas de participantes. */
  aggregateGroup(g: Group): void {
    const rows = this.db
      .prepare(
        'SELECT * FROM meta_participants WHERE patch = ? AND profile = ? AND champion_id = ? AND role = ?',
      )
      .all(g.patch, prof(g), g.championId, g.role) as Array<Record<string, unknown>>;
    // Sin filas (parche ya podado): los agregados guardados son lo único que queda de ese grupo y NO se tocan.
    if (rows.length === 0) return;
    if (this.isMinorRole(g.championId, g.patch, g.role, prof(g))) {
      this.db
        .prepare(
          'DELETE FROM meta_agg WHERE patch = ? AND profile = ? AND champion_id = ? AND role = ?',
        )
        .run(g.patch, prof(g), g.championId, g.role);
      return;
    }
    const acc = new Map<
      string,
      { category: string; key: string; ctx: string; games: number; wins: number }
    >();
    // Aumentos e ítems/dúos de Arena: solo uso (`games`); el winrate no se calcula (política de Riot, y el archivo de meta es público).
    const noWins = (category: MetaCategory) =>
      category === 'augment' ||
      (prof(g) === 'arena' && (category === 'item' || category === 'synergy'));
    const add = (category: MetaCategory, key: string, win: number, ctx = '') => {
      if (noWins(category)) win = 0;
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
      if ((r.opponent as number) > 0) add('matchup', String(r.opponent), win);
      if ((r.partner as number) > 0) add('synergy', String(r.partner), win);
      if (typeof r.jg_route === 'string' && r.jg_route) {
        add('jg_route', r.jg_route, win);
        if (typeof r.jg_first === 'number') add('jg_first', r.jg_route, win, String(r.jg_first));
      }
      if (typeof r.augments === 'string' && r.augments)
        for (const a of new Set(r.augments.split(','))) add('augment', a, win);
      if ((r.boots as number) > 0) add('boots', String(r.boots), win);
      for (const k of ['start_items', 'first3', 'skill_order', 'skill_start'] as const) {
        const v = r[k] as string | null;
        if (!v) continue;
        // `first3` es la clave del core (3 ítems); el orden completo (hasta 6) se usa abajo para las ranuras 4–6.
        add(k, k === 'first3' ? v.split('>').slice(0, 3).join('>') : v, win);
      }
      if (typeof r.skill_seq === 'string' && r.skill_seq.length >= 3)
        for (let n = 1; n <= r.skill_seq.length; n++)
          add('skill_seq', r.skill_seq.slice(0, n), win);
      const order =
        typeof r.first3 === 'string' && r.first3 !== '' ? (r.first3 as string).split('>') : [];
      const rowTags = JSON.parse(r.enemy_tags as string) as string[];
      order.slice(3, 6).forEach((id, k) => {
        if (!/^\d+$/.test(id)) return;
        add('slot_item', `${k + 4}:${id}`, win);
        for (const tag of rowTags) add('slot_item', `${k + 4}:${id}`, win, tag);
      });
      const tags = JSON.parse(r.enemy_tags as string) as string[];
      for (const id of JSON.parse(r.items_final as string) as number[]) {
        add('item', String(id), win); // winrate base del ítem
        for (const tag of tags) add('item', String(id), win, tag); // y según la composición enemiga
      }
    }
    // El core se calcula ahora y se guarda: así sobrevive a la poda de participantes y se puede publicar.
    const coreData = rows
      .filter((r) => typeof r.first3 === 'string' && r.first3 !== '')
      .map((r) => ({
        ids: (r.first3 as string)
          .split('>')
          .map(Number)
          .filter((n) => Number.isInteger(n) && n > 0),
        win: r.win as number,
      }));
    computeCoreSteps(coreData, { minGames: this.opts.minSample }).forEach((st, k) => {
      acc.set(`core_step\u0000${k + 1}:${st.id}\u0000`, {
        category: 'core_step',
        // `paso:ítem:partidas que llegaron al paso`: el tercer dato permite saber la proporción de compras con el core ya guardado/importado
        // (los consumidores solo leen las dos primeras partes de la clave).
        key: `${k + 1}:${st.id}${st.share ? `:${Math.round(st.games / st.share)}` : ''}`,
        ctx: '',
        games: st.games,
        wins: st.wins,
      });
    });
    // Del árbol de prefijos solo sirven los nodos repetidos (los únicos inflarían la base sin aportar al camino más común).
    for (const [id, e] of acc) if (e.category === 'skill_seq' && e.games < 3) acc.delete(id);
    const del = this.db.prepare(
      'DELETE FROM meta_agg WHERE patch = ? AND profile = ? AND champion_id = ? AND role = ?',
    );
    const ins = this.db.prepare(
      'INSERT INTO meta_agg (patch, profile, champion_id, role, category, key, ctx, games, wins) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    this.db.transaction(() => {
      del.run(g.patch, prof(g), g.championId, g.role);
      for (const e of acc.values())
        ins.run(g.patch, prof(g), g.championId, g.role, e.category, e.key, e.ctx, e.games, e.wins);
    })();
  }

  aggregateGroups(groups: Group[]): void {
    for (const g of groups) this.aggregateGroup(g);
  }

  aggregateAll(): number {
    const groups = this.db
      .prepare(
        'SELECT DISTINCT patch, profile, champion_id AS championId, role FROM meta_participants',
      )
      .all() as unknown as Group[];
    this.aggregateGroups(groups);
    return groups.length;
  }

  // ───────── ligas con divisiones (muestreo parejo) ─────────

  cell(platform: string, tier: string, division: string): { nextPage: number; exhausted: boolean } {
    const r = this.db
      .prepare(
        'SELECT next_page, exhausted FROM meta_cells WHERE platform = ? AND tier = ? AND division = ?',
      )
      .get(platform, tier, division) as { next_page: number; exhausted: number } | undefined;
    return { nextPage: r?.next_page ?? 1, exhausted: !!r?.exhausted };
  }

  saveCell(
    platform: string,
    tier: string,
    division: string,
    nextPage: number,
    exhausted: boolean,
  ): void {
    this.db
      .prepare(
        'INSERT INTO meta_cells (platform, tier, division, next_page, exhausted) VALUES (?, ?, ?, ?, ?) ON CONFLICT(platform, tier, division) DO UPDATE SET next_page = excluded.next_page, exhausted = excluded.exhausted',
      )
      .run(platform, tier, division, nextPage, exhausted ? 1 : 0);
  }

  /** Jugadores de esa liga/división todavía sin revisar (para saber cuándo pedir otra página). */
  pendingInCell(platform: string, tier: string, division: string, olderThanMs: number): number {
    return (
      this.db
        .prepare(
          'SELECT COUNT(*) AS n FROM meta_players WHERE platform = ? AND UPPER(tier) = ? AND division = ? AND last_checked < ?',
        )
        .get(platform, tier.toUpperCase(), division, this.now() - olderThanMs) as { n: number }
    ).n;
  }

  /** Partidas útiles del parche por plataforma (para repartir el esfuerzo parejo entre regiones). */
  matchesByPlatform(patch: string): Record<string, number> {
    const rows = this.db
      .prepare(
        'SELECT platform, COUNT(*) AS n FROM meta_matches WHERE patch = ? AND skipped IS NULL GROUP BY platform',
      )
      .all(patch) as Array<{ platform: string; n: number }>;
    return Object.fromEntries(rows.map((r) => [r.platform, r.n]));
  }

  /** Suma a la referencia de la liga lo que hizo un jugador en una partida (se llama una vez por participante de cada partida NUEVA). */
  addBench(tier: string, role: string, s: BenchSample): void {
    if (!tier || !role) return;
    this.db
      .prepare(
        `INSERT INTO meta_bench (tier, role, games, wins, kills, deaths, assists, cs, vision, duration_sec)
         VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(tier, role) DO UPDATE SET games = games + 1, wins = wins + excluded.wins, kills = kills + excluded.kills,
           deaths = deaths + excluded.deaths, assists = assists + excluded.assists, cs = cs + excluded.cs,
           vision = vision + excluded.vision, duration_sec = duration_sec + excluded.duration_sec`,
      )
      .run(
        tier.toUpperCase(),
        role.toLowerCase(),
        s.win ? 1 : 0,
        s.kills,
        s.deaths,
        s.assists,
        s.cs,
        s.vision,
        Math.round(s.durationSec),
      );
  }

  benchRows(): BenchRow[] {
    return this.db
      .prepare(
        'SELECT tier, role, games, wins, kills, deaths, assists, cs, vision, duration_sec AS durationSec FROM meta_bench ORDER BY tier, role',
      )
      .all() as unknown as BenchRow[];
  }

  /** Partidas de cada campeón + rol de un parche y perfil (para el resumen de cobertura de `meta:status`). */
  totals(
    patch: string,
    profile: MetaProfile,
  ): Array<{ championId: number; role: string; games: number }> {
    return this.db
      .prepare(
        "SELECT champion_id AS championId, role, games FROM meta_agg WHERE patch = ? AND profile = ? AND category = 'total'",
      )
      .all(patch, profile) as Array<{ championId: number; role: string; games: number }>;
  }

  /** Acceso a la base para las utilidades de publicación/importación de la meta (`share.ts`). */
  database(): Db {
    return this.db;
  }

  /** ¿Hay filas por participante locales de este parche? (Una instalación que recolecta no importa la meta de otros.) */
  hasParticipants(patch: string, profile?: MetaProfile): boolean {
    return !!(profile
      ? this.db
          .prepare('SELECT 1 AS x FROM meta_participants WHERE patch = ? AND profile = ? LIMIT 1')
          .get(patch, profile)
      : this.db.prepare('SELECT 1 AS x FROM meta_participants WHERE patch = ? LIMIT 1').get(patch));
  }

  // ───────── retención y tamaño ─────────

  /**
   * Poda de las filas por participante: solo se conservan las del parche vigente (decisión 261). El respaldo con el parche anterior se arma con los
   * AGREGADOS (`meta_agg`), no con las filas, así que no hace falta guardarlas. Antes de borrar las de un parche viejo se recalculan sus agregados,
   * que SE MANTIENEN (`meta_agg` no se poda: es lo que queda de ese parche y ocupa muy poco). Nunca se borran parches iguales o más nuevos que el
   * vigente. Devuelve cuántas filas se borraron.
   */
  pruneParticipants(
    currentPatch: string,
    o: { vacuum?: boolean; always?: boolean } = {},
  ): { deleted: number; prunedPatches: string[]; keptPatches: string[] } {
    const patches = (
      this.db
        .prepare("SELECT DISTINCT patch FROM meta_participants WHERE profile != 'personal'")
        .all() as Array<{
        patch: string;
      }>
    )
      .map((r) => r.patch)
      .sort((a, b) => comparePatches(b, a));
    const keep = patches.filter((p) => comparePatches(p, currentPatch) >= 0);
    const prune = patches.filter((p) => comparePatches(p, currentPatch) < 0);
    let deleted = 0;
    for (const patch of prune) {
      const groups = this.db
        .prepare(
          "SELECT DISTINCT patch, profile, champion_id AS championId, role FROM meta_participants WHERE patch = ? AND profile != 'personal'",
        )
        .all(patch) as unknown as Group[];
      this.aggregateGroups(groups); // los agregados quedan al día antes de perder las filas
      deleted += this.db
        .prepare("DELETE FROM meta_participants WHERE patch = ? AND profile != 'personal'")
        .run(patch).changes;
    }
    this.purgeCache();
    if (o.vacuum && (deleted > 0 || o.always)) {
      this.db.pragma('wal_checkpoint(TRUNCATE)');
      this.db.exec('VACUUM');
      this.db.pragma('wal_checkpoint(TRUNCATE)'); // en modo WAL el VACUUM vive en el -wal hasta que se vuelca al archivo
    }
    return { deleted, prunedPatches: prune, keptPatches: keep };
  }

  /** Borra de la caché de Riot lo vencido (listas de ids, ligas…). Nunca guarda partidas ni timelines. */
  purgeCache(): number {
    return this.db.prepare('DELETE FROM riot_cache WHERE expires_at <= ?').run(this.now()).changes;
  }

  /** Tamaño de la base: páginas en uso, y filas (y bytes, si SQLite trae `dbstat`) por tabla. */
  size(): {
    bytes: number;
    freeBytes: number;
    tables: Array<{ name: string; rows: number; bytes: number | null }>;
  } {
    const pageSize = Number(this.db.pragma('page_size', { simple: true }));
    const pages = Number(this.db.pragma('page_count', { simple: true }));
    const free = Number(this.db.pragma('freelist_count', { simple: true }));
    const names = [
      'meta_participants',
      'meta_agg',
      'meta_matches',
      'meta_players',
      'riot_cache',
      'rec_log',
    ];
    const tables = names.map((name) => {
      let rows = 0;
      let bytes: number | null;
      try {
        rows = (this.db.prepare(`SELECT COUNT(*) AS n FROM ${name}`).get() as { n: number }).n;
      } catch {
        /* la tabla puede no existir */
      }
      try {
        bytes = Number(
          (
            this.db.prepare('SELECT SUM(pgsize) AS b FROM dbstat WHERE name = ?').get(name) as {
              b: number | null;
            }
          ).b ?? 0,
        );
      } catch {
        bytes = null; // este SQLite no trae dbstat
      }
      return { name, rows, bytes };
    });
    return { bytes: pageSize * pages, freeBytes: pageSize * free, tables };
  }

  // ───────── lectura ─────────

  total(g: Group): { games: number; wins: number } {
    const r = this.db
      .prepare(
        `SELECT COALESCE(SUM(games), 0) AS games, COALESCE(SUM(wins), 0) AS wins FROM meta_agg WHERE ${patchIn(g)} AND profile = ? AND champion_id = ? AND role = ? AND category = 'total'`,
      )
      .get(...patchesOf(g), prof(g), g.championId, g.role) as { games: number; wins: number };
    return r;
  }

  /** Los campeón/rol más jugados (con orden de compra) de un parche y perfil, para el chequeo automático del core. */
  topGroups(
    patch: string,
    profile: MetaProfile,
    limit: number,
  ): Array<{ championId: number; role: string; games: number }> {
    return this.db
      .prepare(
        "SELECT champion_id AS championId, role, COUNT(*) AS games FROM meta_participants WHERE patch = ? AND profile = ? AND first3 IS NOT NULL AND first3 != '' AND role != '' GROUP BY champion_id, role ORDER BY games DESC LIMIT ?",
      )
      .all(patch, profile, limit) as Array<{ championId: number; role: string; games: number }>;
  }

  /** Core MÁS COMPRADO: ítem por ítem, el más frecuente entre las partidas que siguieron el camino ya elegido (sin mirar win rate). */
  popularCore(g: Group): number[] {
    const rows = (
      this.db
        .prepare(
          `SELECT first3 FROM meta_participants WHERE ${patchIn(g)} AND profile = ? AND champion_id = ? AND role = ? AND first3 IS NOT NULL AND first3 != ''`,
        )
        .all(...patchesOf(g), prof(g), g.championId, g.role) as Array<{ first3: string }>
    ).map((r) => r.first3.split('>').map(Number));
    const out: number[] = [];
    for (let k = 0; k < 3; k++) {
      const count = new Map<number, number>();
      for (const ids of rows) {
        if (out.some((id, j) => ids[j] !== id)) continue;
        const id = ids[k];
        if (id) count.set(id, (count.get(id) ?? 0) + 1);
      }
      const top = [...count.entries()].sort((x, y) => y[1] - x[1] || x[0] - y[0])[0];
      if (!top) break;
      out.push(top[0]);
    }
    return out;
  }

  /** Los ítems y runas que MÁS usás (de tus partidas): para decir qué cambios del parche te afectan. */
  personalUsage(): { items: number[]; runes: number[] } {
    const rows = this.db
      .prepare(
        "SELECT items_final AS items, rune_page AS page, keystone FROM meta_participants WHERE profile = 'personal'",
      )
      .all() as Array<{ items: string; page: string; keystone: number }>;
    const count = (m: Map<number, number>, id: number) => m.set(id, (m.get(id) ?? 0) + 1);
    const items = new Map<number, number>();
    const runes = new Map<number, number>();
    for (const r of rows) {
      for (const id of JSON.parse(r.items) as number[]) count(items, id);
      count(runes, r.keystone);
      for (const m of r.page.matchAll(/\d+/g)) count(runes, Number(m[0]));
    }
    const top = (m: Map<number, number>, n: number) =>
      [...m.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, n)
        .map(([id]) => id);
    return { items: top(items, 25), runes: top(runes, 20) };
  }

  /** Parches con datos del perfil, del más nuevo al más viejo. */
  patchesWithData(profile: MetaProfile = DEFAULT_PROFILE): string[] {
    return (
      this.db
        .prepare('SELECT DISTINCT patch FROM meta_agg WHERE profile = ?')
        .all(profile) as Array<{
        patch: string;
      }>
    )
      .map((r) => r.patch)
      .sort((a, b) => comparePatches(b, a));
  }

  /** Todas las filas de una categoría con su `ctx` (p. ej. el minuto de `jg_first`), sin agrupar. */
  ctxRows(
    g: Group,
    category: MetaCategory,
  ): Array<{ key: string; ctx: string; games: number; wins: number }> {
    return this.db
      .prepare(
        'SELECT key, ctx, games, wins FROM meta_agg WHERE patch = ? AND profile = ? AND champion_id = ? AND role = ? AND category = ?',
      )
      .all(g.patch, prof(g), g.championId, g.role, category) as unknown as Array<{
      key: string;
      ctx: string;
      games: number;
      wins: number;
    }>;
  }

  /** Todas las combinaciones campeón + rol de un parche y perfil, con partidas y victorias (tier list). */
  roleTotals(
    patch: string,
    profile: MetaProfile = DEFAULT_PROFILE,
  ): Array<{ championId: number; role: string; games: number; wins: number }> {
    return this.db
      .prepare(
        "SELECT champion_id AS championId, role, games, wins FROM meta_agg WHERE patch = ? AND profile = ? AND category = 'total'",
      )
      .all(patch, profile) as unknown as Array<{
      championId: number;
      role: string;
      games: number;
      wins: number;
    }>;
  }

  /** Todos los campeones de un rol con su winrate base (para el coach de draft). */
  roleTable(
    patch: string,
    role: string,
    profile: MetaProfile = DEFAULT_PROFILE,
  ): Array<{ championId: number; games: number; wins: number }> {
    return this.db
      .prepare(
        "SELECT champion_id AS championId, games, wins FROM meta_agg WHERE patch = ? AND profile = ? AND role = ? AND category = 'total'",
      )
      .all(patch, profile, role) as unknown as Array<{
      championId: number;
      games: number;
      wins: number;
    }>;
  }

  /** Una fila de un agregado (p. ej. el emparejamiento de un campeón contra otro): partidas y victorias. */
  rate(g: Group, category: MetaCategory, key: string): { games: number; wins: number } | null {
    const r = this.db
      .prepare(
        "SELECT games, wins FROM meta_agg WHERE patch = ? AND profile = ? AND champion_id = ? AND role = ? AND category = ? AND key = ? AND ctx = ''",
      )
      .get(g.patch, prof(g), g.championId, g.role, category, key) as
      { games: number; wins: number } | undefined;
    return r ?? null;
  }

  /** Parche más nuevo con datos del perfil (para cuando todavía no hay del vigente). */
  latestPatchWithData(profile: MetaProfile = DEFAULT_PROFILE): string | null {
    const rows = this.db
      .prepare('SELECT DISTINCT patch FROM meta_agg WHERE profile = ?')
      .all(profile) as Array<{ patch: string }>;
    return (
      rows
        .map((r) => r.patch)
        .sort(comparePatches)
        .at(-1) ?? null
    );
  }

  /** Todos los parches con agregados de un perfil, del más nuevo al más viejo. */
  patchesWithData(profile: MetaProfile = DEFAULT_PROFILE): string[] {
    const rows = this.db
      .prepare("SELECT DISTINCT patch FROM meta_agg WHERE profile = ? AND category = 'total'")
      .all(profile) as Array<{ patch: string }>;
    return rows.map((r) => r.patch).sort((a, b) => comparePatches(b, a));
  }

  /** Parches con datos de ese campeón/rol, del más nuevo al más viejo. */
  patches(championId: number, role: string, profile: MetaProfile = DEFAULT_PROFILE): string[] {
    const rows = this.db
      .prepare(
        'SELECT DISTINCT patch FROM meta_agg WHERE profile = ? AND champion_id = ? AND role = ?',
      )
      .all(profile, championId, role) as Array<{ patch: string }>;
    return rows.map((r) => r.patch).sort((a, b) => comparePatches(b, a));
  }

  /**
   * Parche a usar: el actual si tiene muestra suficiente; si no, el más reciente anterior que sí la tenga (con `fallback: true`
   * para avisar en la UI). `null` si ninguno alcanza.
   */
  resolvePatch(
    championId: number,
    role: string,
    currentPatch: string,
    profile: MetaProfile = DEFAULT_PROFILE,
  ): ResolvedPatch | null {
    const gamesOf = (patch: string) => this.total({ patch, championId, role, profile }).games;
    const currentGames = gamesOf(currentPatch);
    if (currentGames >= this.opts.minSample)
      return {
        patch: currentPatch,
        games: currentGames,
        fallback: false,
        currentPatch,
        currentGames,
      };
    // Solo los dos últimos parches con datos (el vigente cuenta si tiene alguna partida): nunca se mezclan más ni se baja a uno viejo.
    const last = this.patches(championId, role, profile).filter(
      (p) => comparePatches(p, currentPatch) <= 0,
    );
    const [first, second] = last;
    if (!first) return null;
    const firstGames = first === currentPatch ? currentGames : gamesOf(first);
    if (firstGames >= this.opts.minSample)
      return {
        patch: first,
        games: firstGames,
        fallback: first !== currentPatch,
        currentPatch,
        currentGames,
      };
    if (!second) return null;
    const both = firstGames + gamesOf(second);
    return both >= this.opts.minSample
      ? { patch: first, alsoPatch: second, games: both, fallback: true, currentPatch, currentGames }
      : null;
  }

  /** Rol en el que más se juega un campeón en un parche (para partidas sin posición asignada). `null` si no hay datos. */
  mostPlayedRole(
    championId: number,
    patch: string,
    profile: MetaProfile = DEFAULT_PROFILE,
  ): string | null {
    const r = this.db
      .prepare(
        "SELECT role FROM meta_agg WHERE patch = ? AND profile = ? AND champion_id = ? AND category = 'total' ORDER BY games DESC LIMIT 1",
      )
      .get(patch, profile, championId) as { role: string } | undefined;
    return r?.role ?? null;
  }

  /**
   * Core de la meta ítem por ítem: `first3` entero casi nunca se repite (cada orden es una clave distinta y ninguna llega a la muestra mínima),
   * así que se arma de forma voraz: el primer legendario con mejor Wilson entre los frecuentes; entre las partidas que lo compraron primero,
   * el segundo; y así. `reliable` pide que el PRIMER paso tenga la muestra mínima. `rows` = partidas con timeline (las únicas con orden de compra).
   */
  coreSlots(
    g: Group,
    o: { minShare?: number; minGames?: number; popularityWeight?: number } = {},
  ):
    | {
        ids: number[];
        steps: CoreStep[];
        rows: number;
        reliable: boolean;
      }
    | undefined {
    const data = (
      this.db
        .prepare(
          `SELECT first3, win FROM meta_participants WHERE ${patchIn(g)} AND profile = ? AND champion_id = ? AND role = ? AND first3 IS NOT NULL AND first3 != ''`,
        )
        .all(...patchesOf(g), prof(g), g.championId, g.role) as Array<{
        first3: string;
        win: number;
      }>
    ).map((r) => ({
      ids: r.first3
        .split('>')
        .map(Number)
        .filter((n) => Number.isInteger(n) && n > 0),
      win: r.win,
    }));
    // Piso por paso = la muestra mínima de la meta: un legendario con menos partidas que eso no se recomienda como parte del core.
    const steps =
      data.length > 0
        ? computeCoreSteps(data, { minGames: this.opts.minSample, ...o })
        : this.storedCore(g);
    if (steps.length === 0) return undefined;
    return {
      ids: steps.map((x) => x.id),
      steps,
      rows: data.length > 0 ? data.length : steps[0]!.games,
      reliable: steps[0]!.games >= this.opts.minSample,
    };
  }

  /** Core guardado en los agregados (sobrevive a la poda de participantes y viaja en la meta publicada). */
  private storedCore(g: Group): CoreStep[] {
    const rows = this.db
      .prepare(
        "SELECT key, games, wins FROM meta_agg WHERE patch = ? AND profile = ? AND champion_id = ? AND role = ? AND category = 'core_step' AND ctx = ''",
      )
      .all(g.patch, prof(g), g.championId, g.role) as Array<{
      key: string;
      games: number;
      wins: number;
    }>;
    return rows
      .map((r) => {
        const [k, id, reached] = r.key.split(':').map(Number);
        return { k: k ?? 0, id: id ?? 0, games: r.games, wins: r.wins, reached: reached ?? 0 };
      })
      .filter((r) => r.k > 0 && r.id > 0)
      .sort((a, b) => a.k - b.k)
      .map(({ id, games, wins, reached }, i, all) => ({
        id,
        games,
        wins,
        // Con las partidas que llegaron al paso (guardadas en la clave) la proporción es exacta; si no, se estima entre pasos.
        share:
          reached > 0
            ? Math.min(1, games / reached)
            : i > 0 && all[i - 1]!.games > 0
              ? games / all[i - 1]!.games
              : null,
      }));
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
  roleCounts(
    championId: number,
    profile: MetaProfile = DEFAULT_PROFILE,
  ): Record<string, number> | undefined {
    const rows = this.db
      .prepare(
        "SELECT patch, role, games FROM meta_agg WHERE profile = ? AND champion_id = ? AND category = 'total'",
      )
      .all(profile, championId) as Array<{ patch: string; role: string; games: number }>;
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
    o: { ctx?: string; limit?: number; onlyReliable?: boolean; by?: 'wilson' | 'games' } = {},
  ): MetaStat[] {
    const total = this.total(g).games;
    const rows = this.db
      .prepare(
        `SELECT key, SUM(games) AS games, SUM(wins) AS wins FROM meta_agg WHERE ${patchIn(g)} AND profile = ? AND champion_id = ? AND role = ? AND category = ? AND ctx = ? GROUP BY key`,
      )
      .all(...patchesOf(g), prof(g), g.championId, g.role, category, o.ctx ?? '') as Array<{
      key: string;
      games: number;
      wins: number;
    }>;
    const stats = rows.map((r) => makeStat(r.key, r.games, r.wins, total, this.opts.minSample));
    const filtered = o.onlyReliable ? stats.filter((s) => s.reliable) : stats;
    if (o.by === 'games')
      filtered.sort(
        (a, b) => b.games - a.games || b.wilson - a.wilson || a.key.localeCompare(b.key),
      );
    else
      filtered.sort(
        (a, b) => b.wilson - a.wilson || b.games - a.games || a.key.localeCompare(b.key),
      );
    return o.limit ? filtered.slice(0, o.limit) : filtered;
  }

  /**
   * Las N mejores páginas de runas COMPLETAS con muestra suficiente (las únicas que podrá elegir el LLM), con el criterio del core:
   * `0,5·popularidad + 0,5·Wilson` y un piso de muestra (10 % del total o 30 partidas). La más jugada no pierde contra una con el 3 %.
   */
  topRunePages(g: Group, n = 5): MetaStat[] {
    const all = this.stats(g, 'rune_page', { onlyReliable: true });
    return rankRunePages(all, this.total(g).games).slice(0, n);
  }

  /** Resumen para `pnpm meta:status`. */
  summary(): {
    matches: number;
    used: number;
    skipped: number;
    participants: number;
    players: number;
    byPatch: Array<{ patch: string; matches: number }>;
    /** Partidas (de `meta_agg`) por parche y perfil: el `n` de cada perfil. */
    byProfile: Array<{ patch: string; profile: string; games: number }>;
    topChampions: Array<{
      patch: string;
      profile: string;
      championId: number;
      role: string;
      games: number;
    }>;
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
      byProfile: this.db
        .prepare(
          "SELECT patch, profile, SUM(games) AS games FROM meta_agg WHERE category = 'total' GROUP BY patch, profile ORDER BY patch DESC, profile",
        )
        .all()
        .map((r) => {
          const row = r as { patch: string; profile: string; games: number };
          const exact = this.matchCount(row.patch, row.profile as MetaProfile);
          return { ...row, games: exact > 0 ? exact : Math.round(row.games / 10) };
        }) as Array<{ patch: string; profile: string; games: number }>,
      topChampions: this.db
        .prepare(
          "SELECT patch, profile, champion_id AS championId, role, games FROM meta_agg WHERE category = 'total' ORDER BY games DESC LIMIT 15",
        )
        .all() as Array<{
        patch: string;
        profile: string;
        championId: number;
        role: string;
        games: number;
      }>,
    };
  }
}
