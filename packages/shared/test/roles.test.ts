import { describe, expect, it } from 'vitest';
import {
  distributionFromCounts,
  fallbackRoleDistribution,
  inferRoles,
  laneOpponents,
  pruneRoles,
  type Champion,
  type RoleDistribution,
} from '../src';

const champ = (id: number, tags: string[]): Champion => ({
  id: String(id),
  key: id,
  name: String(id),
  title: '',
  tags,
  partype: '',
  info: { attack: 5, defense: 5, magic: 5, difficulty: 5 },
  icon: '',
});

describe('roles minoritarios', () => {
  it('se ignoran los roles con menos del 5 % y se renormaliza', () => {
    const d = pruneRoles({ top: 0.5, jungle: 0.46, middle: 0.04 });
    expect(d.middle).toBeUndefined();
    expect((d.top ?? 0) + (d.jungle ?? 0)).toBeCloseTo(1, 6);
  });

  it('conteos de la meta → distribución sin el off-role', () => {
    const d = distributionFromCounts({ BOTTOM: 940, MIDDLE: 40, TOP: 20 });
    expect(Object.keys(d).sort()).toEqual(['bottom']);
  });

  it('la aproximación por clases cubre tiradores, magos de soporte y tanques', () => {
    expect(fallbackRoleDistribution(champ(1, ['Marksman'])).bottom).toBeGreaterThan(0.8);
    expect(fallbackRoleDistribution(champ(2, ['Mage', 'Support'])).utility).toBeGreaterThan(0.4);
    expect(fallbackRoleDistribution(champ(3, ['Tank'])).top).toBeGreaterThan(0.3);
  });
});

describe('inferencia de roles enemigos', () => {
  const D: Record<number, RoleDistribution> = {
    1: { top: 1 },
    2: { jungle: 1 },
    3: { middle: 0.9, bottom: 0.1 },
    4: { bottom: 0.9, middle: 0.1 },
    5: { utility: 0.9, middle: 0.1 },
    6: { middle: 0.5, utility: 0.5 }, // flex
    7: { middle: 0.5, utility: 0.5 }, // otro flex en disputa por los mismos roles
  };
  const slots = (ids: number[]) => ids.map((id, i) => ({ key: i, championId: id }));
  const by = (r: ReturnType<typeof inferRoles>) =>
    Object.fromEntries(r.map((x) => [x.championId, x]));

  it('asignación óptima: un rol por enemigo, sin repetir', () => {
    const r = inferRoles(slots([1, 2, 3, 4, 5]), (id) => D[id]!);
    expect(r.map((x) => x.role).sort()).toEqual(['bottom', 'jungle', 'middle', 'top', 'utility']);
    expect(by(r)[3]!.role).toBe('middle');
    expect(by(r)[4]!.role).toBe('bottom');
    expect(by(r)[5]!.role).toBe('utility');
    for (const x of r) expect(x.confidence).toBeGreaterThan(0.8);
  });

  it('un flex pick baja la confianza de los roles en disputa y lista alternativas', () => {
    const r = inferRoles(slots([1, 2, 6, 7, 4]), (id) => D[id]!);
    const flex = by(r)[6]!;
    expect(flex.confidence).toBeLessThan(0.8);
    expect(flex.alternatives.length).toBeGreaterThan(0);
    expect(r.map((x) => x.role).sort()).toEqual(['bottom', 'jungle', 'middle', 'top', 'utility']);
  });

  it('con menos de 5 enemigos visibles asigna lo que puede (se recalcula al bloquear los demás)', () => {
    const three = inferRoles(slots([3, 4, 5]), (id) => D[id]!);
    expect(three).toHaveLength(3);
    const five = inferRoles(slots([1, 2, 3, 4, 5]), (id) => D[id]!);
    expect(five).toHaveLength(5);
  });

  it('una posición que ya trae la LCU se respeta (known)', () => {
    const r = inferRoles([{ key: 0, championId: 3, assigned: 'top' }], (id) => D[id]!);
    expect(r[0]).toMatchObject({ role: 'top', known: true, confidence: 1 });
  });

  it('rival de línea: en la línea inferior son ADC y soporte; en el resto, el de tu rol', () => {
    const r = inferRoles(slots([1, 2, 3, 4, 5]), (id) => D[id]!);
    expect(laneOpponents('bottom', r).map((o) => o.championId)).toEqual([4, 5]);
    expect(laneOpponents('utility', r).map((o) => o.championId)).toEqual([5, 4]);
    expect(laneOpponents('middle', r).map((o) => o.championId)).toEqual([3]);
    expect(laneOpponents('', r)).toEqual([]);
  });
});
