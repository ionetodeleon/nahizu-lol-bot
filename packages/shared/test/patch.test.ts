import { describe, expect, it } from 'vitest';
import { officialPatchName, patchLabel } from '../src';

describe('nombre oficial del parche', () => {
  it('Data Dragon 16.23.1 ≡ 26.23 (temporada + 10 desde la 15)', () => {
    expect(officialPatchName('16.23.1')).toBe('26.23');
    expect(officialPatchName('16.9')).toBe('26.9');
    expect(officialPatchName('15.1.1')).toBe('25.1');
  });
  it('antes de la temporada 15 los dos nombres coinciden', () => {
    expect(officialPatchName('14.24.1')).toBe('14.24');
    expect(patchLabel('14.24.1')).toBe('14.24');
  });
  it('la UI muestra los dos: "26.23 (16.23)"', () => {
    expect(patchLabel('16.23.1')).toBe('26.23 (16.23)');
    expect(patchLabel('16.23')).toBe('26.23 (16.23)');
  });
  it('si no se puede deducir, no inventa nada', () => {
    expect(officialPatchName('x')).toBeNull();
    expect(patchLabel('x')).toBe('x');
  });
});
