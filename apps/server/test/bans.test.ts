import { describe, expect, it } from 'vitest';
import { openMemoryDb } from '../src/db';
import { MetaStore } from '../src/meta/store';

const store = () => new MetaStore(openMemoryDb(), { minSample: 1 });

describe('ban rate', () => {
  it('sin partidas suficientes no hay ban rate (la meta vieja no los traía)', () => {
    const s = store();
    s.addBans('16.23', ['standard'], [1, 2, 3]);
    expect(s.banRates('16.23', 'standard')).toBeNull();
  });
  it('cuenta cada ban una vez por partida y perfil, y no cuenta el -1', () => {
    const s = store();
    for (let i = 0; i < 40; i++)
      s.addBans('16.23', ['standard', 'high_elo'], i < 10 ? [7, 7, -1, 9] : [9]);
    const r = s.banRates('16.23', 'standard')!;
    expect(r.matches).toBe(40);
    expect(r.rates.get(7)).toBeCloseTo(10 / 40);
    expect(r.rates.get(9)).toBe(1);
    expect(s.banRates('16.23', 'high_elo')!.matches).toBe(40);
    expect(s.banRates('16.22', 'standard')).toBeNull();
  });
});
