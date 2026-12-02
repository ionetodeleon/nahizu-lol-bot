import { describe, expect, it } from 'vitest';
import type { GoalGame } from '@lolcoach/shared';
import { openMemoryDb } from '../src/db';
import { GoalsService } from '../src/goals/service';

const game = (endedAt: number, o: Partial<GoalGame> = {}): GoalGame => ({
  endedAt,
  csPerMin: 6,
  deaths: 7,
  deathsBefore15: 2,
  deathsWithGold: 1,
  adherence: 0.5,
  controlWard: false,
  ...o,
});
const MON = new Date(2026, 11, 7, 12, 0).getTime(); // lunes 7/12/2026
const DAY = 24 * 3600_000;

function make(games: GoalGame[], now: () => number) {
  const db = openMemoryDb();
  const post = {
    gamesSince: (ts: number, limit = 200) =>
      games
        .filter((g) => g.endedAt >= ts)
        .sort((a, b) => b.endedAt - a.endedAt)
        .slice(0, limit),
    refFor: () => ({ csPerMin: 7, label: 'x' }),
  };
  return new GoalsService(db, post as never, now);
}

describe('GoalsService', () => {
  it('propone objetivos la primera vez, no vuelve a proponer los descartados y respeta el máximo de 3', () => {
    let now = MON;
    const svc = make(
      Array.from({ length: 5 }, (_, i) => game(MON - (i + 1) * DAY)),
      () => now,
    );
    const s1 = svc.summary();
    expect(s1.goals.length).toBeGreaterThan(0);
    expect(s1.goals.length).toBeLessThanOrEqual(3);
    // Descartar uno no hace que se proponga otro en la misma semana.
    const first = s1.goals[0]!;
    expect(svc.dismiss(first.id)).toBe(true);
    const s2 = svc.summary();
    expect(s2.goals.map((g) => g.id)).not.toContain(first.id);
    expect(s2.goals).toHaveLength(s1.goals.length - 1);
    // Agregar uno propio (si hay lugar) y editar su número.
    const types = new Set(s2.goals.map((g) => g.type));
    const freeType = (
      [
        'control_ward_rate',
        'deaths_per_game',
        'early_deaths',
        'gold_deaths',
        'build_adherence',
        'cs_per_min',
      ] as const
    ).find((t) => !types.has(t))!;
    expect(svc.add(freeType, 3)).toBe(true);
    const added = svc.summary().goals.find((g) => g.type === freeType)!;
    expect(added.target).toBe(3);
    expect(svc.edit(added.id, 4)).toBe(true);
    expect(svc.summary().goals.find((g) => g.id === added.id)!.target).toBe(4);
    expect(svc.add(freeType, 5)).toBe(false); // ya está en la lista
    now += 0;
  });

  it('el seguimiento sale de las partidas analizadas de ESTA semana', () => {
    const games = [
      game(MON - 3 * DAY, { csPerMin: 3 }), // semana pasada: no cuenta
      game(MON + 1 * DAY, { csPerMin: 8, controlWard: true }),
      game(MON + 2 * DAY, { csPerMin: 8, controlWard: true }),
      game(MON + 3 * DAY, { csPerMin: 8, controlWard: false }),
    ];
    const svc = make(games, () => MON + 4 * DAY);
    const s = svc.summary();
    expect(s.weekStart).toBeLessThanOrEqual(MON);
    const cw = s.goals.find((g) => g.type === 'control_ward_rate');
    if (cw) expect(cw).toMatchObject({ games: 3, current: 67 });
  });

  it('al cambiar la semana queda el resumen de la anterior', () => {
    let now = MON;
    const games = [
      game(MON + DAY, { deaths: 3 }),
      game(MON + 2 * DAY, { deaths: 3 }),
      game(MON + 3 * DAY, { deaths: 3 }),
    ];
    const svc = make(games, () => now);
    for (const g of svc.summary().goals) svc.dismiss(g.id);
    expect(svc.add('deaths_per_game', 5)).toBe(true);
    now = MON + 8 * DAY; // la semana siguiente
    const s = svc.summary();
    expect(s.lastWeek).not.toBeNull();
    const dpg = s.lastWeek!.goals.find((g) => g.type === 'deaths_per_game')!;
    expect(dpg).toMatchObject({ current: 3, done: true, games: 3 });
  });
});
