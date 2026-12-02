import { describe, expect, it } from 'vitest';
import { describeDeviation } from '../src';
import { INDEX } from './helpers/catalog';

const it$ = (id: number) => INDEX.get(id)!;

describe('describeDeviation', () => {
  it('compró un legendario distinto del recomendado → "Compraste X en lugar de Y; siguiente: Z"', () => {
    expect(describeDeviation(it$(3031), { next: it$(3156) }, it$(3139), INDEX)).toBe(
      'Compraste Filo del Infinito en lugar de Fauces de Malmortius; siguiente: Cimitarra Mercurial.',
    );
  });

  it('compró justo lo recomendado → sin aviso', () => {
    expect(describeDeviation(it$(3156), { next: it$(3156) }, it$(3139), INDEX)).toBeNull();
  });

  it('compró un componente del ítem recomendado → no es desvío', () => {
    expect(describeDeviation(it$(1036), { next: it$(3156) }, it$(3156), INDEX)).toBeNull(); // 3156 = 1036 + 1033
  });

  it('compras que no son ítems completos (componentes, pociones) no avisan', () => {
    expect(describeDeviation(it$(1052), { next: it$(3156) }, it$(3156), INDEX)).toBeNull();
    expect(describeDeviation(it$(2003), { next: it$(3156) }, it$(3156), INDEX)).toBeNull();
    expect(describeDeviation(undefined, { next: it$(3156) }, it$(3156), INDEX)).toBeNull();
  });

  it('comprar botas cuando se sugerían botas no es un desvío, aunque sean otras', () => {
    expect(
      describeDeviation(it$(3006), { next: it$(3156), boots: it$(3111) }, it$(3156), INDEX),
    ).toBeNull();
  });

  it('comprar botas cuando NO se sugerían sí se avisa; sin nada recomendado no hay desvío', () => {
    expect(describeDeviation(it$(3006), { next: it$(3156) }, it$(3156), INDEX)).toMatch(
      /Compraste Grebas del Berserker en lugar de Fauces/,
    );
    expect(describeDeviation(it$(3031), {}, it$(3156), INDEX)).toBeNull();
  });

  it('si el "siguiente" es lo mismo que compró, no repite', () => {
    expect(describeDeviation(it$(3031), { next: it$(3156) }, it$(3031), INDEX)).toBe(
      'Compraste Filo del Infinito en lugar de Fauces de Malmortius.',
    );
  });
});
