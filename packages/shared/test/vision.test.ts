import { describe, expect, it } from 'vitest';
import { CONTROL_WARD, FARSIGHT_ID, STEALTH_WARD_ID, buildAdvice, visionPlan } from '../src';
import { CHAMPS as C, INDEX, CHAMPION_MAP, player, snapshot } from './helpers/catalog';

const plan = (o: Partial<Parameters<typeof visionPlan>[0]> = {}) =>
  visionPlan({
    position: 'middle',
    gameTime: 600,
    level: 8,
    ownedIds: new Set(),
    enabled: true,
    ...o,
  });

describe('recordatorios de visión', () => {
  it('Guardián de control desde el minuto del rol: 8 en general, 6 la jungla, 3 el soporte', () => {
    expect(plan({ gameTime: 7 * 60 }).wantWard).toBe(false);
    expect(plan({ gameTime: 8 * 60 }).wantWard).toBe(true);
    expect(plan({ position: 'jungle', gameTime: 6 * 60 }).wantWard).toBe(true);
    expect(plan({ position: 'jungle', gameTime: 5 * 60 }).wantWard).toBe(false);
    expect(plan({ position: 'utility', gameTime: 3 * 60 }).wantWard).toBe(true);
    expect(plan({ position: '', gameTime: 8 * 60 }).wantWard).toBe(true); // sin posición: umbral por defecto
  });

  it('con uno en el inventario no pide otro', () => {
    expect(plan({ ownedIds: new Set([CONTROL_WARD]) }).wantWard).toBe(false);
  });

  it('amuleto nuevo desde el nivel 9 mientras tengas el básico: Alteración de visión (o Lente oráculo en jungla y soporte)', () => {
    const own = new Set([STEALTH_WARD_ID]);
    expect(plan({ level: 8, ownedIds: own }).trinket).toBeNull();
    expect(plan({ level: 9, ownedIds: own }).trinket).toEqual({ id: 3363, level: 9 });
    expect(plan({ position: 'utility', level: 9, ownedIds: own }).trinket?.id).toBe(3364);
    expect(plan({ position: 'jungle', level: 12, ownedIds: own }).trinket?.id).toBe(3364);
    expect(
      plan({ level: 12, ownedIds: new Set([STEALTH_WARD_ID, FARSIGHT_ID]) }).trinket,
    ).toBeNull();
    expect(plan({ level: 12, ownedIds: new Set() }).trinket).toBeNull(); // sin amuleto básico no hay qué cambiar
  });

  it('apagado no pide nada', () => {
    expect(
      plan({ enabled: false, level: 12, gameTime: 900, ownedIds: new Set([STEALTH_WARD_ID]) }),
    ).toEqual({
      wantWard: false,
      trinket: null,
    });
  });
});

describe('visión dentro de «Comprá ahora»', () => {
  const adv = (
    position: string,
    o: { time: number; gold: number; vision?: boolean; level?: number; trinket?: boolean },
  ) => {
    const me = player({
      champ: C.Yone!,
      position,
      level: o.level ?? 8,
      ids: o.trinket ? [STEALTH_WARD_ID] : [],
    });
    return buildAdvice({
      snapshot: snapshot(me, [player({ champ: C.Syndra! })], { time: o.time, gold: o.gold }),
      items: INDEX,
      champions: CHAMPION_MAP,
      ...(o.vision === undefined ? {} : { vision: o.vision }),
    });
  };

  it('con oro de sobra al volver a base suma el Guardián de control; con poco oro, no', () => {
    const rich = adv('middle', { time: 9 * 60, gold: 4000 });
    expect(rich.plan!.extras.map((i) => i.id)).toContain(CONTROL_WARD);
    const poor = adv('middle', { time: 9 * 60, gold: 60 });
    expect(poor.plan!.extras.map((i) => i.id)).not.toContain(CONTROL_WARD);
  });

  it('el soporte lo recibe antes (minuto 4) y el resto no', () => {
    expect(adv('utility', { time: 4 * 60, gold: 4000 }).plan!.extras.map((i) => i.id)).toContain(
      CONTROL_WARD,
    );
    expect(adv('middle', { time: 4 * 60, gold: 4000 }).plan!.extras.map((i) => i.id)).not.toContain(
      CONTROL_WARD,
    );
  });

  it('el amuleto sale en la recomendación al nivel 9 y se puede apagar', () => {
    expect(
      adv('middle', { time: 800, gold: 500, level: 9, trinket: true }).vision?.trinket?.id,
    ).toBe(3363);
    const off = adv('middle', { time: 800, gold: 4000, level: 9, trinket: true, vision: false });
    expect(off.vision?.trinket).toBeNull();
    expect(off.plan!.extras.map((i) => i.id)).not.toContain(CONTROL_WARD);
  });
});
