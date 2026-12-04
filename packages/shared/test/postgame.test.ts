import { describe, expect, it } from 'vitest';
import { analyzeGame, focusFrom, progressLines, type GameRecord } from '../src';

const NAME: Record<number, string> = {
  3156: 'Fauces de Malmortius',
  3157: 'Zhonya',
  3031: 'Filo del Infinito',
  1036: 'Espada Larga',
};
const opts = (ref: { csPerMin: number; label: string } | null = { csPerMin: 7, label: 'Oro' }) => ({
  ref,
  itemName: (id: number) => NAME[id] ?? `ítem ${id}`,
  isCompleted: (id: number) => id !== 1036,
});
const sample = (t: number, cs: number, gold: number, deaths = 0) => ({
  t,
  cs,
  gold,
  level: Math.min(18, 1 + Math.floor(t / 100)),
  kills: 0,
  deaths,
  assists: 0,
});
const game = (over: Partial<GameRecord> = {}): GameRecord => ({
  gameKey: 'g1',
  championId: 777,
  championName: 'Yone',
  role: 'middle',
  win: false,
  durationSec: 1800,
  multikill: 0,
  controlWard: false,
  samples: [
    sample(0, 0, 500),
    sample(300, 30, 600),
    sample(600, 70, 900, 1),
    sample(900, 110, 1800, 2),
    sample(1200, 150, 800, 3),
    sample(1800, 200, 300, 3),
  ],
  purchases: [
    { t: 400, itemId: 3156, gold: 3000 },
    { t: 1300, itemId: 3031, gold: 3400 },
  ],
  deaths: [
    { t: 500, gold: 300 },
    { t: 700, gold: 100 },
    { t: 850, gold: 1700 },
    { t: 1100, gold: 200 },
  ],
  recs: [
    { at: 0, nextItem: 3156, reason: 'Syndra te puede matar de golpe y Fauces te da RM y escudo.' },
    { at: 1000, nextItem: 3157, reason: 'El equipo rival tiene mucho daño mágico.' },
  ],
  ...over,
});

describe('análisis post-partida', () => {
  it('mide CS contra la referencia, muertes tempranas y muertes con oro encima, citando el minuto', () => {
    const a = analyzeGame(game(), opts());
    expect(a.metrics).toMatchObject({
      cs10: 70,
      csPerMin: 6.7,
      deathsBefore15: 3,
      deathsWithGold: 1,
    });
    const dead = a.bad.find((b) => b.type === 'gold_death')!;
    expect(dead.minute).toBe(14);
    expect(dead.text).toMatch(/Min 14.*1\.700 de oro/);
    expect(a.bad.some((b) => b.type === 'early_deaths')).toBe(true);
  });

  it('compras: lo recomendado cuenta como seguido; lo distinto es una desviación con su minuto', () => {
    const a = analyzeGame(game(), opts());
    expect(a.metrics.adherence).toBe(0.5); // Fauces sí; Filo no (la recomendación era Zhonya)
    expect(a.bad.find((b) => b.type === 'off_build')?.text).toMatch(
      /Min 21.*Filo del Infinito.*Zhonya/,
    );
  });

  it('modo aprendizaje: por qué cada compra y lo recomendado que no se compró', () => {
    const a = analyzeGame(game(), opts());
    expect(a.learning[0]).toMatchObject({ minute: 6, itemId: 3156, bought: true });
    expect(a.learning[0]!.text).toContain('Fauces te da RM');
    const zhonya = a.learning.find((l) => l.itemId === 3157)!;
    expect(zhonya.bought).toBe(false);
    expect(zhonya.text).toMatch(/no lo compraste/);
    // Los componentes (no completos) no entran al aprendizaje.
    expect(a.learning.some((l) => l.itemId === 1036)).toBe(false);
  });

  it('exactamente 3 puntos como máximo, primero los errores más graves', () => {
    const a = analyzeGame(game(), opts());
    expect(a.points.length).toBeLessThanOrEqual(3);
    expect(a.points[0]!.type).toBe('gold_death');
  });

  it('una buena partida muestra lo bueno y sin referencia no inventa comparaciones de CS', () => {
    const clean = analyzeGame(
      game({
        win: true,
        deaths: [],
        samples: [
          sample(0, 0, 500),
          sample(600, 90, 400),
          sample(1200, 190, 300),
          sample(1800, 300, 200),
        ],
        recs: [
          { at: 0, nextItem: 3156, reason: 'x' },
          { at: 1000, nextItem: 3031, reason: 'y' },
        ],
      }),
      opts(),
    );
    expect(clean.bad).toHaveLength(0);
    expect(clean.good.map((g) => g.text).join(' ')).toMatch(/Ninguna muerte antes del minuto 15/);
    const noRef = analyzeGame(game(), opts(null));
    expect(noRef.metrics.csPerMinRef).toBeNull();
    expect(noRef.bad.some((b) => b.type === 'low_cs')).toBe(false);
  });

  it('oro parado: más de 1.300 por más de 90 s sin comprar', () => {
    const a = analyzeGame(
      game({
        samples: [
          sample(0, 0, 500),
          sample(600, 60, 1400),
          sample(660, 66, 1500),
          sample(720, 72, 1600),
          sample(1800, 200, 100),
        ],
        purchases: [],
        deaths: [],
      }),
      opts(),
    );
    expect(a.metrics.lateBuys).toBe(1);
    expect(a.bad.find((b) => b.type === 'late_buy')?.minute).toBe(10);
  });
});

describe('progreso entre partidas', () => {
  const h = (n: number) => ({ gold_death: n });
  it('compara la primera y la segunda mitad de las últimas 5', () => {
    const lines = progressLines([h(3), h(3), h(2), h(1), h(0)]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ type: 'gold_death', before: 6, after: 1 });
    expect(lines[0]!.text).toMatch(/6 → 1 en las últimas 5 partidas \(mejoró\)/);
  });
  it('con una sola partida no hay progreso que mostrar', () => {
    expect(progressLines([h(2)])).toEqual([]);
  });
  it('el foco es el error que se repite en al menos 2 de las últimas 5', () => {
    expect(focusFrom([h(1), h(0), h(2)])?.type).toBe('gold_death');
    expect(focusFrom([h(1), h(0), h(0)])).toBeNull();
  });
});
