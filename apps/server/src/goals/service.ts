import {
  GOAL_DEFS,
  GOAL_MIN_GAMES,
  GOAL_TYPES,
  evaluateGoal,
  proposeGoals,
  weekStart,
  type GoalType,
} from '@lolcoach/shared';
import type { Db } from '../db';
import type { PostGameService } from '../postgame/service';

const MAX_ACTIVE = 3;
const WEEK_MS = 7 * 24 * 3600_000;

export interface GoalView {
  id: number;
  type: GoalType;
  label: string;
  target: number;
  unit: string;
  direction: 'min' | 'max';
  step: number;
  why: string;
  current: number | null;
  progress: number;
  games: number;
  status: 'ok' | 'risk' | 'pending';
}

/**
 * Objetivos semanales: 1–3 metas medibles que la app propone a partir de tus últimas partidas analizadas y que vos elegís, editás o descartás.
 * El seguimiento es automático (con cada partida analizada) y al cambiar la semana queda un resumen de la anterior.
 */
export class GoalsService {
  constructor(
    private readonly db: Db,
    private readonly post: Pick<PostGameService, 'gamesSince' | 'refFor'>,
    private readonly now: () => number = Date.now,
  ) {}

  private active(week: number) {
    return this.db
      .prepare(
        "SELECT id, type, target, why FROM weekly_goals WHERE week_start = ? AND status = 'active' ORDER BY id",
      )
      .all(week) as Array<{ id: number; type: GoalType; target: number; why: string }>;
  }

  private view(
    g: { id: number; type: GoalType; target: number; why: string },
    week: number,
  ): GoalView {
    const games = this.post.gamesSince(week).filter((x) => x.endedAt < week + WEEK_MS);
    const ev = evaluateGoal(g.type, g.target, games);
    const d = GOAL_DEFS[g.type];
    return {
      id: g.id,
      type: g.type,
      label: d.label(g.target),
      target: g.target,
      unit: d.unit,
      direction: d.direction,
      step: d.step,
      why: g.why,
      ...ev,
    };
  }

  /** Propone objetivos la primera vez que se mira la semana (y nunca los que el usuario ya descartó o cambió). */
  private ensureProposed(week: number): void {
    const done = this.db
      .prepare('SELECT 1 AS x FROM weekly_goal_weeks WHERE week_start = ?')
      .get(week);
    if (done) return;
    const history = this.post.gamesSince(this.now() - 30 * 24 * 3600_000, 10);
    const role = 'middle';
    const ref = this.post.refFor(role).csPerMin;
    this.db.transaction(() => {
      for (const p of proposeGoals(history, { csRef: ref }))
        this.db
          .prepare(
            'INSERT INTO weekly_goals (week_start, type, target, why, created_at) VALUES (?, ?, ?, ?, ?)',
          )
          .run(week, p.type, p.target, p.why, this.now());
      this.db
        .prepare('INSERT INTO weekly_goal_weeks (week_start, proposed_at) VALUES (?, ?)')
        .run(week, this.now());
    })();
  }

  /** Esta semana y el resumen de la anterior. */
  summary() {
    const week = weekStart(this.now());
    this.ensureProposed(week);
    const goals = this.active(week).map((g) => this.view(g, week));
    const prevWeek = week - WEEK_MS;
    const prev = this.active(prevWeek).map((g) => this.view(g, prevWeek));
    const lastWeek =
      prev.length > 0
        ? {
            weekStart: prevWeek,
            goals: prev.map((g) => ({
              ...g,
              done: g.status === 'ok' && g.games >= GOAL_MIN_GAMES,
            })),
          }
        : null;
    return {
      weekStart: week,
      goals,
      lastWeek,
      catalog: GOAL_TYPES.map((t) => ({
        type: t,
        unit: GOAL_DEFS[t].unit,
        step: GOAL_DEFS[t].step,
        direction: GOAL_DEFS[t].direction,
      })),
      maxActive: MAX_ACTIVE,
    };
  }

  /** El usuario agrega un objetivo (máximo 3 activos). */
  add(type: GoalType, target: number): boolean {
    const week = weekStart(this.now());
    this.ensureProposed(week);
    if (this.active(week).length >= MAX_ACTIVE || this.active(week).some((g) => g.type === type))
      return false;
    this.db
      .prepare(
        'INSERT INTO weekly_goals (week_start, type, target, why, created_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run(week, type, target, 'Lo elegiste vos', this.now());
    return true;
  }

  edit(id: number, target: number): boolean {
    return (
      this.db
        .prepare(
          "UPDATE weekly_goals SET target = ?, why = 'Lo editaste vos' WHERE id = ? AND status = 'active'",
        )
        .run(target, id).changes > 0
    );
  }

  dismiss(id: number): boolean {
    return (
      this.db
        .prepare("UPDATE weekly_goals SET status = 'dismissed' WHERE id = ? AND status = 'active'")
        .run(id).changes > 0
    );
  }
}
