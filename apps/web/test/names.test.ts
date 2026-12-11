import { describe, expect, it } from 'vitest';
import type { DdragonMaps } from '../lib/useDdragon';
import { championName, itemName, runeName, spellName, treeName } from '../lib/format';

const empty: DdragonMaps = {
  champions: new Map(),
  items: new Map(),
  trees: new Map(),
  runes: new Map(),
  spells: new Map(),
};
const loaded: DdragonMaps = {
  ...empty,
  champions: new Map([[81, { key: 81, name: 'Ezreal' } as never]]),
  items: new Map([[3031, { id: 3031, name: 'Filo del Infinito' } as never]]),
  runes: new Map([[8112, { id: 8112, name: 'Electrocutar' } as never]]),
  spells: new Map([[4, { key: 4, name: 'Destello' } as never]]),
  trees: new Map([[8100, { id: 8100, name: 'Dominación' } as never]]),
};

describe('nombres sin números', () => {
  it('con el catálogo conocido devuelve el nombre', () => {
    expect(championName(loaded, 81)).toBe('Ezreal');
    expect(itemName(loaded, 3031)).toBe('Filo del Infinito');
    expect(runeName(loaded, 8112)).toBe('Electrocutar');
    expect(spellName(loaded, 4)).toBe('Destello');
    expect(treeName(loaded, 8100)).toBe('Dominación');
  });
  it('con el catálogo vacío dice «Cargando…» (nunca #81)', () => {
    for (const s of [
      championName(empty, 81),
      itemName(empty, 3031),
      runeName(empty, 8112),
      spellName(empty, 4),
      treeName(empty, 8100),
    ])
      expect(s).toBe('Cargando…');
  });
  it('con el catálogo cargado y un id nuevo no muestra el número', () => {
    for (const s of [
      championName(loaded, 999),
      itemName(loaded, 99999),
      runeName(loaded, 1),
      spellName(loaded, 77),
      treeName(loaded, 1),
    ])
      expect(s).not.toMatch(/\d/);
  });
});
