import { describe, expect, it } from 'vitest';
import { PERSONAL, personalBadge, weightedRate } from '../src';

describe('build personal', () => {
  it('el winrate pesa más los parches recientes (1, 0,8, 0,64…) y las partidas se suman reales', () => {
    const r = weightedRate([
      { patch: '16.23', games: 10, wins: 8 }, // 80 % (peso 1)
      { patch: '16.22', games: 10, wins: 2 }, // 20 % (peso 0,8)
    ]);
    expect(r.games).toBe(20);
    expect(r.winrate).toBeCloseTo((8 + 0.8 * 2) / (10 + 0.8 * 10), 5); // 53,3 %: no 50 %
    expect(weightedRate([])).toEqual({ games: 0, winrate: null });
  });

  const base = {
    kind: 'rune' as const,
    key: '8008',
    champion: 'Yone',
    label: 'Ritmo Letal',
  };
  it('«Para vos» solo con ≥ 10 partidas propias y +5 puntos sobre la meta con la misma opción', () => {
    const b = personalBadge({
      ...base,
      mine: { games: 23, winrate: 0.61 },
      meta: { games: 4000, winrate: 0.53 },
    })!;
    expect(b.text).toBe('A vos con Yone te va 8 % mejor con Ritmo Letal (23 partidas)');
    expect(b.diff).toBeCloseTo(0.08, 5);
    // Muestra chica: nunca pisa a la meta.
    expect(
      personalBadge({
        ...base,
        mine: { games: 9, winrate: 0.9 },
        meta: { games: 4000, winrate: 0.5 },
      }),
    ).toBeNull();
    // Diferencia chica.
    expect(
      personalBadge({
        ...base,
        mine: { games: 30, winrate: 0.54 },
        meta: { games: 4000, winrate: 0.5 },
      }),
    ).toBeNull();
    // Sin meta o con meta de poca muestra no hay con qué comparar.
    expect(personalBadge({ ...base, mine: { games: 30, winrate: 0.9 }, meta: null })).toBeNull();
    expect(
      personalBadge({
        ...base,
        mine: { games: 30, winrate: 0.9 },
        meta: { games: 5, winrate: 0.5 },
      }),
    ).toBeNull();
    expect(PERSONAL.minGames).toBe(10);
  });
});
