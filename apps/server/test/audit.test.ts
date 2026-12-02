import type { Item } from '@lolcoach/shared';
import { describe, expect, it } from 'vitest';
import { auditItems } from '../src/ddragon/audit';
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
  passives: [],
  stats: {},
  icon: '',
};

describe('auditItems', () => {
  it('no marca nada en la fixture sana y cuenta por tipo', () => {
    const audit = auditItems(normalizeItems(itemJson, '15.1.1'));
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
