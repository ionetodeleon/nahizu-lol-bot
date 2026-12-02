import { describe, expect, it } from 'vitest';
import { createItemIndex, planPurchase, progressOf, type Item } from '../src';
import { INDEX, ITEMS } from './helpers/catalog';

const item = (id: number) => INDEX.get(id)!;
const ids = (xs: { id: number }[]) => xs.map((x) => x.id);

describe('planPurchase', () => {
  // Cuchilla Oscura (3071, 3000g) = Picacha (875) + Cristal de Rubí (400) + receta (1725)
  it('sin nada y poco oro: compra el componente más caro que alcance', () => {
    const p = planPurchase(item(3071), [], 900, INDEX);
    expect(ids(p.buyNow)).toEqual([1037]); // Picacha 875
    expect(p.leftover).toBe(25);
    expect(p.completionCost).toBe(3000);
    expect(p.goldMissing).toBe(2100);
  });

  it('con oro para dos componentes compra los dos (el más caro primero)', () => {
    const p = planPurchase(item(3071), [], 1300, INDEX);
    expect(ids(p.buyNow)).toEqual([1037, 1028]);
    expect(p.leftover).toBe(25);
  });

  it('descuenta componentes que ya tenés y los lista', () => {
    const p = planPurchase(item(3071), [1037, 1028], 1000, INDEX);
    expect(p.completionCost).toBe(1725);
    expect(p.goldMissing).toBe(725);
    expect(ids(p.ownedComponents).sort()).toEqual([1028, 1037]);
    expect(p.buyNow).toEqual([]); // 1000 < 1725: el único paso restante es la receta completa
  });

  it('si alcanza, la recomendación es comprar el ítem entero (y los componentes se fusionan)', () => {
    const p = planPurchase(item(3071), [1037, 1028], 1800, INDEX, 6);
    expect(ids(p.buyNow)).toEqual([3071]);
    expect(p.goldMissing).toBe(0);
    expect(p.leftover).toBe(75);
    expect(p.inventoryFull).toBe(false); // con 6 espacios llenos igual entra: fusiona 2 piezas
  });

  it('comprar el ítem entero desde cero cuando el oro alcanza para todo', () => {
    const p = planPurchase(item(3071), [], 3100, INDEX);
    expect(ids(p.buyNow)).toEqual([3071]);
    expect(p.leftover).toBe(100);
  });

  it('inventario lleno: un componente suelto no entra y se avisa', () => {
    const p = planPurchase(item(3071), [], 900, INDEX, 6);
    expect(p.buyNow).toEqual([]);
    expect(p.inventoryFull).toBe(true);
  });

  it('receta anidada: Cota de Malla ya armada cuenta para Presagio de Randuin', () => {
    const p = planPurchase(item(3143), [1031], 500, INDEX); // 3143 = 1031(+1029) + 1028 + receta
    expect(ids(p.ownedComponents)).toEqual([1031]);
    expect(ids(p.buyNow)).toEqual([1028]); // Rubí 400 con 500 de oro
    expect(p.leftover).toBe(100);
  });

  it('componentes repetidos se consumen una vez cada uno (2 Espadas Largas, 1 sola en el árbol)', () => {
    const p = planPurchase(item(6333), [1036, 1036], 0, INDEX);
    expect(ids(p.ownedComponents)).toEqual([1036]); // el árbol solo pide una
  });

  it('sin oro no compra nada y no marca inventario lleno', () => {
    const p = planPurchase(item(3089), [], 50, INDEX);
    expect(p.buyNow).toEqual([]);
    expect(p.inventoryFull).toBe(false);
    expect(p.goldMissing).toBe(3450);
  });
});

describe('progressOf', () => {
  it('fracción del precio ya cubierta con componentes', () => {
    expect(progressOf(item(3071), [], INDEX)).toBe(0);
    expect(progressOf(item(3071), [1037, 1028], INDEX)).toBeCloseTo(1275 / 3000, 3);
    expect(progressOf(item(3071), [3071], INDEX)).toBe(1);
  });
});

describe('planPurchase — optimizador exacto', () => {
  const all = ITEMS;
  // Ítem sintético con tres componentes: Picacha (875), Capa de Negatrones (850) y Rubí (400).
  const synth: Item = { ...item(3071), id: 9901, goldTotal: 4000, from: [1037, 1057, 1028] };
  const index = createItemIndex([...all, synth]);

  it('maximiza el oro invertido: con 1250 compra Capa + Rubí (1250) y no solo la Picacha (875) que elegiría un voraz', () => {
    const p = planPurchase(synth, [], 1250, index);
    expect(ids(p.buyNow).sort()).toEqual([1028, 1057]);
    expect(p.leftover).toBe(0);
  });

  it('desempata por utilidad contra el rival: a igual oro, resistencia mágica contra AP pesado', () => {
    const t: Item = { ...item(3071), id: 9902, goldTotal: 1500, from: [1052, 1033] }; // Libro (400) y Manto (400)
    const idx = createItemIndex([...all, t]);
    const ap = planPurchase(t, [], 400, idx, 0, 6, { threat: { damage: { ad: 0.1, ap: 0.9 } } });
    expect(ids(ap.buyNow)).toEqual([1033]);
    const ad = planPurchase(t, [], 400, idx, 0, 6, { threat: { damage: { ad: 0.9, ap: 0.1 } } });
    expect(ids(ad.buyNow)).toHaveLength(1); // sin utilidad distinta, cualquiera de las dos
  });

  it('con el oro que sobra: Guardián de control y Poción de vida, y la cuenta de lo que sobra es exacta', () => {
    const p = planPurchase(item(3071), [1037, 1028], 1900, INDEX, 2, 6, {
      wantWard: true,
      wantPotion: true,
    });
    expect(ids(p.buyNow)).toEqual([3071]);
    expect(ids(p.extras)).toEqual([2055, 2003]);
    expect(p.leftover).toBe(50);
  });

  it('oro justo: no compra extras si no alcanzan', () => {
    const p = planPurchase(item(3071), [1037, 1028], 1725, INDEX, 2, 6, { wantWard: true });
    expect(ids(p.buyNow)).toEqual([3071]);
    expect(p.extras).toEqual([]);
    expect(p.leftover).toBe(0);
  });

  it('sin lugar: sugiere vender lo menos valioso que no es de la build (consumibles primero) y nunca la build', () => {
    const owned = [2003, 1029, 1033, 1052, 1036, 3157];
    const p = planPurchase(item(3071), owned, 900, INDEX, 6, 6, { keepIds: [3157] });
    expect(p.buyNow).toEqual([]);
    expect(p.inventoryFull).toBe(true);
    expect(p.sell?.id).toBe(2003);
    const keepPotion = planPurchase(item(3071), owned, 900, INDEX, 6, 6, { keepIds: [3157, 2003] });
    expect(keepPotion.sell?.id).not.toBe(2003);
    expect(keepPotion.sell?.id).not.toBe(3157);
  });

  it('con un lugar libre y un componente que se fusiona, entra sin pedir vender', () => {
    const p = planPurchase(item(3071), [1037], 1000, INDEX, 6, 6);
    expect(p.sell).toBeNull();
  });

  it('si el objetivo se completa y sobra oro, sigue con el próximo ítem de la build', () => {
    const p = planPurchase(item(3071), [1037, 1028], 1725 + 400, INDEX, 2, 6, {
      next: [item(3089)],
    });
    expect(ids(p.buyNow)[0]).toBe(3071);
    expect(p.buyNow.length).toBeGreaterThan(1);
  });

  it('un componente que sirve a dos ítems se compra una sola vez (el que ya tenés cuenta una sola vez)', () => {
    const p = planPurchase(item(3071), [1028, 1028], 0, INDEX);
    expect(p.ownedComponents.filter((c) => c.id === 1028)).toHaveLength(1);
  });
});
