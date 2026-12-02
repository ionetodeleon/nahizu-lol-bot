import type { Champion, Item, ItemKind, LivePlayer, LiveSnapshot } from '../../src';
import { createItemIndex } from '../../src';

/**
 * Catálogo de prueba. Tags y precios son los reales del parche 16.23.1 (del `item.json` del usuario);
 * las RECETAS (`from`) son sintéticas, solo para probar el árbol de componentes.
 */
function mk(
  id: number,
  name: string,
  kind: ItemKind,
  goldTotal: number,
  tags: string[],
  from: number[] = [],
  extra: Partial<Item> = {},
): Item {
  return {
    id,
    name,
    plaintext: '',
    description: '',
    tags,
    goldBase: 0,
    goldTotal,
    goldSell: 0,
    from,
    into: [],
    kind,
    purchasable: true,
    passives: [],
    stats: {},
    icon: `i${id}.png`,
    ...extra,
  };
}

export const ITEMS: Item[] = [
  // Componentes
  mk(1001, 'Botas', 'boots', 300, ['Boots']),
  mk(1018, 'Capa de Agilidad', 'component', 600, ['CriticalStrike']),
  mk(1026, 'Varita Explosiva', 'component', 850, ['SpellDamage']),
  mk(1028, 'Cristal de Rubí', 'component', 400, ['Health']),
  mk(1029, 'Armadura de Tela', 'component', 300, ['Armor']),
  mk(1031, 'Cota de Malla', 'component', 800, ['Armor'], [1029]),
  mk(1033, 'Manto Anulamagia', 'component', 400, ['SpellBlock']),
  mk(1036, 'Espada Larga', 'component', 350, ['Damage']),
  mk(1037, 'Picacha', 'component', 875, ['Damage']),
  mk(1038, 'Espadón', 'component', 1300, ['Damage']),
  mk(1052, 'Libro Amplificador', 'component', 400, ['SpellDamage']),
  mk(1057, 'Capa de Negatrones', 'component', 850, ['SpellBlock'], [1033]),
  mk(3077, 'Tiamat', 'component', 1200, ['Damage', 'OnHit'], [1036], { passives: ['Hender'] }),
  mk(1058, 'Vara Innecesariamente Grande', 'component', 1200, ['SpellDamage']),
  // Legendarios AD
  mk(
    3031,
    'Filo del Infinito',
    'legendary',
    3500,
    ['CriticalStrike', 'Damage'],
    [1038, 1037, 1018],
  ),
  mk(
    3071,
    'Cuchilla Oscura',
    'legendary',
    3000,
    [
      'Health',
      'Damage',
      'CooldownReduction',
      'OnHit',
      'NonbootsMovement',
      'ArmorPenetration',
      'AbilityHaste',
    ],
    [1037, 1028],
  ),
  mk(
    3036,
    'Recuerdos de Lord Dominik',
    'legendary',
    3300,
    ['Damage', 'CriticalStrike', 'ArmorPenetration'],
    [1037, 1018],
  ),
  mk(
    3033,
    'Recordatorio Mortal',
    'legendary',
    3000,
    ['Damage', 'CriticalStrike', 'ArmorPenetration'],
    [1037, 1018],
  ),
  mk(
    6333,
    'Danza de la Muerte',
    'legendary',
    3300,
    ['Armor', 'Damage', 'AbilityHaste'],
    [1036, 1031],
  ),
  mk(
    3156,
    'Fauces de Malmortius',
    'legendary',
    3100,
    ['SpellBlock', 'Damage', 'LifeSteal', 'SpellVamp', 'AbilityHaste'],
    [1036, 1033],
  ),
  mk(
    3139,
    'Cimitarra Mercurial',
    'legendary',
    3200,
    ['SpellBlock', 'Damage', 'LifeSteal', 'Active', 'NonbootsMovement', 'Tenacity'],
    [1036, 1033],
  ),
  mk(3026, 'Ángel Guardián', 'legendary', 3200, ['Armor', 'Damage'], [1036, 1031]),
  mk(
    3814,
    'Filo de la Noche',
    'legendary',
    3000,
    ['Health', 'Damage', 'ArmorPenetration'],
    [1036, 1028],
  ),
  mk(
    3053,
    'Guantelete de Sterak',
    'legendary',
    3200,
    ['Health', 'Damage', 'Tenacity'],
    [1036, 1028],
  ),
  mk(3153, 'Espada del Rey Arruinado', 'legendary', 3200, [
    'Damage',
    'AttackSpeed',
    'LifeSteal',
    'Slow',
    'OnHit',
  ]),
  mk(
    3074,
    'Hidra Voraz',
    'legendary',
    3300,
    ['Damage', 'LifeSteal', 'CooldownReduction', 'OnHit', 'AbilityHaste'],
    [3077],
    { passives: ['Hender'] },
  ),
  mk(
    3748,
    'Hidra Titánica',
    'legendary',
    3300,
    ['Health', 'HealthRegen', 'Damage', 'OnHit'],
    [3077, 1028],
    { passives: ['Hender'] },
  ),
  mk(
    6609,
    'Sierraespada Quimpunk',
    'legendary',
    3000,
    ['Health', 'Damage', 'CooldownReduction', 'AbilityHaste'],
    [1036, 1028],
  ),
  mk(6695, 'Colmillo de Serpiente', 'legendary', 2500, ['Damage', 'ArmorPenetration'], [1036]),
  // Legendarios tanque
  mk(3075, 'Cota de Espinas', 'legendary', 2450, ['Health', 'Armor'], [1031, 1028]),
  mk(
    3143,
    'Presagio de Randuin',
    'legendary',
    2700,
    ['Health', 'Armor', 'Active', 'Slow'],
    [1031, 1028],
  ),
  mk(
    3068,
    'Égida de Fuego Solar',
    'legendary',
    2800,
    ['Health', 'Armor', 'Aura', 'AbilityHaste'],
    [1031, 1028],
  ),
  mk(
    3065,
    'Apariencia Espiritual',
    'legendary',
    2700,
    ['Health', 'SpellBlock', 'HealthRegen'],
    [1057, 1028],
  ),
  mk(
    4401,
    'Fuerza de la Naturaleza',
    'legendary',
    2800,
    ['Health', 'SpellBlock', 'NonbootsMovement'],
    [1057],
  ),
  // Legendarios AP
  mk(3089, 'Sombrero Mortífero de Rabadon', 'legendary', 3500, ['SpellDamage'], [1058, 1052]),
  mk(
    3157,
    'Reloj de Arena de Zhonya',
    'legendary',
    3250,
    ['Armor', 'SpellDamage', 'Active'],
    [1052, 1029],
  ),
  mk(3102, 'Velo de la Banshee', 'legendary', 3000, ['SpellBlock', 'SpellDamage'], [1026, 1033]),
  mk(3135, 'Báculo del Vacío', 'legendary', 3000, ['MagicPenetration', 'SpellDamage'], [1026]),
  mk(
    3165,
    'Morellonomicón',
    'legendary',
    2850,
    ['Health', 'SpellDamage', 'CooldownReduction', 'AbilityHaste'],
    [1052, 1028],
    { passives: ['Aflicción'] },
  ),
  mk(6653, 'El Tormento de Liandry', 'legendary', 3000, ['Health', 'SpellDamage'], [1052, 1028]),
  mk(
    3041,
    'Robaalmas de Mejai',
    'legendary',
    1500,
    ['Health', 'SpellDamage', 'NonbootsMovement'],
    [1052],
  ),
  mk(9001, 'Ítem solo de Viktor', 'legendary', 2500, ['SpellDamage'], [1052], {
    requiredChampion: 'Viktor',
  }),
  // Soporte
  mk(3222, 'Bendición de Mikael', 'legendary', 2300, [
    'Health',
    'ManaRegen',
    'Active',
    'CooldownReduction',
    'Tenacity',
    'AbilityHaste',
  ]),
  mk(3504, 'Pebetero Ardiente', 'legendary', 2200, [
    'AttackSpeed',
    'SpellDamage',
    'ManaRegen',
    'NonbootsMovement',
  ]),
  // Botas
  mk(3047, 'Punteras de Acero Revestidas', 'boots', 1200, ['Armor', 'Boots'], [1001]),
  mk(3111, 'Botas de Mercurio', 'boots', 1250, ['Boots', 'SpellBlock', 'Tenacity'], [1001]),
  mk(3020, 'Botas del Hechicero', 'boots', 1100, ['Boots', 'MagicPenetration'], [1001]),
  mk(3006, 'Grebas del Berserker', 'boots', 1100, ['AttackSpeed', 'Boots'], [1001]),
  // Mejora gratuita de evento: cuesta lo mismo que sus botas base (no se compra)
  // Mejora de una misión de rol: existe y tiene nombre, pero NO se compra
  mk(3172, 'Grebas de Armacero', 'boots', 1100, ['AttackSpeed', 'Boots'], [3006], {
    purchasable: false,
  }),
  mk(3174, 'Blindadas de Avance', 'boots', 1200, ['Armor', 'Boots'], [3047], {
    passives: ['Resistencia Noxiana'],
  }),
  mk(3158, 'Botas Jonias de la Lucidez', 'boots', 900, ['Boots', 'CooldownReduction'], [1001]),
  // Consumible y trinket
  mk(2003, 'Poción de Vida', 'consumable', 50, ['Consumable']),
  mk(2055, 'Guardián de Control', 'consumable', 75, ['Consumable', 'Vision']),
  mk(3340, 'Centinela Invisible', 'trinket', 0, ['Trinket']),
];
export const INDEX = createItemIndex(ITEMS);

const champ = (
  id: string,
  key: number,
  tags: string[],
  attack: number,
  magic: number,
): Champion => ({
  id,
  key,
  name: id,
  title: '',
  tags,
  partype: '',
  info: { attack, defense: 5, magic, difficulty: 5 },
  icon: '',
});
export const CHAMPS: Record<string, Champion> = {
  Yone: champ('Yone', 777, ['Fighter', 'Assassin'], 8, 4),
  Syndra: champ('Syndra', 134, ['Mage', 'Support'], 2, 9),
  Ornn: champ('Ornn', 516, ['Tank', 'Fighter'], 6, 5),
  Janna: champ('Janna', 40, ['Support', 'Mage'], 3, 7),
  Viktor: champ('Viktor', 112, ['Mage'], 2, 10),
  Karma: champ('Karma', 43, ['Mage', 'Support'], 1, 9),
  Evelynn: champ('Evelynn', 28, ['Assassin', 'Mage'], 4, 7),
  Veigar: champ('Veigar', 45, ['Mage', 'Support'], 2, 10),
  Lux: champ('Lux', 99, ['Mage', 'Support'], 2, 9),
  Darius: champ('Darius', 122, ['Fighter', 'Tank'], 9, 1),
  Sejuani: champ('Sejuani', 113, ['Tank', 'Fighter'], 5, 6),
  Zed: champ('Zed', 238, ['Assassin'], 9, 1),
  Caitlyn: champ('Caitlyn', 51, ['Marksman'], 8, 2),
  Alistar: champ('Alistar', 12, ['Tank', 'Support'], 6, 5),
  Soraka: champ('Soraka', 16, ['Support', 'Mage'], 2, 7),
  Warwick: champ('Warwick', 19, ['Fighter', 'Tank'], 8, 2),
  Jinx: champ('Jinx', 222, ['Marksman'], 9, 2),
};
export const CHAMPION_MAP = new Map(Object.values(CHAMPS).map((c) => [c.key, c]));

export const player = (
  over: Partial<LivePlayer> & { champ?: Champion; ids?: number[] } = {},
): LivePlayer => {
  const { champ, ids = [], ...rest } = over;
  return {
    name: champ?.id ?? 'p',
    championId: champ?.key ?? null,
    championName: champ?.id ?? 'Champ',
    team: 'ORDER',
    level: 10,
    position: '',
    kills: 0,
    deaths: 0,
    assists: 0,
    creepScore: 0,
    isDead: false,
    items: ids.map((id, slot) => ({ id, slot, count: 1 })),
    spells: ['a', 'b'],
    isBot: false,
    isActive: false,
    ...rest,
  };
};

export interface SnapOpts {
  gold?: number;
  time?: number;
  mode?: string;
  map?: number;
}
export const snapshot = (
  me: LivePlayer,
  enemies: LivePlayer[],
  o: SnapOpts = {},
): LiveSnapshot => ({
  gameTime: o.time ?? 900,
  gameMode: o.mode ?? 'CLASSIC',
  mapNumber: o.map ?? 11,
  activePlayer: {
    name: me.name,
    level: me.level,
    currentGold: o.gold ?? 1000,
    runeIds: [],
    stats: {},
    abilityRanks: {},
  },
  players: [
    { ...me, isActive: true, team: 'ORDER' },
    ...enemies.map((e) => ({ ...e, team: 'CHAOS' as const, name: `E-${e.name}` })),
  ],
  events: [],
});
