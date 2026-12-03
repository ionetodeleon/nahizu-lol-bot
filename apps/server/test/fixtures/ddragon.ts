/** Mini Data Dragon con la misma forma que los JSON oficiales (es_MX). */

const item = (o: Record<string, unknown>) => ({
  description: '',
  plaintext: '',
  tags: [],
  maps: { '11': true, '12': true },
  stats: {},
  image: { full: 'x.png' },
  ...o,
});

export const itemJson = {
  data: {
    '1001': item({
      name: 'Botas',
      gold: { base: 300, purchasable: true, total: 300, sell: 210 },
      tags: ['Boots'],
      into: ['3006', '3020'],
    }),
    '3006': item({
      name: 'Grebas de berserker',
      from: ['1001', '1042'],
      gold: { base: 500, purchasable: true, total: 1100, sell: 770 },
      tags: ['Boots', 'AttackSpeed'],
    }),
    '3020': item({
      name: 'Botas de hechicero',
      from: ['1001'],
      gold: { base: 800, purchasable: true, total: 1100, sell: 770 },
      tags: ['Boots', 'MagicPenetration'],
    }),
    '1042': item({
      name: 'Daga',
      gold: { base: 300, purchasable: true, total: 300, sell: 210 },
      into: ['3006', '3153'],
      tags: ['AttackSpeed'],
    }),
    '1036': item({
      name: 'Espada larga',
      gold: { base: 350, purchasable: true, total: 350, sell: 245 },
      into: ['3153'],
      tags: ['Damage', 'Lane'],
    }),
    '3153': item({
      name: 'Hoja del rey arruinado',
      description:
        '<mainText><stats><attention>40</attention> de daño</stats><br><li>Pasiva: <passive>Niebla</passive></mainText>',
      from: ['1042', '1036'],
      gold: { base: 200, purchasable: true, total: 3200, sell: 2240 },
      tags: ['Damage', 'LifeSteal'],
      stats: { FlatPhysicalDamageMod: 40 },
    }),
    '1055': item({
      name: 'Escudo de Doran',
      gold: { base: 450, purchasable: true, total: 450, sell: 180 },
      tags: ['Lane', 'Health'],
    }),
    '2003': item({
      name: 'Poción de vida',
      gold: { base: 50, purchasable: true, total: 50, sell: 20 },
      consumed: true,
      tags: ['Consumable', 'HealthRegen'],
    }),
    '3340': item({
      name: 'Tótem de visión',
      gold: { base: 0, purchasable: true, total: 0, sell: 0 },
      tags: ['Trinket', 'Vision'],
    }),
    // Como en el item.json real:
    '2051': item({
      name: 'Cuerno del Guardián',
      gold: { base: 950, purchasable: true, total: 950, sell: 380 },
      tags: ['Health', 'Lane'],
    }),
    '1082': item({
      name: 'El Sello de la Oscuridad',
      gold: { base: 350, purchasable: true, total: 350, sell: 140 },
      tags: ['Lane', 'SpellDamage'],
      into: ['3041'],
    }),
    '3172': item({
      name: 'Grebas de Armacero',
      from: ['1001'],
      gold: { base: 800, purchasable: true, total: 1100, sell: 770 },
      tags: ['AttackSpeed'],
    }),
    // Mejora de Ornn e ítem de otro modo (id >= 10000): se descartan.
    '322065': item({
      name: 'Canto de Guerra (Ornn)',
      gold: { base: 400, purchasable: true, total: 2600, sell: 1800 },
    }),
    '663039': item({
      name: 'Juicio de Atma',
      gold: { base: 2500, purchasable: true, total: 2500, sell: 1750 },
      tags: ['Lane', 'Health'],
    }),
    // Excluidos:
    '3070': item({
      name: 'Solo ARAM',
      gold: { base: 1000, purchasable: true, total: 2000, sell: 1400 },
      maps: { '11': false, '12': true },
    }),
    '9001': item({
      name: 'Oculto',
      gold: { base: 1000, purchasable: true, total: 2500, sell: 1750 },
      hideFromAll: true,
    }),
    '9002': item({
      name: 'No comprable',
      gold: { base: 0, purchasable: false, total: 2500, sell: 1750 },
    }),
    '9003': item({
      name: 'Fuera de tienda',
      gold: { base: 100, purchasable: true, total: 2500, sell: 1750 },
      inStore: false,
    }),
    // Se construye solo en otro modo (into apunta a un ítem no comprable en la Grieta):
    '1058': item({
      name: 'Vara de gran poder',
      gold: { base: 850, purchasable: true, total: 1400, sell: 980 },
      into: ['9002'],
      tags: ['SpellDamage'],
    }),
    '3041': item({
      name: 'Ítem de Viktor',
      gold: { base: 650, purchasable: true, total: 3000, sell: 2100 },
      requiredChampion: 'Viktor',
      tags: ['SpellDamage'],
    }),
  },
};

export const championJson = {
  data: {
    Yone: {
      id: 'Yone',
      key: '777',
      name: 'Yone',
      title: 'el Imperecedero',
      tags: ['Fighter', 'Assassin'],
      partype: 'Energía',
      info: { attack: 8, defense: 4, magic: 4, difficulty: 8 },
      image: { full: 'Yone.png' },
    },
    MonkeyKing: {
      id: 'MonkeyKing',
      key: '62',
      name: 'Wukong',
      title: 'el Rey Mono',
      tags: ['Fighter', 'Tank'],
      partype: 'Maná',
      info: { attack: 8, defense: 5, magic: 2, difficulty: 3 },
      image: { full: 'MonkeyKing.png' },
    },
  },
};

export const runesJson = [
  {
    id: 8100,
    key: 'Domination',
    icon: 'perk-images/Styles/7200_Domination.png',
    name: 'Dominación',
    slots: [
      {
        runes: [
          {
            id: 8112,
            key: 'Electrocute',
            icon: 'perk-images/Styles/Domination/Electrocute/Electrocute.png',
            name: 'Electrocutar',
            shortDesc: 'Daño <b>adaptable</b>',
          },
        ],
      },
      {
        runes: [
          {
            id: 8126,
            key: 'CheapShot',
            icon: 'perk-images/a.png',
            name: 'Golpe bajo',
            shortDesc: '',
          },
        ],
      },
    ],
  },
];

export const summonerJson = {
  data: {
    SummonerFlash: {
      id: 'SummonerFlash',
      key: '4',
      name: 'Destello',
      description: 'Teletransporta <br>tu campeón.',
      cooldownBurn: '300',
      modes: ['CLASSIC', 'ARAM'],
      image: { full: 'SummonerFlash.png' },
    },
  },
};

export const rawFilesFor = (_locale: string) => ({
  champion: championJson,
  item: itemJson,
  runesReforged: runesJson,
  summoner: summonerJson,
});

/** `fetch` simulado que sirve la versión indicada y cuenta pedidos. */
export function fakeFetch(version = '15.1.1', opts: { fail?: boolean } = {}) {
  const calls: string[] = [];
  const impl = (async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    if (opts.fail) throw new Error('sin red');
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (url.endsWith('/api/versions.json')) return json([version, '15.0.1']);
    const m = /\/cdn\/[^/]+\/data\/([^/]+)\/(\w+)\.json$/.exec(url);
    if (m) return json((rawFilesFor(m[1] as string) as Record<string, unknown>)[m[2] as string]);
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
  return { fetch: impl, calls };
}
