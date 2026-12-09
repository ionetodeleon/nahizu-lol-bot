import { describe, expect, it } from 'vitest';
import {
  absoluteLp,
  badges,
  championTable,
  csPerMin,
  lpSeries,
  paginate,
  parseMatchHistory,
  parseRankedStats,
  performanceScore,
  radar,
  roleDistribution,
  summarize,
  type ProfileMatch,
} from '../src';

const m = (o: Partial<ProfileMatch> = {}): ProfileMatch => ({
  gameId: 1,
  championId: 360,
  queueId: 420,
  role: 'bottom',
  win: true,
  kills: 8,
  deaths: 2,
  assists: 7,
  cs: 220,
  durationSec: 1800,
  items: [],
  createdAt: 1000,
  ...o,
});

describe('puntaje de desempeño (0–10)', () => {
  it('una gran partida puntúa alto y una mala, bajo; siempre entre 0 y 10', () => {
    const great = performanceScore(m({ kills: 14, deaths: 1, assists: 9, cs: 260 }));
    const bad = performanceScore(m({ kills: 1, deaths: 11, assists: 2, cs: 90, win: false }));
    expect(great).toBeGreaterThan(8);
    expect(bad).toBeLessThan(3);
    for (const s of [great, bad]) expect(s >= 0 && s <= 10).toBe(true);
  });
  it('ganar suma un punto con el mismo desempeño', () => {
    expect(performanceScore(m({ win: true })) - performanceScore(m({ win: false }))).toBeCloseTo(
      1,
      5,
    );
  });
  it('en soporte el farmeo no castiga', () => {
    const sup = (cs: number) => performanceScore(m({ role: 'utility', cs }));
    expect(sup(20)).toBe(sup(200));
  });
});

describe('insignias', () => {
  it('sin muertes, KDA alto, carry y gran farmeo', () => {
    const ids = badges(m({ kills: 12, deaths: 0, assists: 6, cs: 300 })).map((b) => b.id);
    expect(ids).toEqual(expect.arrayContaining(['perfect', 'kda', 'carry', 'farm']));
  });
  it('muchas muertes', () => {
    expect(badges(m({ deaths: 12, kills: 1, assists: 1 })).map((b) => b.id)).toContain('feeder');
  });
  it('visión en soporte', () => {
    expect(badges(m({ role: 'utility', vision: 90 })).map((b) => b.id)).toContain('vision');
  });
});

describe('resúmenes', () => {
  const list = [
    m({ gameId: 1, createdAt: 1, win: false, championId: 1 }),
    m({ gameId: 2, createdAt: 2, win: true, championId: 360 }),
    m({ gameId: 3, createdAt: 3, win: true, championId: 360 }),
    m({ gameId: 4, createdAt: 4, win: true, championId: 777, role: 'middle' }),
  ];
  it('winrate, KDA, CS/min y racha (la más reciente hacia atrás)', () => {
    const s = summarize(list);
    expect(s.games).toBe(4);
    expect(s.winrate).toBeCloseTo(0.75, 5);
    expect(s.streak).toBe(3);
    expect(s.csPerMin).toBeCloseTo(csPerMin(list[0]!), 5);
    expect(
      summarize([m({ createdAt: 1, win: true }), m({ createdAt: 2, win: false })]).streak,
    ).toBe(-1);
    expect(summarize([]).games).toBe(0);
  });
  it('tabla de campeones y roles ordenadas por partidas', () => {
    expect(championTable(list)[0]).toMatchObject({ championId: 360, games: 2, wins: 2 });
    expect(roleDistribution(list)[0]).toMatchObject({ role: 'bottom', games: 3 });
    expect(roleDistribution(list).reduce((a, r) => a + r.share, 0)).toBeCloseTo(1, 5);
  });
  it('radar de 5 ejes entre 0 y 100', () => {
    const r = radar(list);
    expect(r.you).toHaveLength(5);
    expect(r.reference).toHaveLength(5);
    for (const v of r.you) expect(v >= 0 && v <= 100).toBe(true);
    expect(radar([]).you).toEqual([0, 0, 0, 0, 0]);
  });
});

describe('gráfico de LP', () => {
  it('cada división vale 100: subir de liga sube la serie aunque los LP bajen', () => {
    expect(absoluteLp('GOLD', 'IV', 80)).toBeLessThan(absoluteLp('GOLD', 'III', 5));
    expect(absoluteLp('GOLD', 'I', 99)).toBeLessThan(absoluteLp('PLATINUM', 'IV', 0));
  });
  it('ordena por fecha y deja una etiqueta legible', () => {
    const s = lpSeries([
      { at: 20, tier: 'GOLD', division: 'II', lp: 40 },
      { at: 10, tier: 'GOLD', division: 'III', lp: 90 },
    ]);
    expect(s.map((p) => p.at)).toEqual([10, 20]);
    expect(s[1]!.label).toBe('GOLD II · 40 LP');
  });
});

describe('paginado', () => {
  const items = Array.from({ length: 23 }, (_, i) => i);
  it('páginas de 10; la última trae el resto y se limita al rango', () => {
    expect(paginate(items, 0, 10)).toMatchObject({ pages: 3, page: 0 });
    expect(paginate(items, 2, 10).rows).toHaveLength(3);
    expect(paginate(items, 99, 10).page).toBe(2);
    expect(paginate([], 0, 10)).toMatchObject({ pages: 1, rows: [] });
  });
});

describe('lectura de la LCU', () => {
  it('historial: toma el primer participante, suma monstruos de jungla y reconoce el soporte', () => {
    const raw = {
      games: {
        games: [
          {
            gameId: 99,
            gameCreation: 5,
            gameDuration: 1500,
            queueId: 420,
            participants: [
              {
                championId: 40,
                spell1Id: 4,
                spell2Id: 3,
                timeline: { lane: 'BOTTOM', role: 'DUO_SUPPORT' },
                stats: {
                  perk0: 8214,
                  perkPrimaryStyle: 8200,
                  perkSubStyle: 8300,
                  win: true,
                  kills: 1,
                  deaths: 2,
                  assists: 20,
                  totalMinionsKilled: 20,
                  neutralMinionsKilled: 4,
                  item0: 3003,
                  item1: 0,
                  visionScore: 70,
                },
              },
            ],
          },
          { basura: true },
        ],
      },
    };
    const [g] = parseMatchHistory(raw);
    expect(g).toMatchObject({
      gameId: 99,
      role: 'utility',
      cs: 24,
      items: [3003],
      vision: 70,
      win: true,
      spells: [4, 3],
      runes: { keystoneId: 8214, primaryStyleId: 8200, subStyleId: 8300 },
    });
    expect(parseMatchHistory(null)).toEqual([]);
    expect(parseMatchHistory({ games: { games: [{ gameId: 1 }] } })).toEqual([]);
  });
  it('rango: colas, racha y mejor rango; ignora lo ilegible', () => {
    const r = parseRankedStats({
      queues: [
        {
          queueType: 'RANKED_SOLO_5x5',
          tier: 'GOLD',
          division: 'II',
          leaguePoints: 55,
          wins: 10,
          losses: 8,
          isHotStreak: true,
        },
        { x: 1 },
      ],
      highestRankedEntry: { tier: 'PLATINUM', division: 'IV' },
    });
    expect(r.queues).toHaveLength(1);
    expect(r.queues[0]).toMatchObject({ lp: 55, hotStreak: true });
    expect(r.highest).toEqual({ tier: 'PLATINUM', division: 'IV' });
    expect(parseRankedStats(undefined)).toEqual({ queues: [], highest: null });
  });
});
