import { describe, expect, it } from 'vitest';
import { deriveSkillLevels } from '../lib/useAbilities';

describe('deriveSkillLevels', () => {
  it('R en 6/11/16, un punto en cada una al inicio y se maximiza por prioridad', () => {
    const l = deriveSkillLevels(['Q', 'W', 'E']);
    expect(l).toHaveLength(18);
    expect([l[5], l[10], l[15]]).toEqual(['R', 'R', 'R']);
    expect(l.slice(0, 3)).toEqual(['Q', 'W', 'E']);
    expect(l.filter((k) => k === 'Q')).toHaveLength(5);
    expect(l.filter((k) => k === 'W')).toHaveLength(5);
    expect(l.filter((k) => k === 'E')).toHaveLength(5);
    expect(l.filter((k) => k === 'R')).toHaveLength(3);
  });
});
