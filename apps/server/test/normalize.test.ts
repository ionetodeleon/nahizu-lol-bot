import { describe, expect, it } from 'vitest';
import { createItemIndex } from '@lolcoach/shared';
import {
  extractPassives,
  normalizeChampions,
  normalizeItems,
  normalizeRunes,
  normalizeSpells,
  stripHtml,
} from '../src/ddragon/normalize';
import { championJson, itemJson, runesJson, summonerJson } from './fixtures/ddragon';

const V = '15.1.1';
const items = normalizeItems(itemJson, V);
const byId = (id: number) => items.find((i) => i.id === id);

describe('normalizeItems', () => {
  it('el catálogo incluye TODOS los ítems, marcando cuáles son comprables en la Grieta (mapa 11, purchasable, no ocultos, en tienda, id < 10000)', () => {
    const buyable = items.filter((i) => i.purchasable).map((i) => i.id);
    expect(buyable).toEqual(expect.arrayContaining([1001, 3006, 3153, 1055, 3340]));
    for (const excluded of [3070, 9001, 9002, 9003, 322065, 663039]) {
      expect(buyable).not.toContain(excluded);
      expect(byId(excluded), `el ${excluded} tiene que existir (con nombre e ícono)`).toBeDefined();
      expect(byId(excluded)?.purchasable).toBe(false);
    }
    expect(byId(322065)?.name).toBe('Canto de Guerra (Ornn)');
  });

  it('clasifica botas, componentes, legendarios, iniciales, consumibles y trinkets', () => {
    expect(byId(1001)?.kind).toBe('boots');
    expect(byId(3006)?.kind).toBe('boots');
    expect(byId(1042)?.kind).toBe('component');
    expect(byId(3153)?.kind).toBe('legendary');
    expect(byId(1055)?.kind).toBe('starter');
    expect(byId(2003)?.kind).toBe('consumable');
    expect(byId(3340)?.kind).toBe('trinket');
  });

  it('la Espada Larga (tag Lane, con into) es componente; Doran/Guardián/Sello son iniciales', () => {
    expect(byId(1036)?.kind).toBe('component');
    expect(byId(2051)?.kind).toBe('starter');
    expect(byId(1082)?.kind).toBe('starter'); // override (tiene into)
  });

  it('overrides: botas sin tag Boots', () => {
    expect(byId(3172)?.kind).toBe('boots');
  });

  it('conserva las recetas completas (`from`/`into`, también hacia ítems no comprables) y reclasifica al componente sin destino comprable', () => {
    const rod = byId(1058);
    expect(rod?.into).toEqual([9002]); // la receta se conserva: así se detectan las mejoras automáticas
    expect(rod?.kind).toBe('legendary'); // pero ya no es componente de nada que se pueda comprar (1400 de oro ≥ umbral)
  });

  it('guarda el árbol from/into como ids numéricos', () => {
    expect(byId(3153)?.from).toEqual([1042, 1036]);
    expect(byId(1042)?.into).toEqual([3006, 3153]);
  });

  it('limpia HTML de la descripción y arma el ícono con la versión', () => {
    const d = byId(3153)?.description ?? '';
    expect(d).not.toMatch(/[<>]/);
    expect(d).toContain('40 de daño');
    expect(byId(3153)?.icon).toBe(`https://ddragon.leagueoflegends.com/cdn/${V}/img/item/x.png`);
  });

  it('propaga requiredChampion', () => {
    expect(byId(3041)?.requiredChampion).toBe('Viktor');
  });
});

describe('pasivas', () => {
  it('extrae los nombres de <passive> sin repetir y sin HTML', () => {
    expect(
      extractPassives(
        '<mainText><passive>Hendidura</passive><br><passive> Niebla </passive> <passive>Hendidura</passive></mainText>',
      ),
    ).toEqual(['Hendidura', 'Niebla']);
    expect(extractPassives('sin pasivas')).toEqual([]);
  });
  it('quedan en el ítem normalizado', () => {
    expect(byId(3153)?.passives).toEqual(['Niebla']);
    expect(byId(1001)?.passives).toEqual([]);
  });
});

describe('índice de ítems', () => {
  it('devuelve los componentes recursivos de un ítem', () => {
    const idx = createItemIndex(items);
    expect(
      idx
        .allComponents(3153)
        .map((i) => i.id)
        .sort(),
    ).toEqual([1036, 1042]);
    expect(
      idx
        .allComponents(3006)
        .map((i) => i.id)
        .sort(),
    ).toEqual([1001, 1042]);
    expect(idx.allComponents(99999)).toEqual([]);
  });
});

describe('otros normalizadores', () => {
  it('campeones: key numérica, ícono y orden', () => {
    const champs = normalizeChampions(championJson, V);
    expect(champs.map((c) => c.key)).toEqual([62, 777]);
    expect(champs[1]?.name).toBe('Yone');
    expect(champs[0]?.icon).toContain('/img/champion/MonkeyKing.png');
  });

  it('runas: slots por árbol, íconos sin versión y HTML limpio', () => {
    const [tree] = normalizeRunes(runesJson);
    expect(tree?.slots).toHaveLength(2);
    expect(tree?.slots[0]?.[0]?.shortDesc).toBe('Daño adaptable');
    expect(tree?.icon).toBe(
      'https://ddragon.leagueoflegends.com/cdn/img/perk-images/Styles/7200_Domination.png',
    );
  });

  it('hechizos: key y cooldown numéricos', () => {
    const [flash] = normalizeSpells(summonerJson, V);
    expect(flash).toMatchObject({ key: 4, cooldown: 300, name: 'Destello' });
    expect(flash?.description).toBe('Teletransporta tu campeón.');
  });

  it('stripHtml colapsa espacios', () => {
    expect(stripHtml('<b>a</b>  <br/> b&nbsp;c')).toBe('a b c');
  });
});
