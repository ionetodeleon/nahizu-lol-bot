import { describe, expect, it } from 'vitest';
import { wrTone } from '../components/ui/kit/tone';

describe('wrTone', () => {
  it('azul desde 53 %, rojo por debajo de 48 %, neutro entre 48 y 53 %', () => {
    expect(wrTone(0.53)).toBe('ally');
    expect(wrTone(0.5372)).toBe('ally');
    expect(wrTone(0.529)).toBe('neutral');
    expect(wrTone(0.48)).toBe('neutral');
    expect(wrTone(0.479)).toBe('bad');
    expect(wrTone(0.472)).toBe('bad');
    expect(wrTone(0.5)).toBe('neutral');
  });
});
