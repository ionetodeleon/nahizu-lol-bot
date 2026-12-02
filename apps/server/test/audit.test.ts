import type { Item } from '@lolcoach/shared';
import { describe, expect, it } from 'vitest';
import { auditItems, autoUpgrades, formatUpgrades } from '../src/ddragon/audit';
import { normalizeItems } from '../src/ddragon/normalize';
import { itemJson } from './fixtures/ddragon';

const base: Item = {
  id: 1,
  name: 'x',
  plaintext: '',
  description: '',
  tags: [],
  goldBase: 0,
  goldTotal: 0,
  goldSell: 0,
  from: [],
  into: [],
  kind: 'other',
  purchasable: true,
  passives: [],
  stats: {},
  icon: '',
};

describe('auditItems', () => {
  it('no marca nada en la fixture sana y cuenta por tipo', () => {
    const audit = auditItems(normalizeItems(itemJson, '15.1.1').filter((i) => i.purchasable));
    expect(audit.suspicious.map((s) => s.name)).toEqual([]);
    expect(audit.counts.legendary).toBeGreaterThan(0);
    expect(audit.counts.boots).toBe(4);
  });

  it('marca clasificaciones sospechosas', () => {
    const items: Item[] = [
      { ...base, id: 1, name: 'Legendario barato', kind: 'legendary', goldTotal: 900 },
      {
        ...base,
        id: 2,
        name: 'Legendario con tag Lane',
        kind: 'legendary',
        goldTotal: 2500,
        tags: ['Lane'],
      },
      { ...base, id: 3, name: 'Componente huérfano', kind: 'component', goldTotal: 500 },
      { ...base, id: 4, name: 'Caro pero other', kind: 'other', goldTotal: 2800 },
      { ...base, id: 5, name: 'Solo a botas', kind: 'component', goldTotal: 300, into: [6] },
      { ...base, id: 6, name: 'Botas', kind: 'boots', goldTotal: 1100, tags: ['Boots'] },
    ];
    const names = auditItems(items).suspicious.map((s) => s.name);
    expect(names).toEqual([
      'Legendario barato',
      'Legendario con tag Lane',
      'Componente huérfano',
      'Caro pero other',
      'Solo a botas',
    ]);
  });
});

describe('autoUpgrades (mejoras de misiones de rol y evoluciones)', () => {
  const mk = (id: number, o: Partial<Item> = {}): Item => ({
    ...base,
    id,
    name: `i${id}`,
    goldTotal: 300,
    ...o,
  });
  const catalog = [
    mk(3020, { kind: 'boots', goldTotal: 900, from: [1001] }),
    mk(1001, { kind: 'boots' }),
    mk(3172, { kind: 'boots', goldTotal: 1100, from: [3020], purchasable: false }), // misión de ADC
    mk(3175, { kind: 'boots', goldTotal: 900, from: [3020] }), // comprable pero gratis
    mk(3865, { kind: 'starter' }),
    mk(3866, { kind: 'starter', from: [3865], purchasable: false }),
    mk(3089, { kind: 'legendary', goldTotal: 3500, from: [1058, 1026] }), // compra normal: NO es mejora
    mk(1058, { kind: 'component', goldTotal: 1200 }),
    mk(1026, { kind: 'component', goldTotal: 850 }),
    mk(323089, { goldTotal: 3900, from: [3089], purchasable: false }), // Ornn: se ignora acá
  ];

  it('lista solo mejoras automáticas (no compras normales ni mejoras de Ornn)', () => {
    const pairs = autoUpgrades(catalog).map((p) => `${p.from.id}→${p.to.id}:${p.reason}`);
    expect(pairs).toEqual([
      '3020→3172:no comprable',
      '3020→3175:sin costo extra',
      '3865→3866:no comprable',
    ]);
  });

  it('formatea con nombres y motivo', () => {
    const txt = formatUpgrades('16.23.1', autoUpgrades(catalog));
    expect(txt).toContain('Mejoras automáticas — parche 16.23.1 (3)');
    expect(txt).toContain('[3020] i3020 (boots, 900g) → [3172] i3172 (boots, 1100g, no comprable');
  });
});
