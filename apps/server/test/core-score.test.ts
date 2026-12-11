import { describe, expect, it } from 'vitest';
import { wilsonLowerBound } from '../src/meta/stats';
import { rankRunePages, scoreCoreCandidates } from '../src/meta/core-score';
import { computeCoreSteps } from '../src/meta/store';

/**
 * Fórmula (ver `core-score.ts`): puntaje = w · norm(proporción de compras) + (1 − w) · norm(Wilson del win rate),
 * con norm = min-max entre los candidatos y w = 0,5 por defecto.
 */
describe('scoreCoreCandidates', () => {
  const A = { id: 1, games: 600, wins: 270 }; // el más comprado (60 %), win rate 45 %
  const B = { id: 2, games: 400, wins: 320 }; // menos comprado (40 %), win rate 80 %

  it('calcula proporción, Wilson y puntaje a mano (50/50)', () => {
    const [first, second] = scoreCoreCandidates([A, B], 1000);
    const wa = wilsonLowerBound(270, 600);
    const wb = wilsonLowerBound(320, 400);
    // A: popularidad 1, Wilson 0 → 0,5. B: popularidad 0, Wilson 1 → 0,5. Empate de puntaje → más partidas.
    expect(first!.id).toBe(1);
    expect(first!.share).toBeCloseTo(0.6);
    expect(first!.wilson).toBeCloseTo(wa);
    expect(first!.score).toBeCloseTo(0.5);
    expect(second!.score).toBeCloseTo(0.5);
    expect(second!.wilson).toBeCloseTo(wb);
  });

  it('el peso se puede mover: 100 % popularidad = el más comprado, 0 % = el de mejor win rate', () => {
    expect(scoreCoreCandidates([A, B], 1000, 1)[0]!.id).toBe(1);
    expect(scoreCoreCandidates([A, B], 1000, 0)[0]!.id).toBe(2);
    expect(scoreCoreCandidates([A, B], 1000, 0.7)[0]!.id).toBe(1);
    expect(scoreCoreCandidates([A, B], 1000, 0.3)[0]!.id).toBe(2);
  });

  it('un candidato que gana en las dos cosas se lleva el puntaje máximo; uno solo vale 1', () => {
    const C = { id: 3, games: 700, wins: 420 };
    expect(scoreCoreCandidates([A, C], 1300)[0]).toMatchObject({ id: 3, score: 1 });
    expect(scoreCoreCandidates([A], 600)[0]!.score).toBe(1);
  });

  it('el Wilson castiga la muestra chica: mismo win rate, menos partidas puntúa menos', () => {
    const big = { id: 1, games: 300, wins: 210 };
    const small = { id: 2, games: 300, wins: 210 };
    const tiny = { id: 3, games: 10, wins: 7 };
    const r = scoreCoreCandidates([big, small, tiny], 610, 0);
    expect(r[r.length - 1]!.id).toBe(3);
  });

  it('empate exacto: más partidas y después menor id (determinista)', () => {
    const r = scoreCoreCandidates(
      [
        { id: 9, games: 50, wins: 25 },
        { id: 4, games: 50, wins: 25 },
      ],
      100,
    );
    expect(r.map((x) => x.id)).toEqual([4, 9]);
  });

  it('sin candidatos, vacío', () => {
    expect(scoreCoreCandidates([], 0)).toEqual([]);
  });
});

describe('computeCoreSteps con el puntaje combinado', () => {
  const games = (n: number, wins: number, ids: number[]) =>
    Array.from({ length: n }, (_, i) => ({ ids, win: i < wins ? 1 : 0 }));

  it('el caso Zed: gana el más comprado si su win rate no es mucho peor', () => {
    const data = [
      ...games(500, 255, [6693, 3158, 6694]), // 62 % de las compras, 51 %
      ...games(200, 112, [6692, 3142, 6694]), // 25 %, 56 %
      ...games(100, 40, [6695, 3142, 6694]), // 12 %, 40 %
    ];
    expect(computeCoreSteps(data)[0]).toMatchObject({ id: 6693, share: 500 / 800 });
    // Con el criterio viejo (solo Wilson) ganaba el de mejor win rate:
    expect(computeCoreSteps(data, { popularityWeight: 0 })[0]!.id).toBe(6692);
  });

  it('descarta la muestra chica antes de puntuar', () => {
    const data = [...games(200, 100, [1, 2, 3]), ...games(5, 5, [9, 2, 3])]; // el 9 gana siempre pero con 5 partidas
    expect(computeCoreSteps(data)[0]!.id).toBe(1);
  });

  it('cada paso sale de quienes compraron el ganador y trae su proporción', () => {
    const data = [...games(60, 30, [1, 2, 3]), ...games(20, 10, [1, 5, 3])];
    const steps = computeCoreSteps(data);
    expect(steps.map((s) => s.id)).toEqual([1, 2, 3]);
    expect(steps[1]).toMatchObject({ games: 60, share: 60 / 80 });
  });
});

describe('rankRunePages (páginas de runas)', () => {
  it('la más jugada no pierde contra una con 3 % de la muestra y mejor win rate (55 de 1724)', () => {
    const popular = { key: 'a', games: 400, wins: 204 }; // 51 %
    const rare = { key: 'b', games: 55, wins: 40 }; // 73 %, 3 % del total
    const out = rankRunePages([rare, popular], 1724);
    expect(out[0]!.key).toBe('a');
    expect(out.map((p) => p.key)).toEqual(['a', 'b']); // b llega por las 30 partidas, pero va después de la más jugada
  });

  it('entre páginas por encima del piso manda 0,5·popularidad + 0,5·Wilson', () => {
    const a = { key: 'a', games: 300, wins: 150 };
    const b = { key: 'b', games: 250, wins: 150 }; // más win rate, menos jugada
    const out = rankRunePages([a, b], 1000);
    // a: popularidad 1 / Wilson 0; b: popularidad 0 / Wilson 1 → empate de puntaje, gana la más jugada.
    expect(out.map((p) => p.key)).toEqual(['a', 'b']);
    expect(out).toHaveLength(2);
  });

  it('si ninguna llega al piso, queda al menos la más jugada', () => {
    const out = rankRunePages(
      [
        { key: 'x', games: 12, wins: 6 },
        { key: 'y', games: 5, wins: 5 },
      ],
      1000,
    );
    expect(out.map((p) => p.key)).toEqual(['x']);
  });
});
