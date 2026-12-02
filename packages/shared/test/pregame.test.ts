import { describe, expect, it } from 'vitest';
import {
  FLASH_ID,
  arrangeSpells,
  buildItemSet,
  defaultRunePage,
  mergeItemSets,
  parseRunePageKey,
  repairRunePage,
  toRunePage,
  validateRunePage,
  type Champion,
  type RuneTree,
} from '../src';

const rune = (id: number) => ({ id, key: `r${id}`, name: `Runa ${id}`, shortDesc: '', icon: '' });
const tree = (id: number, name: string): RuneTree => ({
  id,
  key: name,
  name,
  icon: '',
  slots: [0, 1, 2, 3].map((row) => [1, 2, 3].map((n) => rune(id + row * 10 + n))),
});
const TREES = [
  tree(8000, 'Precisión'),
  tree(8100, 'Dominación'),
  tree(8200, 'Brujería'),
  tree(8300, 'Inspiración'),
  tree(8400, 'Valor'),
];
const champ = (tags: string[]): Champion => ({
  id: 'X',
  key: 1,
  name: 'X',
  title: '',
  tags,
  partype: '',
  info: { attack: 5, defense: 5, magic: 5, difficulty: 5 },
  icon: '',
});

// Precisión: clave 8001, filas 8011, 8021, 8031; secundaria Dominación filas 1 y 2: 8111, 8121
const GOOD = '8000:8001,8011,8021,8031|8100:8111,8121|5008,5008,5011';

describe('páginas de runas', () => {
  it('lee la clave de la meta y la convierte en una página válida', () => {
    const parsed = parseRunePageKey(GOOD)!;
    expect(parsed.primaryStyleId).toBe(8000);
    const page = toRunePage(parsed, 'Nahizu Sensei – X')!;
    expect(page.selectedPerkIds).toEqual([8001, 8011, 8021, 8031, 8111, 8121]);
    expect(validateRunePage(page, TREES)).toEqual([]);
  });

  it('claves rotas o incompletas no se leen', () => {
    expect(parseRunePageKey('basura')).toBeNull();
    expect(parseRunePageKey('8000:1,2,3|8100:4,5|0,0,0')).toBeNull();
    expect(
      toRunePage(parseRunePageKey('8000:8001,8011|8100:8111,8121|5008,5008,5011')!, 'n'),
    ).toBeNull();
  });

  it('el validador detecta cada problema', () => {
    const base = toRunePage(parseRunePageKey(GOOD)!, 'n')!;
    const bad = (over: Partial<typeof base>) => validateRunePage({ ...base, ...over }, TREES);
    expect(bad({ primaryStyleId: 1 }).join()).toMatch(/principal 1 no existe/);
    expect(bad({ subStyleId: 8000 }).join()).toMatch(/mismo que el principal/);
    expect(bad({ selectedPerkIds: [8001, 8011, 8021, 8001, 8111, 8121] }).join()).toMatch(
      /repetidas/,
    );
    expect(bad({ selectedPerkIds: [8011, 8011, 8021, 8031, 8111, 8121] }).length).toBeGreaterThan(
      0,
    ); // clave en fila equivocada
    expect(bad({ selectedPerkIds: [8001, 8011, 8021, 8031, 8111, 8112] }).join()).toMatch(
      /misma fila/,
    );
    expect(bad({ selectedPerkIds: [8001, 8011, 8021, 8031, 8101, 8121] }).join()).toMatch(
      /runa menor/,
    ); // la clave del secundario no vale
    expect(bad({ statShardIds: [5008, 5008, 9999] }).join()).toMatch(/fragmento 9999/);
  });

  it('página por defecto según la clase, siempre válida', () => {
    for (const tags of [['Marksman'], ['Mage'], ['Assassin'], ['Tank'], ['Support'], ['Fighter']]) {
      const p = defaultRunePage(champ(tags), TREES, 'n')!;
      expect(p, tags.join()).not.toBeNull();
      expect(validateRunePage(p, TREES)).toEqual([]);
    }
    expect(defaultRunePage(champ(['Marksman']), TREES, 'n')!.primaryStyleId).toBe(8000);
    expect(defaultRunePage(champ(['Mage']), TREES, 'n')!.primaryStyleId).toBe(8200);
  });

  it('reparación: una página válida queda igual; una inválida o ausente cae a la de por defecto', () => {
    const ok = toRunePage(parseRunePageKey(GOOD)!, 'n')!;
    expect(repairRunePage(ok, champ(['Marksman']), TREES, 'n')).toMatchObject({ repaired: false });
    const broken = { ...ok, statShardIds: [1, 2, 3] };
    const fixed = repairRunePage(broken, champ(['Marksman']), TREES, 'n')!;
    expect(fixed.repaired).toBe(true);
    expect(fixed.problems.length).toBeGreaterThan(0);
    expect(validateRunePage(fixed.page, TREES)).toEqual([]);
    expect(repairRunePage(null, champ(['Mage']), TREES, 'n')).toMatchObject({ repaired: true });
    expect(repairRunePage(null, champ(['Mage']), [], 'n')).toBeNull();
  });
});

describe('hechizos y la tecla de Destello', () => {
  const PRENDER = 14;
  it('Destello va en la tecla elegida y el otro hechizo en la restante', () => {
    expect(arrangeSpells([FLASH_ID, PRENDER], 'D')).toEqual({
      spell1Id: FLASH_ID,
      spell2Id: PRENDER,
    });
    expect(arrangeSpells([FLASH_ID, PRENDER], 'F')).toEqual({
      spell1Id: PRENDER,
      spell2Id: FLASH_ID,
    });
    expect(arrangeSpells([PRENDER, FLASH_ID], 'F')).toEqual({
      spell1Id: PRENDER,
      spell2Id: FLASH_ID,
    });
    expect(arrangeSpells([PRENDER, FLASH_ID], 'D')).toEqual({
      spell1Id: FLASH_ID,
      spell2Id: PRENDER,
    });
  });
  it('sin Destello se respeta el orden', () => {
    expect(arrangeSpells([6, 11], 'F')).toEqual({ spell1Id: 6, spell2Id: 11 });
  });
});

describe('item set', () => {
  const set = buildItemSet(777, 'Yone', [
    { name: 'Iniciales', itemIds: [1055, 2003] },
    { name: 'Core', itemIds: [3031, 3046, 3031] },
    { name: 'Vacío', itemIds: [] },
  ]);
  it('arma bloques sin vacíos ni repetidos', () => {
    expect(set.title).toBe('Nahizu Sensei – Yone');
    expect(set.blocks.map((b) => b.type)).toEqual(['Iniciales', 'Core']);
    expect(set.blocks[1]!.items.map((i) => i.id)).toEqual(['3031', '3046']);
    expect(set.associatedChampions).toEqual([777]);
  });
  it('mezcla sin tocar los sets del usuario y reemplaza el propio', () => {
    const mine = { uid: 'x', title: 'Mi set', blocks: [] };
    const old = { ...set, blocks: [] };
    const merged = mergeItemSets({ accountId: 5, itemSets: [mine, old] }, set) as {
      itemSets: Array<{ title: string; blocks: unknown[] }>;
      accountId: number;
    };
    expect(merged.accountId).toBe(5);
    expect(merged.itemSets.map((s) => s.title)).toEqual(['Mi set', 'Nahizu Sensei – Yone']);
    expect(merged.itemSets[1]!.blocks).toHaveLength(2);
    const fromNothing = mergeItemSets(null, set) as { itemSets: unknown[] };
    expect(fromNothing.itemSets).toHaveLength(1);
  });
});
