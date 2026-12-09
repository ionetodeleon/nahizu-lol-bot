import { describe, expect, it } from 'vitest';
import { tierLetters, type TierInput } from '../src';

const row = (
  key: string,
  games: number,
  wr: number,
  pick: number,
  ban: number | null,
): TierInput => ({
  key,
  games,
  wins: Math.round(games * wr),
  pickRate: pick,
  banRate: ban,
});

describe('tierLetters', () => {
  const rows = Array.from({ length: 20 }, (_, i) =>
    row(`c${i}`, 1000, 0.45 + i * 0.006, 0.02 + i * 0.004, i * 0.01),
  );
  it('reparte por percentil: 1 S+, 3 S, 5 A, 6 B, 5 C sobre 20', () => {
    const { tiers, usedBans } = tierLetters(rows);
    expect(usedBans).toBe(true);
    const count = (l: string) => [...tiers.values()].filter((t) => t.letter === l).length;
    expect([count('S+'), count('S'), count('A'), count('B'), count('C')]).toEqual([1, 3, 5, 6, 5]);
    expect(tiers.get('c19')!.letter).toBe('S+');
    expect(tiers.get('c0')!.letter).toBe('C');
  });
  it('sin ban rate usa solo win rate y pick rate y lo avisa', () => {
    const { usedBans, tiers } = tierLetters(rows.map((r) => ({ ...r, banRate: null })));
    expect(usedBans).toBe(false);
    expect(tiers.get('c19')!.letter).toBe('S+');
  });
  it('un win rate alto con muestra chica no sube solo', () => {
    const list = [
      row('chico', 25, 0.64, 0.01, 0.0),
      row('grande', 4000, 0.54, 0.1, 0.05),
      row('medio', 800, 0.5, 0.05, 0.02),
      row('otro', 800, 0.49, 0.04, 0.01),
    ];
    const filler = Array.from({ length: 8 }, (_, i) => row(`f${i}`, 500, 0.5, 0.03, 0.01));
    const { tiers } = tierLetters([...list, ...filler]);
    expect(tiers.get('grande')!.score).toBeGreaterThan(tiers.get('chico')!.score);
  });
  it('lista vacía o de un solo campeón no rompe', () => {
    expect(tierLetters([]).tiers.size).toBe(0);
    expect(tierLetters([row('solo', 100, 0.5, 0.1, null)]).tiers.size).toBe(0); // pocos campeones: sin letras
  });
});
