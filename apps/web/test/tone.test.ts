import { describe, expect, it } from 'vitest';
import { wrTone } from '../components/ui/kit/tone';

describe('wrTone', () => {
  it('azul desde 52 %, rojo hasta 48 %, neutro en el medio', () => {
    expect(wrTone(0.52)).toBe('ally');
    expect(wrTone(0.5372)).toBe('ally');
    expect(wrTone(0.48)).toBe('bad');
    expect(wrTone(0.472)).toBe('bad');
    expect(wrTone(0.5)).toBe('neutral');
  });
});
