import { describe, expect, it } from 'vitest';
import { mergeByChampion } from '../lib/tierRows';
import type { TierRow } from '../lib/useExplorer';

const row = (championId: number, role: string, share: number, games: number): TierRow => ({
  championId,
  role,
  games,
  winrate: 0.5,
  share,
  banRate: null,
  tier: 'A',
});

describe('mergeByChampion', () => {
  const rows = [
    row(55, 'BOTTOM', 0.005, 124),
    row(55, 'MIDDLE', 0.029, 741),
    row(1, 'MIDDLE', 0.1, 900),
  ];
  it('con todos los roles, Katarina sale una sola vez en su rol principal y avisa que tiene otro', () => {
    const out = mergeByChampion(rows, true);
    expect(out).toHaveLength(2);
    const kata = out.find((r) => r.championId === 55)!;
    expect(kata.role).toBe('MIDDLE');
    expect(kata.otherRoles).toEqual(['BOTTOM']);
  });
  it('con un rol elegido no toca la lista', () => {
    expect(mergeByChampion(rows, false)).toHaveLength(3);
  });
});
