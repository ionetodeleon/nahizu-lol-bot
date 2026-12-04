import {
  PostGameAnalysis,
  ROLE_BENCHMARK,
  focusFrom,
  progressLines,
  type BenchRow,
  type GoalGame,
  type ProgressLine,
} from '@lolcoach/shared';
import type { Db } from '../db';
import { count } from '@lolcoach/shared';

export interface PostGameRow {
  id: number;
  endedAt: number;
  championName: string;
  role: string;
  win: boolean | null;
  durationSec: number;
}

/** Guarda cada análisis (SQLite) y arma el historial, el progreso entre partidas y el foco para la próxima. */
export class PostGameService {
  constructor(
    private readonly db: Db,
    private readonly bench: () => BenchRow[] = () => [],
    private readonly now: () => number = Date.now,
  ) {}

  save(a: PostGameAnalysis): number {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO post_games (game_key, ended_at, champion_name, role, win, duration_sec, analysis_json, errors_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        a.gameKey,
        this.now(),
        a.championName,
        a.role,
        a.win === null ? null : a.win ? 1 : 0,
        Math.round(a.durationSec),
        JSON.stringify(a),
        JSON.stringify(a.errors),
      );
    return (
      this.db.prepare('SELECT id FROM post_games WHERE game_key = ?').get(a.gameKey) as {
        id: number;
      }
    ).id;
  }

  /** Partidas analizadas desde un instante (más nuevas primero), con lo que mide cada objetivo semanal. */
  gamesSince(ts: number, limit = 200): GoalGame[] {
    return (
      this.db
        .prepare(
          'SELECT ended_at, analysis_json FROM post_games WHERE ended_at >= ? ORDER BY ended_at DESC LIMIT ?',
        )
        .all(ts, limit) as Array<{ ended_at: number; analysis_json: string }>
    ).map((r) => {
      const a = PostGameAnalysis.parse(JSON.parse(r.analysis_json));
      return {
        endedAt: r.ended_at,
        csPerMin: a.metrics.csPerMin,
        deaths: a.kda.deaths,
        deathsBefore15: a.metrics.deathsBefore15,
        deathsWithGold: a.metrics.deathsWithGold,
        adherence: a.metrics.adherence,
        controlWard: a.controlWard,
      };
    });
  }

  list(limit = 30): PostGameRow[] {
    return (
      this.db
        .prepare(
          'SELECT id, ended_at, champion_name, role, win, duration_sec FROM post_games ORDER BY ended_at DESC, id DESC LIMIT ?',
        )
        .all(limit) as Array<Record<string, unknown>>
    ).map((r) => ({
      id: r.id as number,
      endedAt: r.ended_at as number,
      championName: r.champion_name as string,
      role: r.role as string,
      win: r.win === null ? null : r.win === 1,
      durationSec: r.duration_sec as number,
    }));
  }

  get(id: number): PostGameAnalysis | null {
    const row = this.db.prepare('SELECT analysis_json FROM post_games WHERE id = ?').get(id) as
      { analysis_json: string } | undefined;
    return row ? PostGameAnalysis.parse(JSON.parse(row.analysis_json)) : null;
  }

  latest(): { id: number; analysis: PostGameAnalysis } | null {
    const row = this.db
      .prepare('SELECT id FROM post_games ORDER BY ended_at DESC, id DESC LIMIT 1')
      .get() as { id: number } | undefined;
    const analysis = row ? this.get(row.id) : null;
    return row && analysis ? { id: row.id, analysis } : null;
  }

  /** Errores por tipo de las últimas N partidas (las más viejas primero). */
  private errorHistory(n = 5): Array<Record<string, number>> {
    return (
      this.db
        .prepare('SELECT errors_json FROM post_games ORDER BY ended_at DESC, id DESC LIMIT ?')
        .all(n) as Array<{ errors_json: string }>
    )
      .map((r) => JSON.parse(r.errors_json) as Record<string, number>)
      .reverse();
  }

  progress(): ProgressLine[] {
    return progressLines(this.errorHistory());
  }

  /** "Foco: gastá el oro antes de pelear" para el lobby; `null` si todavía no se repite nada. */
  focus(): { type: string; text: string } | null {
    return focusFrom(this.errorHistory());
  }

  /** CS por minuto de referencia del rol: de la meta recolectada (≥ 300 partidas de ese rol) o, si no hay, la aproximada. */
  refFor(role: string): { csPerMin: number; label: string } {
    const key = (
      {
        top: 'TOP',
        jungle: 'JUNGLE',
        middle: 'MIDDLE',
        bottom: 'BOTTOM',
        utility: 'UTILITY',
      } as Record<string, string>
    )[role.toLowerCase()];
    const rows = this.bench().filter((b) => b.role === key);
    const games = rows.reduce((a, b) => a + b.games, 0);
    const mins = rows.reduce((a, b) => a + b.durationSec, 0) / 60;
    if (key && games >= 300 && mins > 0)
      return {
        csPerMin: rows.reduce((a, b) => a + b.cs, 0) / mins,
        label: `meta de la comunidad, ${count(games, 'partida', 'partidas', games.toLocaleString('es-AR')).replace(/^/, '')}`,
      };
    return {
      csPerMin: (ROLE_BENCHMARK[role.toLowerCase()] ?? ROLE_BENCHMARK['']!).csPerMin,
      label: 'referencia aproximada por rol',
    };
  }
}
