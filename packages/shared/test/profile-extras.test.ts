import { describe, expect, it } from 'vitest';
import {
  MIN_BENCH_GAMES,
  PROFILE_MATCH_LIMIT,
  badges,
  benchReference,
  approxReference,
  duosFrom,
  focusTips,
  parseMastery,
  parseMatchDetail,
  parseMatchHistory,
  plural,
  radarAgainst,
  ROLE_BENCHMARK,
  type BenchRow,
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

describe('singular y plural', () => {
  it('1 victoria / 2 victorias', () => {
    expect(plural(1, 'victoria', 'victorias')).toBe('1 victoria');
    expect(plural(2, 'victoria', 'victorias')).toBe('2 victorias');
    expect(plural(0, 'derrota', 'derrotas')).toBe('0 derrotas');
  });
});

describe('últimas 20 partidas, fijo', () => {
  it('si la LCU devuelve 21 (endIndex inclusivo) se muestran las 20 más nuevas', () => {
    const games = Array.from({ length: 21 }, (_, i) => ({
      gameId: i + 1,
      gameCreation: 1000 + i,
      gameDuration: 1500,
      queueId: 420,
      participants: [
        {
          championId: 1,
          timeline: { lane: 'MIDDLE' },
          stats: { win: i % 2 === 0, kills: 1, deaths: 1, assists: 1 },
        },
      ],
    }));
    const out = parseMatchHistory({ games: { games } });
    expect(PROFILE_MATCH_LIMIT).toBe(20);
    expect(out).toHaveLength(20);
    expect(out[0]!.gameId).toBe(21); // la más nueva primero
    expect(out.some((x) => x.gameId === 1)).toBe(false); // la más vieja se descarta
  });
});

describe('insignias: miran muertes, victoria y participación', () => {
  const ids = (x: ProfileMatch) => badges(x).map((b) => b.id);
  it('una derrota 15/14/1 NO es Carry ni KDA alto; sí "Muchas muertes"', () => {
    const loss = m({ win: false, kills: 15, deaths: 14, assists: 1 });
    expect(ids(loss)).not.toContain('carry');
    expect(ids(loss)).not.toContain('kda');
    expect(ids(loss)).toContain('feeder');
  });
  it('ganar con muchos asesinatos pero 14 muertes tampoco es Carry', () => {
    expect(ids(m({ win: true, kills: 15, deaths: 14, assists: 1 }))).not.toContain('carry');
  });
  it('Carry: victoria, ≥ 8 asesinatos, pocas muertes y participación', () => {
    expect(ids(m({ win: true, kills: 12, deaths: 3, assists: 8 }))).toContain('carry');
    expect(ids(m({ win: false, kills: 12, deaths: 3, assists: 8 }))).not.toContain('carry'); // perdió
    expect(ids(m({ win: true, kills: 8, deaths: 2, assists: 3 }))).not.toContain('carry'); // poca participación (11 < 15)
  });
  it('con los asesinatos del equipo conocidos, exige ≥ 55 % de participación', () => {
    expect(ids(m({ win: true, kills: 12, deaths: 3, assists: 8, teamKills: 60 }))).not.toContain(
      'carry',
    ); // 20/60 = 33 %
    expect(ids(m({ win: true, kills: 12, deaths: 3, assists: 8, teamKills: 30 }))).toContain(
      'carry',
    ); // 67 %
  });
  it('KDA alto con muchas muertes no existe: máximo 4 muertes', () => {
    expect(ids(m({ kills: 20, deaths: 5, assists: 20 }))).not.toContain('kda'); // KDA 8 pero 5 muertes
    expect(ids(m({ kills: 8, deaths: 1, assists: 7 }))).toContain('kda');
  });
});

describe('detalle de la partida: rival de línea y "Jugaste con"', () => {
  const player = (
    id: number,
    team: number,
    champ: number,
    lane: string,
    role: string,
    name: string,
    k: number,
    puuid: string,
  ) => ({
    participantId: id,
    teamId: team,
    championId: champ,
    timeline: { lane, role },
    stats: {
      kills: k,
      deaths: 2,
      assists: 3,
      totalMinionsKilled: 150,
      neutralMinionsKilled: 0,
      goldEarned: 10000,
      totalDamageDealtToChampions: 20000,
      visionScore: 20,
      win: team === 100,
    },
    _name: name,
    _puuid: puuid,
  });
  const raw = (gameId: number, mates: Array<[string, string]>) => {
    const ps = [
      player(1, 100, 360, 'BOTTOM', 'DUO_CARRY', 'Yo#LAS', 8, 'me'),
      player(2, 100, 89, 'BOTTOM', 'DUO_SUPPORT', mates[0]![0], 1, mates[0]![1]),
      player(3, 100, 54, 'TOP', 'SOLO', mates[1]![0], 3, mates[1]![1]),
      player(6, 200, 222, 'BOTTOM', 'DUO_CARRY', 'Rival#ADC', 5, 'foe1'),
      player(7, 200, 412, 'BOTTOM', 'DUO_SUPPORT', 'Rival#SUP', 1, 'foe2'),
    ];
    return {
      gameId,
      participants: ps.map(({ _name, _puuid, ...p }) => p),
      participantIdentities: ps.map((p) => ({
        participantId: p.participantId,
        player: {
          gameName: p._name.split('#')[0],
          tagLine: p._name.split('#')[1],
          puuid: p._puuid,
        },
      })),
    };
  };
  it('encuentra al rival de TU rol en el otro equipo y suma los asesinatos de cada equipo', () => {
    const d = parseMatchDetail(
      raw(1, [
        ['Ana#A1', 'ana'],
        ['Beto#B2', 'beto'],
      ]),
      { puuid: 'me' },
    )!;
    expect(d.me.name).toBe('Yo#LAS');
    expect(d.laneOpponent).toMatchObject({ name: 'Rival#ADC', championId: 222, role: 'bottom' });
    expect(d.teamKills).toBe(8 + 1 + 3);
    expect(d.enemyKills).toBe(5 + 1);
    expect(d.teammates).toHaveLength(2);
  });
  it('identifica al jugador por nombre si no hay puuid, y devuelve null si no está', () => {
    expect(
      parseMatchDetail(
        raw(1, [
          ['Ana#A1', 'ana'],
          ['Beto#B2', 'beto'],
        ]),
        { name: 'yo#las' },
      ),
    ).not.toBeNull();
    expect(
      parseMatchDetail(
        raw(1, [
          ['Ana#A1', 'ana'],
          ['Beto#B2', 'beto'],
        ]),
        { puuid: 'otro' },
      ),
    ).toBeNull();
    expect(parseMatchDetail(null, { puuid: 'me' })).toBeNull();
  });
  it('"Jugaste con": compañeros que se repiten (mínimo 2 partidas), con su winrate', () => {
    const ds = [
      parseMatchDetail(
        raw(1, [
          ['Ana#A1', 'ana'],
          ['Beto#B2', 'beto'],
        ]),
        { puuid: 'me' },
      )!,
      parseMatchDetail(
        raw(2, [
          ['Ana#A1', 'ana'],
          ['Carlos#C3', 'carlos'],
        ]),
        { puuid: 'me' },
      )!,
      parseMatchDetail(
        raw(3, [
          ['Ana#A1', 'ana'],
          ['Beto#B2', 'beto'],
        ]),
        { puuid: 'me' },
      )!,
    ];
    const duos = duosFrom(ds);
    expect(duos.map((d) => [d.name, d.games])).toEqual([
      ['Ana#A1', 3],
      ['Beto#B2', 2],
    ]);
    expect(duos[0]).toMatchObject({ wins: 3, winrate: 1 });
    expect(duosFrom(ds.slice(0, 1))).toEqual([]); // con una sola partida no hay "jugaste con"
  });
});

describe('maestrías', () => {
  it('las mejores por puntos; ignora lo ilegible', () => {
    const out = parseMastery([
      { championId: 1, championLevel: 7, championPoints: 120000 },
      { championId: 2, championLevel: 5, championPoints: 800000 },
      { championId: 3, championLevel: 3, championPoints: 0 },
      { basura: true },
    ]);
    expect(out.map((x) => x.championId)).toEqual([2, 1]);
    expect(parseMastery(null)).toEqual([]);
  });
});

describe('referencia real de la liga (Oro)', () => {
  const row = (role: string, games: number, o: Partial<BenchRow> = {}): BenchRow => ({
    tier: 'GOLD',
    role,
    games,
    wins: Math.round(games * 0.5),
    kills: games * 6,
    deaths: games * 6,
    assists: games * 8,
    cs: games * 190,
    vision: games * 25,
    durationSec: games * 1800,
    ...o,
  });
  const shares = [
    { role: 'bottom', share: 0.7 },
    { role: 'utility', share: 0.3 },
  ];
  it('con muestra suficiente de la liga usa sus números; con poca, devuelve null (se usa la aproximada)', () => {
    expect(benchReference([row('bottom', 100)], 'GOLD', shares, 'Oro')).toBeNull();
    const ref = benchReference(
      [row('bottom', 400), row('utility', 100, { cs: 100 * 30 })],
      'GOLD',
      shares,
      'Oro',
    )!;
    expect(ref).toMatchObject({ source: 'liga', tier: 'GOLD', n: 500, label: 'Oro' });
    expect(ref.perRole.bottom!.csPerMin).toBeCloseTo(190 / 30, 5);
    expect(ref.perRole.utility!.csPerMin).toBeCloseTo(30 / 30, 5);
    // la mezcla pesa por cuánto juega cada rol (70 % ADC, 30 % soporte)
    expect(ref.mix.csPerMin).toBeCloseTo(0.7 * (190 / 30) + 0.3 * 1, 5);
    expect(
      benchReference([row('bottom', 999, { tier: 'SILVER' })], 'GOLD', shares, 'Oro'),
    ).toBeNull(); // otra liga no cuenta
    expect(MIN_BENCH_GAMES).toBe(300);
  });
  it('el radar y el foco usan la referencia real: con otra referencia, otro resultado', () => {
    const matches = Array.from({ length: 10 }, (_, i) =>
      m({ gameId: i, cs: 150, deaths: 6, kills: 5, assists: 5, win: i < 4 }),
    );
    const real = benchReference(
      [row('bottom', 400, { cs: 400 * 260, deaths: 400 * 3 })],
      'GOLD',
      [{ role: 'bottom', share: 1 }],
      'Oro',
    )!;
    const approx = approxReference(ROLE_BENCHMARK, [{ role: 'bottom', share: 1 }]);
    const a = radarAgainst(matches, real);
    const b = radarAgainst(matches, approx);
    expect(a.reference).not.toEqual(b.reference);
    expect(a.you[1]).toBeLessThan(b.you[1]!); // farmea menos de lo que hace tu liga (260 vs 7,4 aprox. → real es mayor)
    const tips = focusTips(matches, real).map((t) => t.id);
    expect(tips).toEqual(expect.arrayContaining(['deaths', 'farm']));
    expect(focusTips(matches, real)[0]!.detail).toContain('tu liga (Oro)');
    expect(focusTips(matches.slice(0, 3), real)).toEqual([]); // con pocas partidas no opina
  });
  it('si estás al nivel o mejor, lo dice en vez de inventar un problema', () => {
    const good = Array.from({ length: 10 }, (_, i) =>
      m({ gameId: i, cs: 260, deaths: 1, kills: 9, assists: 9, win: true, vision: 40 }),
    );
    const ref = approxReference(ROLE_BENCHMARK, [{ role: 'bottom', share: 1 }]);
    expect(focusTips(good, ref).map((t) => t.id)).toEqual(['ok']);
  });
});
