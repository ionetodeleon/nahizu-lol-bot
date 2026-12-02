import { describe, expect, it } from 'vitest';
import { PROFILE_MATCH_LIMIT, focusTips, radarAgainst, type BenchRow } from '@lolcoach/shared';
import { openMemoryDb } from '../src/db';
import { buildMetaFile, importMetaFile, packMetaFile, unpackMetaFile } from '../src/meta/share';
import { MetaStore } from '../src/meta/store';
import { ProfileService, type ProfileSource } from '../src/profile/service';
import {
  fakeMastery,
  fakeMatchDetail,
  fakeMatchHistory,
  fakeRankedStats,
} from '../src/sim/fake-profile';

const NOW = 1_000_000_000;
const summoner = {
  summonerId: 1,
  puuid: 'sim',
  gameName: 'Simulador',
  tagLine: 'LAS',
  summonerLevel: 100,
};
const log = { warn() {} };
const source = (over: Partial<ProfileSource> = {}): ProfileSource => ({
  rankedStats: async () => fakeRankedStats(),
  matchHistory: async () => fakeMatchHistory(NOW),
  matchDetail: async (id) => fakeMatchDetail(id, NOW),
  championMastery: async () => fakeMastery(),
  ...over,
});
const bench = (tier: string, role: string, games: number, o: Partial<BenchRow> = {}): BenchRow => ({
  tier,
  role,
  games,
  wins: Math.round(games / 2),
  kills: games * 6,
  deaths: games * 5,
  assists: games * 8,
  cs: games * 200,
  vision: games * 20,
  durationSec: games * 1800,
  ...o,
});
const svc = (over: Partial<ConstructorParameters<typeof ProfileService>[0]> = {}) =>
  new ProfileService({
    db: openMemoryDb(),
    source: () => source(),
    summoner: () => summoner,
    log,
    now: () => NOW,
    ...over,
  });

describe('perfil v2: 20 partidas, maestrías, rival de línea y "Jugaste con"', () => {
  it('siempre 20 partidas (la LCU puede devolver una de más) y se piden con endIndex 19', async () => {
    let asked: [number, number] | null = null;
    const p = await svc({
      source: () =>
        source({
          matchHistory: async (a, b) => {
            asked = [a, b];
            const raw = fakeMatchHistory(NOW) as { games: { games: unknown[] } };
            return {
              games: {
                games: [
                  ...raw.games.games,
                  { ...(raw.games.games[0] as object), gameId: 1, gameCreation: 5 },
                ],
              },
            }; // 21
          },
        }),
    }).get();
    expect(asked).toEqual([0, PROFILE_MATCH_LIMIT - 1]);
    expect(p.matches).toHaveLength(20);
  });

  it('maestrías: las 5 mejores por puntos', async () => {
    const p = await svc().get();
    expect(p.masteries).toHaveLength(5);
    expect(p.masteries[0]).toMatchObject({ championId: 360, level: 10 });
    expect(p.masteries.map((m) => m.points)).toEqual(
      [...p.masteries.map((m) => m.points)].sort((a, b) => b - a),
    );
  });

  it('detalle de una partida: rival de línea de TU rol y los asesinatos de cada equipo', async () => {
    const s = svc();
    const p = await s.get();
    const bottom = p.matches.find((m) => m.role === 'bottom')!;
    const d = (await s.detail(bottom.gameId))!;
    expect(d.me.name).toBe('Simulador#LAS');
    expect(d.laneOpponent).toMatchObject({ role: 'bottom', championId: 222 });
    expect(d.laneOpponent!.name).toMatch(/^Gala#/);
    expect(d.teamKills).toBeGreaterThan(d.me.kills);
    expect(await s.detail(999)).toBeNull(); // partida que no existe
  });

  it('"Jugaste con": Aiko y Bruno se repiten en tus partidas; con su winrate', async () => {
    const duos = await svc().duos();
    expect(duos[0]!.name).toBe('Aiko#LAS');
    expect(duos.map((d) => d.name)).toContain('Bruno#LAS');
    for (const d of duos) {
      expect(d.games).toBeGreaterThanOrEqual(2);
      expect(d.winrate).toBeCloseTo(d.wins / d.games, 5);
    }
  });

  it('si el cliente no sabe de detalle, no rompe (sin rival de línea ni duos)', async () => {
    const s = svc({
      source: () => ({
        rankedStats: async () => fakeRankedStats(),
        matchHistory: async () => fakeMatchHistory(NOW),
      }),
    });
    expect(await s.detail(9_000_000)).toBeNull();
    expect(await s.duos()).toEqual([]);
    expect((await s.get()).masteries).toEqual([]);
  });
});

describe('referencia: la de tu liga cuando hay muestra', () => {
  it('con muestra suficiente de Platino usa la real (con su n y su nombre); con poca, la aproximada', async () => {
    const real = (
      await svc({
        bench: () => [bench('PLATINUM', 'bottom', 400), bench('PLATINUM', 'utility', 150)],
      }).get()
    ).reference!;
    expect(real).toMatchObject({ source: 'liga', tier: 'PLATINUM', label: 'Platino', n: 550 });
    const poca = (await svc({ bench: () => [bench('PLATINUM', 'bottom', 50)] }).get()).reference!;
    expect(poca).toMatchObject({ source: 'aprox', n: 0 });
    const otra = (await svc({ bench: () => [bench('GOLD', 'bottom', 5000)] }).get()).reference!; // otra liga
    expect(otra.source).toBe('aprox');
  });
  it('cambia el radar y el foco según la referencia', async () => {
    const strict = await svc({
      bench: () => [bench('PLATINUM', 'bottom', 600, { cs: 600 * 300, deaths: 600 * 2 })],
    }).get();
    const approx = await svc().get();
    const r1 = radarAgainst(strict.matches, strict.reference!);
    const r2 = radarAgainst(approx.matches, approx.reference!);
    expect(r1.reference).not.toEqual(r2.reference);
    expect(focusTips(strict.matches, strict.reference!).length).toBeGreaterThan(0);
  });
});

describe('referencia por liga en la meta (recolección, publicación e importación)', () => {
  it('addBench acumula por liga y rol (en minúscula) y benchRows lo devuelve', () => {
    const store = new MetaStore(openMemoryDb(), { minSample: 10 });
    const s = {
      win: true,
      kills: 5,
      deaths: 2,
      assists: 7,
      cs: 200,
      vision: 20,
      durationSec: 1800,
    };
    store.addBench('gold', 'BOTTOM', s);
    store.addBench('GOLD', 'bottom', { ...s, win: false });
    store.addBench('', 'bottom', s); // sin liga: no cuenta
    store.addBench('GOLD', '', s); // sin rol: no cuenta
    expect(store.benchRows()).toEqual([
      {
        tier: 'GOLD',
        role: 'bottom',
        games: 2,
        wins: 1,
        kills: 10,
        deaths: 4,
        assists: 14,
        cs: 400,
        vision: 40,
        durationSec: 3600,
      },
    ]);
  });
  it('el archivo del estándar lleva la referencia, el de alto elo no, y al importar se queda con la muestra más grande', () => {
    const author = new MetaStore(openMemoryDb(), { minSample: 10 });
    for (let i = 0; i < 40; i++)
      author.addBench('GOLD', 'middle', {
        win: i % 2 === 0,
        kills: 6,
        deaths: 5,
        assists: 7,
        cs: 210,
        vision: 18,
        durationSec: 1700,
      });
    const std = buildMetaFile(author, '16.23', 'standard', { minSample: 10 });
    const hi = buildMetaFile(author, '16.23', 'high_elo', { minSample: 10 });
    expect(std.bench).toHaveLength(1);
    expect(hi.bench).toEqual([]);
    const pub = packMetaFile(std);
    const back = unpackMetaFile(pub.gz, pub.entry.sha256);
    const friend = new MetaStore(openMemoryDb(), { minSample: 10 });
    importMetaFile(friend.database(), back);
    expect(friend.benchRows()[0]).toMatchObject({ tier: 'GOLD', role: 'middle', games: 40 });
    // si el amigo ya tenía una muestra MAYOR, no la pisa
    const rich = new MetaStore(openMemoryDb(), { minSample: 10 });
    for (let i = 0; i < 100; i++)
      rich.addBench('GOLD', 'middle', {
        win: true,
        kills: 1,
        deaths: 1,
        assists: 1,
        cs: 1,
        vision: 1,
        durationSec: 60,
      });
    importMetaFile(rich.database(), back);
    expect(rich.benchRows()[0]!.games).toBe(100);
  });
});
