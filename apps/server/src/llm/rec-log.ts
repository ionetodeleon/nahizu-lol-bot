import type { ItemRecommendation, ScoreReason, ThreatProfile } from '@lolcoach/shared';
import type { Db } from '../db';

export interface RecLogRow {
  gameKey: string;
  at: number;
  gold: number;
  trigger: string;
  nextItem: number;
  path: number[];
  source: string;
  reason: string;
  reasons: ScoreReason[];
  threat: {
    damage: ThreatProfile['damage'];
    tags: string[];
    mainThreat: string | null;
    laneOpponent: string | null;
  };
  meta: ItemRecommendation['meta'];
}

/** Registro por partida: cada recomendación con sus motivos, el `ThreatProfile` resumido y la procedencia de la meta (sin nombres de jugadores). */
export class RecommendationLog {
  constructor(
    private readonly db: Db,
    private readonly now: () => number = Date.now,
  ) {}

  newGameKey(): string {
    return `g${this.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }

  add(r: RecLogRow): void {
    this.db
      .prepare(
        `INSERT INTO rec_log (game_key, at, gold, trigger, next_item, path, source, reason, reasons_json, threat_json, meta_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        r.gameKey,
        r.at,
        Math.round(r.gold),
        r.trigger,
        r.nextItem,
        JSON.stringify(r.path),
        r.source,
        r.reason,
        JSON.stringify(r.reasons),
        JSON.stringify(r.threat),
        r.meta ? JSON.stringify(r.meta) : null,
        this.now(),
      );
  }

  forGame(gameKey: string): RecLogRow[] {
    return (
      this.db
        .prepare('SELECT * FROM rec_log WHERE game_key = ? ORDER BY at, id')
        .all(gameKey) as Array<Record<string, unknown>>
    ).map((r) => ({
      gameKey: r.game_key as string,
      at: r.at as number,
      gold: r.gold as number,
      trigger: r.trigger as string,
      nextItem: r.next_item as number,
      path: JSON.parse(r.path as string) as number[],
      source: r.source as string,
      reason: r.reason as string,
      reasons: JSON.parse(r.reasons_json as string) as ScoreReason[],
      threat: JSON.parse(r.threat_json as string) as RecLogRow['threat'],
      meta: r.meta_json ? (JSON.parse(r.meta_json as string) as RecLogRow['meta']) : null,
    }));
  }
}
