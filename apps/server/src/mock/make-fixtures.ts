/**
 * Genera los fixtures SINTÉTICOS (en el mismo formato crudo que la LCU y la Live API) de los dos escenarios incluidos.
 * Uso: `pnpm fixtures:build`. Los fixtures reales se graban con `pnpm record`.
 *
 * Son sintéticos: el inventario solo suma compras (sin reglas de receta exactas) y los nombres son ficticios.
 */
import fs from 'node:fs';
import path from 'node:path';
import { findRepoRoot } from '../config';

type Team = 'ORDER' | 'CHAOS';
interface Champ {
  key: number;
  raw: string;
  name: string;
}
interface Plan {
  riotId: string;
  champ: Champ;
  team: Team;
  position: 'TOP' | 'JUNGLE' | 'MIDDLE' | 'BOTTOM' | 'UTILITY';
  /** [minuto, ítems a agregar, ítems a quitar] */
  buys: Array<[number, number[], number[]?]>;
  spells: [string, string];
}

const ITEMS: Record<number, [string, number]> = {
  1001: ['Botas', 300],
  1011: ['Cinturón de Gigante', 900],
  1018: ['Capa de Agilidad', 600],
  1026: ['Varita Explosiva', 850],
  1029: ['Armadura de Tela', 300],
  1031: ['Cota de Malla', 800],
  1036: ['Espada Larga', 350],
  1037: ['Picacha', 875],
  1038: ['Espadón', 1300],
  1052: ['Libro Amplificador', 400],
  1055: ['Espada de Doran', 450],
  1056: ['Sortija de Doran', 400],
  1058: ['Vara Innecesariamente Grande', 1200],
  1101: ['Cachorro de Rasgafuegos', 450],
  1102: ['Cría de Trotabrisas', 450],
  2003: ['Poción de Vida', 50],
  3006: ['Grebas del Berserker', 1100],
  3020: ['Botas del Hechicero', 1100],
  3031: ['Filo del Infinito', 3500],
  3036: ['Recuerdos de Lord Dominik', 3300],
  3047: ['Punteras de Acero Revestidas', 1200],
  3068: ['Égida de Fuego Solar', 2800],
  3071: ['Cuchilla Oscura', 3000],
  3075: ['Cota de Espinas', 2450],
  3089: ['Sombrero Mortífero de Rabadon', 3500],
  3116: ['Cetro de Cristal de Rylai', 2600],
  3134: ['Puñal Serrado', 1000],
  3143: ['Presagio de Randuin', 2700],
  3158: ['Botas Jonias de la Lucidez', 900],
  3340: ['Centinela Invisible', 0],
  3504: ['Pebetero Ardiente', 2200],
  3865: ['Mapamundi', 400],
  3877: ['Canción de Sangre', 400],
  6333: ['Danza de la Muerte', 3300],
  6653: ['El Tormento de Liandry', 3000],
  6655: ['Eco de Luden', 2750],
  6692: ['Eclipse', 2900],
};

const C = {
  yone: { key: 777, raw: 'Yone', name: 'Yone' },
  ornn: { key: 516, raw: 'Ornn', name: 'Ornn' },
  leesin: { key: 64, raw: 'LeeSin', name: 'Lee Sin' },
  jinx: { key: 222, raw: 'Jinx', name: 'Jinx' },
  leona: { key: 89, raw: 'Leona', name: 'Leona' },
  karma: { key: 43, raw: 'Karma', name: 'Karma' },
  evelynn: { key: 28, raw: 'Evelynn', name: 'Evelynn' },
  syndra: { key: 134, raw: 'Syndra', name: 'Syndra' },
  veigar: { key: 45, raw: 'Veigar', name: 'Veigar' },
  lux: { key: 99, raw: 'Lux', name: 'Lux' },
  darius: { key: 122, raw: 'Darius', name: 'Darius' },
  sejuani: { key: 113, raw: 'Sejuani', name: 'Sejuani' },
  zed: { key: 238, raw: 'Zed', name: 'Zed' },
  caitlyn: { key: 51, raw: 'Caitlyn', name: 'Caitlyn' },
  alistar: { key: 12, raw: 'Alistar', name: 'Alistar' },
} satisfies Record<string, Champ>;

const ME = 'Mock#LAS';
const allies = (): Plan[] => [
  {
    riotId: 'Aliado 1#LAS',
    champ: C.ornn,
    team: 'ORDER',
    position: 'TOP',
    spells: ['Destello', 'Teletransporte'],
    buys: [
      [0, [1055, 2003, 3340]],
      [8, [1001]],
      [12, [3047], [1001]],
      [16, [3068]],
    ],
  },
  {
    riotId: 'Aliado 2#LAS',
    champ: C.leesin,
    team: 'ORDER',
    position: 'JUNGLE',
    spells: ['Destello', 'Aplastar'],
    buys: [
      [0, [1102, 2003, 3340]],
      [9, [3047]],
      [14, [3071]],
    ],
  },
  {
    riotId: ME,
    champ: C.yone,
    team: 'ORDER',
    position: 'MIDDLE',
    spells: ['Destello', 'Prender'],
    buys: [
      [0, [1055, 2003, 3340]],
      [5, [1018, 1037, 1029], [2003]],
      [7, [1001]],
      [9, [3006], [1001]],
      [11, [1038]],
      [12, [3031], [1038, 1037, 1018]],
      [15, [3036]],
      [17, [1031]],
    ],
  },
  {
    riotId: 'Aliado 4#LAS',
    champ: C.jinx,
    team: 'ORDER',
    position: 'BOTTOM',
    spells: ['Destello', 'Curar'],
    buys: [
      [0, [1055, 2003, 3340]],
      [8, [1018]],
      [10, [3006]],
      [15, [3031]],
    ],
  },
  {
    riotId: 'Aliado 5#LAS',
    champ: C.leona,
    team: 'ORDER',
    position: 'UTILITY',
    spells: ['Destello', 'Extenuar'],
    buys: [
      [0, [3865, 3340]],
      [7, [3047]],
      [14, [3143]],
    ],
  },
];

const APTEAM = (): Plan[] => [
  {
    riotId: 'Rival 1#LAS',
    champ: C.karma,
    team: 'CHAOS',
    position: 'TOP',
    spells: ['Destello', 'Teletransporte'],
    buys: [
      [0, [1056, 2003, 3340]],
      [8, [1001]],
      [10, [3020], [1001]],
      [14, [3116]],
    ],
  },
  {
    riotId: 'Rival 2#LAS',
    champ: C.evelynn,
    team: 'CHAOS',
    position: 'JUNGLE',
    spells: ['Destello', 'Aplastar'],
    buys: [
      [0, [1101, 2003, 3340]],
      [8, [1052]],
      [11, [3020]],
      [14, [6653]],
    ],
  },
  {
    riotId: 'Rival 3#LAS',
    champ: C.syndra,
    team: 'CHAOS',
    position: 'MIDDLE',
    spells: ['Destello', 'Prender'],
    buys: [
      [0, [1056, 2003, 3340]],
      [6, [1052, 1001]],
      [10, [1026], [2003]],
      [12, [3020], [1001]],
      [15, [6655]],
      [18, [3089]],
    ],
  },
  {
    riotId: 'Rival 4#LAS',
    champ: C.veigar,
    team: 'CHAOS',
    position: 'BOTTOM',
    spells: ['Destello', 'Curar'],
    buys: [
      [0, [1056, 2003, 3340]],
      [7, [1058]],
      [9, [3020]],
      [13, [3089]],
    ],
  },
  {
    riotId: 'Rival 5#LAS',
    champ: C.lux,
    team: 'CHAOS',
    position: 'UTILITY',
    spells: ['Destello', 'Extenuar'],
    buys: [
      [0, [3865, 3340]],
      [6, [3158]],
      [14, [3504]],
    ],
  },
];

const ADTEAM = (): Plan[] => [
  {
    riotId: 'Rival 1#LAS',
    champ: C.darius,
    team: 'CHAOS',
    position: 'TOP',
    spells: ['Destello', 'Teletransporte'],
    buys: [
      [0, [1055, 2003, 3340]],
      [7, [1001]],
      [9, [3047], [1001]],
      [13, [3071]],
      [17, [6333]],
    ],
  },
  {
    riotId: 'Rival 2#LAS',
    champ: C.sejuani,
    team: 'CHAOS',
    position: 'JUNGLE',
    spells: ['Destello', 'Aplastar'],
    buys: [
      [0, [1102, 2003, 3340]],
      [10, [3047]],
      [12, [3068]],
      [16, [3075]],
    ],
  },
  {
    riotId: 'Rival 3#LAS',
    champ: C.zed,
    team: 'CHAOS',
    position: 'MIDDLE',
    spells: ['Destello', 'Prender'],
    buys: [
      [0, [1055, 2003, 3340]],
      [6, [1037]],
      [8, [3158]],
      [12, [3134]],
      [16, [6692]],
    ],
  },
  {
    riotId: 'Rival 4#LAS',
    champ: C.caitlyn,
    team: 'CHAOS',
    position: 'BOTTOM',
    spells: ['Destello', 'Curar'],
    buys: [
      [0, [1055, 2003, 3340]],
      [8, [1018]],
      [10, [3006]],
      [14, [3031]],
    ],
  },
  {
    riotId: 'Rival 5#LAS',
    champ: C.alistar,
    team: 'CHAOS',
    position: 'UTILITY',
    spells: ['Destello', 'Extenuar'],
    buys: [
      [0, [3877, 3340]],
      [7, [3047]],
      [14, [3143]],
    ],
  },
];

const MINUTES = 18;
const FRAME_MS = 2000; // 1 frame por minuto de partida, cada 2 s reales

function inventoryAt(plan: Plan, minute: number): number[] {
  const inv: number[] = [];
  for (const [m, add, remove = []] of plan.buys) {
    if (m > minute) break;
    for (const r of remove) {
      const i = inv.indexOf(r);
      if (i >= 0) inv.splice(i, 1);
    }
    inv.push(...add);
  }
  const slots = inv.filter((id) => id !== 3340);
  if (slots.length > 6) throw new Error(`${plan.riotId}: más de 6 ítems en el minuto ${minute}`);
  return inv;
}

/** Oro actual del jugador activo: ingreso acumulado − gasto neto (precio nuevo − componentes devueltos). */
function goldAt(plan: Plan, minute: number): number {
  const income = 500 + 400 * minute + 12.5 * minute * (minute + 1);
  let spent = 0;
  for (const [m, add, remove = []] of plan.buys) {
    if (m > minute) break;
    spent +=
      add.reduce((a, id) => a + (ITEMS[id]?.[1] ?? 0), 0) -
      remove.reduce((a, id) => a + (ITEMS[id]?.[1] ?? 0), 0);
  }
  return Math.max(0, Math.round(income - spent));
}

const level = (m: number) => Math.min(18, 1 + Math.floor(m * 0.9));
const ME_KDA: Array<[number, number, number, number]> = [
  [0, 0, 0, 0],
  [6, 1, 0, 1],
  [9, 1, 1, 1],
  [13, 3, 1, 2],
  [16, 5, 2, 3],
];
const meKda = (m: number) =>
  ME_KDA.filter(([t]) => t <= m)
    .at(-1)!
    .slice(1) as [number, number, number];
const ME_DEAD_MINUTES = new Set([9]);

function rawPlayer(p: Plan, minute: number) {
  const isMe = p.riotId === ME;
  const [k, d, a] = isMe
    ? meKda(minute)
    : [Math.floor(minute / 6), Math.floor(minute / 9), Math.floor(minute / 5)];
  const inv = inventoryAt(p, minute);
  const [gameName] = p.riotId.split('#');
  return {
    championName: p.champ.name,
    isBot: false,
    isDead: isMe && ME_DEAD_MINUTES.has(minute),
    items: inv.map((id, slot) => ({
      canUse: false,
      consumable: id === 2003,
      count: 1,
      displayName: ITEMS[id]?.[0] ?? String(id),
      itemID: id,
      price: ITEMS[id]?.[1] ?? 0,
      rawDescription: '',
      rawDisplayName: '',
      slot: slot === inv.length - 1 && id === 3340 ? 6 : slot,
    })),
    level: level(minute),
    position: p.position,
    rawChampionName: `game_character_displayname_${p.champ.raw}`,
    respawnTimer: 0,
    riotId: p.riotId,
    riotIdGameName: gameName,
    riotIdTagLine: 'LAS',
    scores: { assists: a, creepScore: 7 * minute, deaths: d, kills: k, wardScore: minute },
    summonerName: gameName,
    summonerSpells: {
      summonerSpellOne: { displayName: p.spells[0], rawDescription: '', rawDisplayName: '' },
      summonerSpellTwo: { displayName: p.spells[1], rawDescription: '', rawDisplayName: '' },
    },
    team: p.team,
  };
}

function allGameData(plans: Plan[], minute: number) {
  const me = plans.find((p) => p.riotId === ME)!;
  return {
    activePlayer: {
      abilities: {},
      championStats: {
        abilityPower: 0,
        armor: 40 + 3 * minute,
        attackDamage: 70 + 4 * minute,
        magicResist: 32 + 1.3 * minute,
        maxHealth: 600 + 90 * minute,
        currentHealth: 600 + 90 * minute,
      },
      currentGold: goldAt(me, minute),
      fullRunes: {
        generalRunes: [8010, 9111, 9104, 8299, 8304, 8347].map((id) => ({ id })),
        keystone: { id: 8010 },
        primaryRuneTree: { id: 8000 },
        secondaryRuneTree: { id: 8300 },
        statRunes: [5005, 5008, 5001].map((id) => ({ id })),
      },
      level: level(minute),
      riotId: ME,
      riotIdGameName: 'Mock',
      riotIdTagLine: 'LAS',
      summonerName: 'Mock',
    },
    allPlayers: plans.map((p) => rawPlayer(p, minute)),
    events: {
      Events: [
        { EventID: 0, EventName: 'GameStart', EventTime: 0.05 },
        { EventID: 1, EventName: 'MinionsSpawning', EventTime: 65.0 },
      ],
    },
    gameData: {
      gameMode: 'CLASSIC',
      gameTime: minute * 60 + 15,
      mapName: 'Map11',
      mapNumber: 11,
      mapTerrain: 'Default',
    },
  };
}

const lcuPlayer = (cell: number, champ: number, intent: number, pos: string) => ({
  cellId: cell,
  championId: champ,
  championPickIntent: intent,
  assignedPosition: pos,
  summonerId: 1000 + cell,
  puuid: `fake-${cell}`,
  selectedSkinId: 0,
});

function champSelect(name: string, enemies: Plan[]) {
  const pos = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'];
  const mine = [C.ornn, C.leesin, C.yone, C.jinx, C.leona];
  const foes = enemies.map((e) => e.champ);
  const frame = (
    atMs: number,
    phase: string,
    myPicks: Array<number | 0>,
    myIntent: number,
    foePicks: number[],
    lockedMe: boolean,
  ) => ({
    atMs,
    session: {
      localPlayerCellId: 2,
      timer: { phase, adjustedTimeLeftInPhase: 20000, totalTimeInPhase: 30000 },
      myTeam: mine.map((_, i) =>
        lcuPlayer(
          i,
          i === 2 ? (lockedMe ? C.yone.key : 0) : (myPicks[i] ?? 0),
          i === 2 ? myIntent : (myPicks[i] ?? 0),
          pos[i]!,
        ),
      ),
      theirTeam: foes.map((_, i) => lcuPlayer(5 + i, foePicks[i] ?? 0, 0, pos[i]!)),
      actions: [
        mine.map((c, i) => ({
          actorCellId: i,
          championId: i === 2 ? (lockedMe || myIntent ? C.yone.key : 0) : (myPicks[i] ?? 0),
          completed: i === 2 ? lockedMe : (myPicks[i] ?? 0) > 0,
          type: 'pick',
          isAllyAction: true,
          id: i,
        })),
        foes.map((c, i) => ({
          actorCellId: 5 + i,
          championId: foePicks[i] ?? 0,
          completed: (foePicks[i] ?? 0) > 0,
          type: 'pick',
          isAllyAction: false,
          id: 5 + i,
        })),
      ],
      bans: { myTeamBans: [157], theirTeamBans: [11] },
    },
  });
  const allyKeys = mine.map((c) => c.key);
  const foeKeys = foes.map((c) => c.key);
  return {
    name,
    description:
      'Champ select sintético (Yone mid). Formato crudo de la LCU; la app los normaliza igual que a los reales.',
    frames: [
      frame(0, 'PLANNING', [0, 0, 0, 0, 0], 0, [], false),
      frame(1500, 'BAN_PICK', [allyKeys[0]!, 0, 0, 0, 0], 0, [], false),
      frame(
        3000,
        'BAN_PICK',
        [allyKeys[0]!, allyKeys[1]!, 0, 0, 0],
        C.yone.key,
        [foeKeys[0]!],
        false,
      ),
      frame(
        4500,
        'BAN_PICK',
        allyKeys.map((k, i) => (i === 2 ? 0 : k)),
        C.yone.key,
        foeKeys.slice(0, 3),
        true,
      ),
      frame(6000, 'FINALIZATION', allyKeys, C.yone.key, foeKeys, true),
    ],
  };
}

function build(name: string, enemies: Plan[], description: string) {
  const plans = [...allies(), ...enemies];
  return {
    live: {
      name,
      description,
      frames: Array.from({ length: MINUTES + 1 }, (_, m) => ({
        atMs: m * FRAME_MS,
        allgamedata: allGameData(plans, m),
      })),
    },
    champselect: champSelect(name, enemies),
  };
}

const root = findRepoRoot();
const out = (sub: string, name: string, data: unknown) => {
  const dir = path.join(root, 'fixtures', sub);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(data, null, 1) + '\n');
};

for (const [name, enemies, description] of [
  [
    'yone-mid-vs-ap',
    APTEAM(),
    'SINTÉTICO. Yone mid contra composición con mucho AP (Karma, Evelynn, Syndra, Veigar, Lux).',
  ],
  [
    'yone-mid-vs-ad-tank',
    ADTEAM(),
    'SINTÉTICO. Yone mid contra composición AD/tanque (Darius, Sejuani, Zed, Caitlyn, Alistar).',
  ],
] as const) {
  const built = build(name, enemies, description);
  out('livegame', name, built.live);
  out('champselect', name, built.champselect);
}
process.stdout.write('Fixtures generados en fixtures/{champselect,livegame}\n');
