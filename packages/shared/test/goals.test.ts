import { describe, expect, it } from 'vitest';
import { GOAL_DEFS, evaluateGoal, proposeGoals, weekStart, type GoalGame } from '../src';

const g = (o: Partial<GoalGame> = {}): GoalGame => ({
  endedAt: 0,
  csPerMin: 6,
  deaths: 6,
  deathsBefore15: 1,
  deathsWithGold: 0,
  adherence: 0.5,
  controlWard: false,
  ...o,
});

describe('objetivos semanales', () => {
  it('el lunes es el inicio de la semana', () => {
    const wed = new Date(2026, 11, 2, 15, 30).getTime(); // miércoles 2/12/2026
    const mon = new Date(weekStart(wed));
    expect([mon.getDay(), mon.getDate(), mon.getHours()]).toEqual([1, 30, 0]);
    const sun = new Date(2026, 11, 6, 23, 59).getTime();
    expect(weekStart(sun)).toBe(weekStart(wed));
    expect(weekStart(new Date(2026, 11, 7, 0, 1).getTime())).toBeGreaterThan(weekStart(wed));
  });

  it('mide cada objetivo con las partidas de la semana', () => {
    const games = [
      g({ csPerMin: 7, deaths: 4, controlWard: true }),
      g({ csPerMin: 8, deaths: 2, controlWard: true }),
      g({ csPerMin: 6, deaths: 9, deathsWithGold: 2 }),
    ];
    expect(GOAL_DEFS.cs_per_min.measure(games)).toBe(7);
    expect(GOAL_DEFS.deaths_per_game.measure(games)).toBe(5);
    expect(GOAL_DEFS.gold_deaths.measure(games)).toBe(2);
    expect(GOAL_DEFS.control_ward_rate.measure(games)).toBe(67);
    expect(GOAL_DEFS.build_adherence.measure(games)).toBe(50);
    expect(GOAL_DEFS.cs_per_min.measure([])).toBeNull();
  });

  it('estado: «en curso» con menos de 3 partidas; «vas cumpliendo» o «hoy no llegás» después', () => {
    const two = [g({ csPerMin: 8 }), g({ csPerMin: 8 })];
    expect(evaluateGoal('cs_per_min', 7, two)).toMatchObject({
      status: 'pending',
      current: 8,
      games: 2,
    });
    const three = [...two, g({ csPerMin: 8 })];
    expect(evaluateGoal('cs_per_min', 7, three)).toMatchObject({ status: 'ok', progress: 1 });
    expect(evaluateGoal('cs_per_min', 9, three)).toMatchObject({ status: 'risk', progress: 0.89 });
    expect(
      evaluateGoal('deaths_per_game', 5, [g({ deaths: 8 }), g({ deaths: 8 }), g({ deaths: 8 })]),
    ).toMatchObject({ status: 'risk', progress: 0.63 });
    expect(evaluateGoal('deaths_per_game', 5, [])).toMatchObject({
      status: 'pending',
      current: null,
    });
  });

  it('propone hasta 3 objetivos realistas según lo más flojo, y los básicos si no hay datos', () => {
    const history = Array.from({ length: 6 }, () =>
      g({
        csPerMin: 5.2,
        deaths: 8,
        deathsBefore15: 3,
        deathsWithGold: 1,
        adherence: 0.4,
        controlWard: false,
      }),
    );
    const out = proposeGoals(history, { csRef: 7 });
    expect(out.length).toBeLessThanOrEqual(3);
    expect(out.length).toBeGreaterThan(0);
    for (const p of out) expect(p.why.length).toBeGreaterThan(5);
    const cs = proposeGoals(history, { csRef: 7 }).find((p) => p.type === 'cs_per_min');
    if (cs) expect(cs.target).toBeLessThanOrEqual(7); // un paso chico, nunca más que la referencia
    const deaths = proposeGoals(history, { csRef: 7 }).find((p) => p.type === 'deaths_per_game');
    if (deaths) expect(deaths.target).toBe(7); // 8 → 7: un paso, no la perfección
    const basic = proposeGoals([], {});
    expect(basic.map((b) => b.type)).toEqual(['control_ward_rate', 'deaths_per_game']);
    // Un jugador que ya cumple todo no recibe objetivos inventados salvo los básicos.
    const good = proposeGoals(
      Array.from({ length: 5 }, () =>
        g({ csPerMin: 8, deaths: 2, deathsBefore15: 0, adherence: 0.9, controlWard: true }),
      ),
      { csRef: 7 },
    );
    expect(good).toHaveLength(2);
  });

  it('las etiquetas hablan en español con singular y plural', () => {
    expect(GOAL_DEFS.gold_deaths.label(1)).toMatch(/como máximo 1 vez en la semana/);
    expect(GOAL_DEFS.gold_deaths.label(2)).toMatch(/como máximo 2 veces en la semana/);
    expect(GOAL_DEFS.control_ward_rate.label(70)).toBe(
      'Guardián de control en el 70 % de las partidas',
    );
  });
});
