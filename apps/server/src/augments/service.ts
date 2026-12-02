import {
  NO_CHAMPION_AUGMENTS_NOTICE,
  buildAugmentRows,
  type AugmentInfo,
  type AugmentProfile,
  type AugmentStat,
  type AugmentsAdvice,
} from '@lolcoach/shared';
import type { MetaStore } from '../meta/store';

/** Cuántas partidas del campeón hacen falta para mostrar SU lista (si no, la tier list general del modo). */
const MIN_CHAMPION_GAMES = 20;

/** Aumentos (y en Arena ítems y dúos) de un campeón a partir de la meta guardada: nada de esto se calcula con información oculta. */
export class AugmentService {
  constructor(
    private readonly store: MetaStore,
    private readonly currentPatch: () => string,
    private readonly catalog: () => ReadonlyMap<number, AugmentInfo>,
  ) {}

  private patchFor(profile: AugmentProfile): string {
    const cur = this.currentPatch();
    return this.store.roleTotals(cur, profile).length > 0
      ? cur
      : (this.store.latestPatchWithData(profile) ?? cur);
  }

  advice(profile: AugmentProfile, championId: number): AugmentsAdvice {
    const db = this.store.database();
    const patch = this.patchFor(profile);
    const base: AugmentsAdvice = {
      profile,
      patch,
      championId,
      source: 'none',
      games: 0,
      baseline: 0.5,
      rows: [],
      notice: null,
      items: [],
      partners: [],
    };
    const minSample = Math.min(this.store.opts.minSample, MIN_CHAMPION_GAMES);
    const champ = db
      .prepare(
        "SELECT COALESCE(SUM(games),0) AS games, COALESCE(SUM(wins),0) AS wins FROM meta_agg WHERE patch = ? AND profile = ? AND champion_id = ? AND category = 'total'",
      )
      .get(patch, profile, championId) as { games: number; wins: number };
    const rowsOf = (sql: string, ...args: Array<string | number>): AugmentStat[] =>
      (db.prepare(sql).all(...args) as Array<{ key: string; games: number; wins: number }>).map(
        (r) => ({ id: Number(r.key), games: r.games, wins: r.wins }),
      );

    if (champ.games >= minSample) {
      const stats = rowsOf(
        "SELECT key, SUM(games) AS games, SUM(wins) AS wins FROM meta_agg WHERE patch = ? AND profile = ? AND champion_id = ? AND category = 'augment' AND ctx = '' GROUP BY key",
        patch,
        profile,
        championId,
      );
      const baseline = champ.games > 0 ? champ.wins / champ.games : 0.5;
      const rows = buildAugmentRows(stats, this.catalog(), {
        total: champ.games,
        baseline,
        minSample: Math.max(5, Math.round(minSample / 2)),
      });
      if (rows.length > 0) {
        base.source = 'champion';
        base.games = champ.games;
        base.baseline = baseline;
        base.rows = rows;
      }
    }
    if (base.source === 'none') {
      // Sin muestra del campeón: la tier list general del modo (todos los campeones juntos).
      const mode = db
        .prepare(
          "SELECT COALESCE(SUM(games),0) AS games, COALESCE(SUM(wins),0) AS wins FROM meta_agg WHERE patch = ? AND profile = ? AND category = 'total'",
        )
        .get(patch, profile) as { games: number; wins: number };
      const stats = rowsOf(
        "SELECT key, SUM(games) AS games, SUM(wins) AS wins FROM meta_agg WHERE patch = ? AND profile = ? AND category = 'augment' AND ctx = '' GROUP BY key",
        patch,
        profile,
      );
      if (stats.length > 0 && mode.games > 0) {
        const baseline = mode.wins / mode.games;
        base.source = 'mode';
        base.games = mode.games;
        base.baseline = baseline;
        base.rows = buildAugmentRows(stats, this.catalog(), {
          total: mode.games,
          baseline,
          minSample: 50,
        });
        base.notice = NO_CHAMPION_AUGMENTS_NOTICE;
      }
    }
    if (profile === 'arena' && champ.games >= minSample) {
      base.items = (
        db
          .prepare(
            "SELECT key, SUM(games) AS games, SUM(wins) AS wins FROM meta_agg WHERE patch = ? AND profile = 'arena' AND champion_id = ? AND category = 'item' AND ctx = '' GROUP BY key ORDER BY games DESC LIMIT 8",
          )
          .all(patch, championId) as Array<{ key: string; games: number; wins: number }>
      ).map((r) => ({
        id: Number(r.key),
        games: r.games,
        wins: r.wins,
        winrate: r.games > 0 ? r.wins / r.games : 0,
      }));
      base.partners = (
        db
          .prepare(
            "SELECT key, SUM(games) AS games, SUM(wins) AS wins FROM meta_agg WHERE patch = ? AND profile = 'arena' AND champion_id = ? AND category = 'synergy' AND ctx = '' GROUP BY key HAVING games >= 5 ORDER BY (wins * 1.0 / games) DESC, games DESC LIMIT 6",
          )
          .all(patch, championId) as Array<{ key: string; games: number; wins: number }>
      ).map((r) => ({
        championId: Number(r.key),
        games: r.games,
        wins: r.wins,
        winrate: r.games > 0 ? r.wins / r.games : 0,
      }));
    }
    return base;
  }
}
