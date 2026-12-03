import { describe, expect, it } from 'vitest';
import { buildAdvice, toItemRecommendation, type Item } from '../src';
import {
  COMPS,
  REAL_CHAMPION_MAP,
  REAL_CHAMPS as C,
  REAL_ITEMS,
  rplayer,
  rsnapshot,
} from './helpers/catalog-real';
import { createItemIndex } from '../src';

const consumable = (id: number, name: string, goldTotal: number): Item => ({
  id,
  name,
  plaintext: '',
  description: '',
  tags: [],
  goldBase: goldTotal,
  goldTotal,
  goldSell: 0,
  from: [],
  into: [],
  kind: 'consumable',
  purchasable: true,
  passives: [],
  stats: {},
  icon: '',
});
const INDEX = createItemIndex([
  ...REAL_ITEMS,
  consumable(2055, 'Guardián de control', 75),
  consumable(2140, 'Elixir de ira', 500),
]);
const advise = (ids: number[], comp = COMPS.ap(), gold = 500, time = 1500) =>
  buildAdvice({
    champions: REAL_CHAMPION_MAP,
    items: INDEX,
    snapshot: rsnapshot(rplayer(C.Samira, { ids, position: 'bottom' }), comp, { time, gold }),
  });

const FULL = [3031, 3072, 3046, 3006, 3036, 3033]; // 5 legendarios + botas
const TRINKET = 3340;

describe('build completa: modo intercambios', () => {
  it('con 6 ítems terminados no hay «próximo ítem»: la tarjeta pasa a modo intercambio', () => {
    const a = advise([...FULL, TRINKET]);
    expect(a.complete).toBe(true);
    const rec = toItemRecommendation(a, 1500)!;
    expect(rec.complete).toBe(true);
    expect(rec.buyNowIds).toEqual([]);
    expect(rec.sellId ?? null).toBeNull(); // nada de «inventario lleno: vendé X»
  });

  it('nunca sugiere vender el amuleto: no ocupa lugar', () => {
    for (const comp of [COMPS.ap(), COMPS.ad()]) {
      const a = advise([...FULL, TRINKET], comp);
      expect(a.swap?.sell.id).not.toBe(TRINKET);
      expect(a.plan?.sell?.id).not.toBe(TRINKET);
    }
    // Inventario lleno de otra forma (5 ítems + poción): el amuleto tampoco.
    const b = advise([3031, 3072, 3046, 3006, 3036, 2003, TRINKET], COMPS.ap(), 4000);
    expect(b.plan?.sell?.id).not.toBe(TRINKET);
  });

  it('con un rival mágico sugiere vender Dominik (penetración de armadura) por Fauces: mejora clara, con motivo', () => {
    const a = advise([...FULL, TRINKET], COMPS.ap(), 500);
    expect(a.swap).not.toBeNull();
    expect(a.swap!.sell.name).toBe('Recuerdos de Lord Dominik');
    expect(a.swap!.buy.item.name).toBe('Fauces de Malmortius');
    expect(a.swap!.delta).toBeGreaterThanOrEqual(15);
    expect(a.swap!.reason).toMatch(/daño rival es mágico/);
    // Con 500 de oro: la venta devuelve el 70 % y falta el resto.
    expect(a.swap!.refund).toBe(Math.floor(3300 * 0.7));
    expect(a.swap!.goldMissing).toBe(Math.max(0, a.swap!.cost - a.swap!.refund - 500));
    const rec = toItemRecommendation(a, 1500)!;
    expect(rec.swap).toMatchObject({ sellId: 3036, buyId: 3156 });
  });

  it('nunca vende el core (Filo del Infinito) aunque otro ítem puntúe mejor', () => {
    for (const comp of [COMPS.ap(), COMPS.ad()])
      expect(advise([...FULL, TRINKET], comp).swap?.sell.id).not.toBe(3031);
  });

  it('sin mejora clara: «Build completa ✓», sin intercambio, y con oro de sobra un Guardián de control o elixir', () => {
    const a = advise([...FULL, TRINKET], COMPS.ad(), 2000);
    expect(a.complete).toBe(true);
    expect(a.swap).toBeNull();
    expect(a.spare?.items.map((i) => i.id)).toEqual([2055, 2140]);
    const poor = advise([...FULL, TRINKET], COMPS.ad(), 10);
    expect(poor.spare).toBeNull();
  });

  it('se re-evalúa cuando cambia la composición rival', () => {
    expect(advise([...FULL, TRINKET], COMPS.ad(), 500).swap).toBeNull();
    expect(advise([...FULL, TRINKET], COMPS.ap(), 500).swap).not.toBeNull();
  });

  it('botas con el inventario lleno: dice qué vender (nunca el amuleto) o no las pide', () => {
    // 6 ítems sin botas y con tiempo pasado: las botas no entran sin vender algo.
    const a = advise([3031, 3072, 3046, 3036, 3033, 3153, TRINKET], COMPS.ap(), 3000);
    if (a.bootsHint) {
      expect(a.bootsHint.sell).not.toBeNull();
      expect(a.bootsHint.sell?.id).not.toBe(TRINKET);
      expect(toItemRecommendation(a, 1500)!.boots?.sellId).toBe(a.bootsHint.sell!.id);
    } else expect(toItemRecommendation(a, 1500)?.boots ?? null).toBeNull();
  });
});
