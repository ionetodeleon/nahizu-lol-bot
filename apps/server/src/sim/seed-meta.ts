import type { SrProfile, ThreatTag } from '@lolcoach/shared';
import type { ParticipantRow } from '../meta/extract';
import type { MetaStore } from '../meta/store';

/**
 * Meta SINTÉTICA para el simulador: da datos a "Builds (estándar)" y "High elo" para los campeones de los escenarios, sin recolectar nada.
 * Las cifras no son reales (sirven para ver la tarjeta, la comparación y las ranuras 4–6); con la meta real no se usa.
 */
interface Spec {
  championId: number;
  role: string;
  boots: number;
  runePages: string[];
  startItems: string;
  skill: string;
  profiles: Record<
    SrProfile,
    {
      n: number;
      /** Orden de compra de legendarios: la ranura k se elige entre las opciones de `slots[k]` según su peso. */
      core: [number, number, number];
      slots: Record<4 | 5 | 6, Array<[number, number]>>;
      wins: number;
    }
  >;
}

const SPECS: Spec[] = [
  {
    championId: 360, // Samira
    role: 'BOTTOM',
    boots: 3006,
    runePages: [
      '8000:8008,9111,9104,8014|8300:8304,8347|5005,5008,5011',
      '8000:8005,9111,9104,8014|8300:8304,8347|5005,5008,5011',
    ],
    startItems: '1055,2003',
    skill: 'Q>E>W',
    profiles: {
      standard: {
        n: 640,
        core: [3031, 6676, 6673],
        slots: {
          4: [
            [3036, 5],
            [3033, 3],
            [3026, 2],
          ],
          5: [
            [3033, 4],
            [3026, 3],
            [3156, 1],
          ],
          6: [
            [3026, 4],
            [3156, 3],
            [3139, 1],
          ],
        },
        wins: 0.53,
      },
      high_elo: {
        n: 210,
        core: [6673, 3031, 6676],
        slots: {
          4: [
            [3036, 4],
            [3026, 4],
          ],
          5: [
            [3033, 5],
            [3156, 2],
          ],
          6: [
            [3026, 3],
            [3139, 2],
          ],
        },
        wins: 0.5,
      },
    },
  },
  {
    championId: 777, // Yone
    role: 'MIDDLE',
    boots: 3006,
    runePages: ['8000:8008,9111,9104,8014|8100:8126,8105|5005,5008,5011'],
    startItems: '1055,2003',
    skill: 'Q>W>E',
    profiles: {
      standard: {
        n: 420,
        core: [3031, 3036, 3156],
        slots: {
          4: [
            [3033, 4],
            [3026, 3],
          ],
          5: [
            [3026, 4],
            [3156, 2],
          ],
          6: [[3156, 3]],
        },
        wins: 0.51,
      },
      high_elo: {
        n: 160,
        core: [3031, 3036, 3156],
        slots: { 4: [[3033, 3]], 5: [[3026, 3]], 6: [[3156, 2]] },
        wins: 0.5,
      },
    },
  },
];

const OPPONENTS = [222, 51, 202, 222, 51]; // Jinx, Caitlyn, Jhin…
const PARTNERS = [412, 12, 412, 111, 12]; // Thresh, Alistar, Nautilus…
const TAGS: ThreatTag[] = ['ad_heavy', 'ap_heavy', 'tanky', 'burst_assassins', 'heavy_cc'];
const SEED_VERSION = 'sim-seed-8';

/** Órdenes de subida de ejemplo (el primero es el más común). */
const SKILL_SEQS = [
  'QEWQQRQEQEREEWWRWW',
  'QEWQQRQEQEREEWWRWW',
  'QEWQQRQEQEREEWWRWW',
  'QWEQQRQWQWRWWEEREE',
];

/** Pesos → opción (determinístico: `i` recorre los pesos en orden). */
function pick(options: Array<[number, number]>, i: number): number {
  const total = options.reduce((a, [, w]) => a + w, 0);
  let r = i % total;
  for (const [id, w] of options) {
    if (r < w) return id;
    r -= w;
  }
  return options[0]![0];
}

export function seedSimMeta(store: MetaStore, patch: string): boolean {
  if (store.kvGet('sim_seed') === `${SEED_VERSION}:${patch}`) return false;
  let n = 0;
  for (const spec of SPECS)
    for (const profile of ['standard', 'high_elo'] as const) {
      const p = spec.profiles[profile];
      for (let i = 0; i < p.n; i++) {
        const order = [
          ...p.core,
          pick(p.slots[4], i),
          pick(p.slots[5], i + 1),
          pick(p.slots[6], i + 2),
        ];
        const row: ParticipantRow = {
          championId: spec.championId,
          role: spec.role,
          win: i % 100 < p.wins * 100,
          runePage: spec.runePages[i % spec.runePages.length]!,
          keystone: Number(spec.runePages[i % spec.runePages.length]!.split(':')[1]!.split(',')[0]),
          shards: '5005,5008,5011',
          spells: '4,7',
          boots: spec.boots,
          itemsFinal: [...new Set(order)],
          enemyTags: [TAGS[i % TAGS.length]!, TAGS[(i + 2) % TAGS.length]!],
          startItems: spec.startItems,
          first3: order.join('>'),
          skillOrder: spec.skill,
          skillStart: 'QEW',
          skillSeq: SKILL_SEQS[i % SKILL_SEQS.length]!,
          // Emparejamientos y sinergias de ejemplo (el coach de draft los lee de la misma tabla que la meta real).
          opponent: OPPONENTS[i % OPPONENTS.length]!,
          partner: PARTNERS[i % PARTNERS.length]!,
        };
        store.insertMatch(
          {
            matchId: `sim-${spec.championId}-${profile}-${n++}`,
            platform: 'la2',
            patch,
            queue: 420,
            duration: 1800,
            hasTimeline: true,
          },
          [row],
          { profiles: [profile] },
        );
      }
    }
  // Jungla: rutas de apertura de Lee Sin (para ver el minimapa en el simulador).
  const jg = (route: string, first: number, games: number, wins: number): void => {
    for (let i = 0; i < games; i++)
      store.insertMatch(
        {
          matchId: `sim-jg-${route}-${i}`,
          platform: 'la2',
          patch,
          queue: 420,
          duration: 1800,
          hasTimeline: true,
        },
        [
          {
            championId: 64,
            role: 'JUNGLE',
            win: i < wins,
            runePage: '8000:8010,9111,9104,8299|8200:8226,8210|5005,5008,5011',
            keystone: 8010,
            shards: '5005,5008,5011',
            spells: '4,11',
            boots: 3006,
            itemsFinal: [6692],
            enemyTags: [],
            startItems: '1102,2003',
            first3: '6692>3111>3071',
            skillOrder: 'Q>W>E',
            skillStart: 'QWE',
            skillSeq: 'EQWEEREQEQRQQWWRWW',
            jgRoute: route,
            jgFirst: first + (i % 2),
          },
        ],
        { profiles: ['standard'] },
      );
  };
  jg('blue:blue>gromp>wolves>raptors>red>krugs', 3, 48, 29);
  jg('blue:gromp>blue>red>krugs>scuttle_bot', 4, 36, 18);
  jg('red:red>krugs>raptors>blue>wolves>gromp', 3, 44, 26);
  // Aumentos de ARAM Caos y Arena (ids de prueba de `augments-sim.ts`): Samira tiene muestra; Lux (99) no, para probar la tier list general.
  // Se rehace desde cero (las partidas de prueba de aumentos se pueden regenerar al cambiar la tabla).
  store.database().exec("DELETE FROM meta_participants WHERE match_id LIKE 'sim-aug-%'");
  store.database().exec("DELETE FROM meta_matches WHERE match_id LIKE 'sim-aug-%'");
  const augmentSeed = (
    profile: 'mayhem' | 'arena',
    championId: number,
    games: number,
    table: Array<[number, number, number]>, // [id, peso, winrate]
    extra: Partial<ParticipantRow> = {},
  ): void => {
    for (let i = 0; i < games; i++) {
      // Un aumento por partida de prueba (así cada uno conserva su propio winrate); la frecuencia sigue su peso.
      const wsum = table.reduce((a, [, w]) => a + w, 0);
      let r = (i * 37) % Math.round(wsum * 100);
      let chosenRow = table[0]!;
      for (const row of table) {
        r -= Math.round(row[1] * 100);
        if (r < 0) {
          chosenRow = row;
          break;
        }
      }
      const augments = [chosenRow[0]];
      const wr = chosenRow[2];
      store.insertMatch(
        {
          matchId: `sim-aug-${profile}-${championId}-${i}`,
          platform: 'la2',
          patch,
          queue: profile === 'arena' ? 1700 : 2400,
          duration: 1200,
          hasTimeline: false,
        },
        [
          {
            championId,
            role: 'ALL',
            win: ((i * 13) % 100) / 100 < wr,
            runePage: '8000:8010,9111,9104,8299|8200:8226,8210|5005,5008,5011',
            keystone: 8010,
            shards: '5005,5008,5011',
            spells: '4,7',
            boots: 0,
            itemsFinal: profile === 'arena' ? [[3031, 3036, 3085][i % 3]!, 6672] : [],
            enemyTags: [],
            startItems: null,
            first3: null,
            skillOrder: null,
            skillStart: null,
            augments,
            ...(profile === 'arena' ? { partner: [412, 12, 117][i % 3]! } : {}),
            ...extra,
          },
        ],
        { profiles: [profile] },
      );
    }
  };
  const SIM_TABLE: Array<[number, number, number]> = [
    [9001, 0.7, 0.62],
    [9002, 0.6, 0.54],
    [9003, 0.5, 0.66],
    [9004, 0.8, 0.45],
    [9005, 0.4, 0.58],
    [9006, 0.5, 0.5],
    [9007, 0.3, 0.7],
    [9008, 0.6, 0.47],
  ];
  augmentSeed('arena', 360, 120, SIM_TABLE);
  augmentSeed('mayhem', 360, 120, SIM_TABLE.slice(0, 7));
  // Otro campeón con muy pocas partidas: el modo igual tiene tier list general.
  augmentSeed('arena', 222, 12, SIM_TABLE.slice(2));
  augmentSeed('mayhem', 222, 12, SIM_TABLE.slice(2));
  store.aggregateAll();
  store.kvSet('meta_label:standard', 'Builds (estándar) · Esmeralda+');
  store.kvSet('meta_label:high_elo', 'High elo · Maestro+ (la2, na1, kr)');
  // Referencia por liga (Platino: la liga de las partidas falsas del perfil): suficiente muestra para que reemplace a la aproximada.
  const bench: Array<[string, number, number, number, number, number, number]> = [
    // rol, partidas, K, D, A por partida, CS/min, visión/min
    ['bottom', 520, 6.8, 5.6, 7.4, 7.0, 0.55],
    ['utility', 360, 2.1, 5.9, 12.3, 1.2, 2.3],
    ['middle', 440, 7.0, 5.4, 6.8, 6.8, 0.6],
    ['top', 400, 6.2, 5.8, 6.0, 6.2, 0.55],
    ['jungle', 380, 6.5, 5.7, 8.4, 5.0, 0.85],
  ];
  for (const [role, games, k, d, a, csMin, visMin] of bench)
    for (let i = 0; i < games; i++)
      store.addBench('PLATINUM', role, {
        win: i % 2 === 0,
        kills: Math.round(k),
        deaths: Math.round(d),
        assists: Math.round(a),
        cs: Math.round(csMin * 30),
        vision: Math.round(visMin * 30),
        durationSec: 1800,
      });
  store.kvSet('sim_seed', `${SEED_VERSION}:${patch}`);
  return true;
}
