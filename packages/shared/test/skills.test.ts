import { describe, expect, it } from 'vitest';
import { maxRank, parseSkillLetters, skillAdvice, type SkillKey } from '../src';

const ORDER = parseSkillLetters('Q>E>W');
const START = parseSkillLetters('QEW');
const adv = (level: number, ranks: Partial<Record<SkillKey, number>>, extra = {}) =>
  skillAdvice({
    level,
    ranks: { Q: 0, W: 0, E: 0, R: 0, ...ranks },
    order: ORDER,
    start: START,
    ...extra,
  });

describe('recordatorio de habilidad', () => {
  it('límites por nivel: R en 6/11/16, el resto ceil(nivel/2) con tope 5', () => {
    expect([1, 5, 6, 10, 11, 15, 16].map((l) => maxRank('R', l))).toEqual([0, 0, 1, 1, 2, 2, 3]);
    expect([1, 2, 3, 9, 10, 18].map((l) => maxRank('Q', l))).toEqual([1, 1, 2, 5, 5, 5]);
  });

  it('niveles 1 a 3 siguen el inicio de la meta (Q, E, W)', () => {
    expect(adv(1, {})?.skill).toBe('Q');
    expect(adv(2, { Q: 1 })?.skill).toBe('E');
    expect(adv(3, { Q: 1, E: 1 })?.skill).toBe('W');
  });

  it('sin puntos sin gastar no avisa', () => {
    expect(adv(1, { Q: 1 })).toBeNull();
    expect(adv(3, { Q: 1, E: 1, W: 1 })).toBeNull();
  });

  it('la R tiene prioridad apenas se puede (6, 11, 16)', () => {
    const h = adv(6, { Q: 3, E: 1, W: 1 })!;
    expect(h.skill).toBe('R');
    expect(adv(11, { Q: 5, E: 3, W: 1, R: 1 })?.skill).toBe('R');
    expect(adv(7, { Q: 3, E: 2, W: 0, R: 1 })?.skill).toBe('Q'); // R ya tiene su rango del nivel
  });

  it('después sigue la prioridad de maxeo, sin pasarse del máximo del nivel', () => {
    expect(adv(4, { Q: 2, E: 1, W: 0 })?.skill).toBe('E'); // Q ya está en 2 (tope del nivel 4)
    expect(adv(9, { Q: 5, E: 2, W: 0, R: 1 })?.skill).toBe('E');
    expect(adv(10, { Q: 5, E: 4, W: 0, R: 0 })).toMatchObject({ skill: 'R' }); // R pendiente desde el 6
  });

  it('si se desvió del orden, sigue desde donde está', () => {
    // Subió W en el nivel 1 en vez de Q: ahora, nivel 2, completa el inicio con lo que falta.
    const h = adv(2, { W: 1 })!;
    expect(['Q', 'E']).toContain(h.skill);
  });

  it('con más de un punto pendiente lo dice; sin orden fiable, rangos desconocidos o campeón especial no inventa nada', () => {
    expect(adv(5, { Q: 1, E: 1, W: 1 })?.unspent).toBe(2);
    expect(skillAdvice({ level: 3, ranks: { Q: 0, W: 0, E: 0, R: 0 }, order: [] })).toBeNull();
    expect(skillAdvice({ level: 3, ranks: {}, order: ORDER })).toBeNull();
    expect(adv(1, {}, { championName: 'Jayce' })).toBeNull();
    expect(adv(1, {}, { championName: 'Udyr' })).toBeNull();
  });

  it('recorre los niveles 1 a 18 siguiendo la recomendación sin dejar de cumplir las reglas', () => {
    const ranks: Record<SkillKey, number> = { Q: 0, W: 0, E: 0, R: 0 };
    for (let level = 1; level <= 18; level++) {
      const h = skillAdvice({ level, ranks, order: ORDER, start: START })!;
      expect(h, `nivel ${level}`).not.toBeNull();
      ranks[h.skill]++;
      expect(ranks[h.skill]).toBeLessThanOrEqual(maxRank(h.skill, level));
    }
    expect(ranks).toEqual({ Q: 5, E: 5, W: 5, R: 3 });
  });
});
