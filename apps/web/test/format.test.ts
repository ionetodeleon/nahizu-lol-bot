import { describe, expect, it } from 'vitest';
import { dec, num, pct } from '../lib/format';

describe('números en español', () => {
  it('coma decimal, punto de miles y espacio antes del %', () => {
    expect(pct(0.4962)).toBe('49,6 %');
    expect(pct(0.5, 0)).toBe('50 %');
    expect(dec(3.14159, 1)).toBe('3,1');
    expect(dec(2, 2)).toBe('2,00');
    expect(num(2256)).toBe('2.256');
    expect(dec(1234.5, 1)).toBe('1.234,5');
  });
});
