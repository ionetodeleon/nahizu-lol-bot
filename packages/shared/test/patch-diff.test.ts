import { describe, expect, it } from 'vitest';
import { diffChampions, diffItems, diffRunes, personalize, winrateImpact } from '../src';

const champs = (stats: Record<string, number>, extra: Record<string, unknown> = {}) => ({
  data: { Samira: { key: '360', name: 'Samira', stats }, ...extra },
});
const items = (gold: number, description: string, stats: Record<string, number> = {}) => ({
  data: {
    '3031': {
      name: 'Filo del Infinito',
      description,
      gold: { total: gold, purchasable: true },
      stats,
    },
  },
});

describe('resumen del parche: diff', () => {
  it('campeones: estadísticas base con su nombre en español, antes → ahora; los iguales no aparecen', () => {
    const d = diffChampions(
      champs({ hp: 570, armor: 26, attackrange: 500 }),
      champs({ hp: 580, armor: 26, attackrange: 500, movespeed: 325 }),
    );
    expect(d).toEqual([
      {
        kind: 'champion',
        id: 360,
        name: 'Samira',
        lines: ['Vida base: 570 → 580', 'Velocidad de movimiento: nuevo (325)'],
      },
    ]);
    expect(diffChampions(champs({ hp: 570 }), champs({ hp: 570 }))).toEqual([]);
    const nuevo = diffChampions({ data: {} }, champs({ hp: 1 }));
    expect(nuevo[0]!.lines).toEqual(['Campeón nuevo']);
  });

  it('ítems: precio y estadísticas; si solo cambia la descripción, la muestra; si cambia todo, avisa', () => {
    const a = items(3400, 'Daño de crítico', { FlatPhysicalDamageMod: 65 });
    expect(
      diffItems(a, items(3300, 'Daño de crítico', { FlatPhysicalDamageMod: 60 }))[0]!.lines,
    ).toEqual(['Precio: 3.400 → 3.300', 'Daño de ataque: 65 → 60']);
    expect(
      diffItems(a, items(3400, 'Ahora <b>más</b> daño', { FlatPhysicalDamageMod: 65 }))[0]!.lines,
    ).toEqual(['La descripción cambió: «Ahora más daño»']);
    expect(diffItems(a, items(3300, 'otra', { FlatPhysicalDamageMod: 65 }))[0]!.lines).toEqual([
      'Precio: 3.400 → 3.300',
      'La descripción también cambió',
    ]);
    expect(diffItems(a, a)).toEqual([]);
  });

  it('runas: cambio de descripción', () => {
    const tree = (txt: string) => [
      { slots: [{ runes: [{ id: 8008, name: 'Ritmo Letal', longDesc: txt }] }] },
    ];
    expect(diffRunes(tree('uno'), tree('dos'))).toEqual([
      { kind: 'rune', id: 8008, name: 'Ritmo Letal', lines: ['La descripción cambió: «dos»'] },
    ]);
    expect(diffRunes(tree('uno'), tree('uno'))).toEqual([]);
  });

  it('personalizar: primero lo que te afecta (tu campeón, tu ítem, tu runa)', () => {
    const base = [
      { kind: 'champion' as const, id: 1, name: 'Annie', lines: ['x'] },
      { kind: 'champion' as const, id: 360, name: 'Samira', lines: ['x'] },
      { kind: 'item' as const, id: 3031, name: 'Filo', lines: ['x'] },
      { kind: 'rune' as const, id: 8008, name: 'Ritmo', lines: ['x'] },
    ];
    const out = personalize(base, {
      championIds: new Set([360]),
      itemIds: new Set([3031]),
      runeIds: new Set(),
    });
    expect(
      out
        .filter((c) => c.mine)
        .map((c) => c.name)
        .sort(),
    ).toEqual(['Filo', 'Samira']);
    expect(out[0]!.mine).toBe(true);
    expect(out.at(-1)!.mine).toBe(false);
  });

  it('impacto real: cambio de winrate solo con muestra en los dos parches; los tuyos primero', () => {
    const a = [
      { championId: 360, games: 100, wins: 51 },
      { championId: 1, games: 200, wins: 100 },
      { championId: 2, games: 5, wins: 1 }, // sin muestra
    ];
    const b = [
      { championId: 360, games: 120, wins: 59 }, // 51 % → 49,2 %
      { championId: 1, games: 210, wins: 126 }, // 50 % → 60 %
      { championId: 2, games: 100, wins: 50 },
    ];
    const out = winrateImpact(a, b, 30, (id) => `C${id}`, new Set([360]));
    expect(out.map((o) => o.championId)).toEqual([360, 1]);
    expect(out[0]).toMatchObject({ from: 51, to: 49.2, name: 'C360' });
  });
});
