import { describe, expect, it } from 'vitest';
import { effectiveRole, swapRoles } from '../lib/roleSwap';

const inf: Record<number, string> = { 5: 'top', 6: 'jungle', 7: 'middle' };
const of = (c: number) => inf[c];

describe('roleSwap', () => {
  it('intercambia dos roles y guarda la corrección', () => {
    const o = swapRoles({}, { cellId: 5, role: 'top' }, { cellId: 6, role: 'jungle' }, of);
    expect(o).toEqual({ 5: 'jungle', 6: 'top' });
    expect(effectiveRole(5, inf[5], o)).toBe('jungle');
    expect(effectiveRole(7, inf[7], o)).toBe('middle');
  });
  it('deshacer el intercambio borra las correcciones', () => {
    const o1 = swapRoles({}, { cellId: 5, role: 'top' }, { cellId: 6, role: 'jungle' }, of);
    const o2 = swapRoles(o1, { cellId: 5, role: 'jungle' }, { cellId: 6, role: 'top' }, of);
    expect(o2).toEqual({});
  });
  it('ignora la misma celda o roles desconocidos', () => {
    expect(swapRoles({}, { cellId: 5, role: 'top' }, { cellId: 5, role: 'top' }, of)).toEqual({});
    expect(
      swapRoles({}, { cellId: 5, role: undefined }, { cellId: 6, role: 'jungle' }, of),
    ).toEqual({});
  });
});
