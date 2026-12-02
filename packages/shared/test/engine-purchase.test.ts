import { describe, expect, it } from 'vitest';
import { planPurchase, progressOf } from '../src';
import { INDEX } from './helpers/catalog';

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
