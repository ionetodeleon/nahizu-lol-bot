import { describe, expect, it } from 'vitest';
import { composition } from '../lib/lobbyInsights';

describe('composition', () => {
  it('estima el reparto de daño y cuenta tanques y asesinos', () => {
    const c = composition([
      { tags: ['Mage'], info: { attack: 2, magic: 8 } },
      { tags: ['Tank'], info: { attack: 6, magic: 2 } },
      { tags: ['Assassin'], info: { attack: 8, magic: 2 } },
    ]);
    expect(c.total).toBe(3);
    expect(c.tanks).toBe(1);
    expect(c.assassins).toBe(1);
    expect(c.magicShare).toBeCloseTo(12 / 28);
  });
  it('sin campeones no inventa nada', () => {
    expect(composition([])).toEqual({ total: 0, magicShare: 0, tanks: 0, assassins: 0 });
  });
});
