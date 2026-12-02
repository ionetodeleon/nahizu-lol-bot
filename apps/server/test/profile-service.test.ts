import { describe, expect, it } from 'vitest';
import { openMemoryDb } from '../src/db';
import { ProfileService, type ProfileSource } from '../src/profile/service';
import { fakeLpPoints, fakeMatchHistory, fakeRankedStats } from '../src/sim/fake-profile';

const summoner = { summonerId: 1, puuid: 'p1', gameName: 'Yo', tagLine: 'LAS', summonerLevel: 200 };
const log = { warn() {} };
const source = (over: Partial<ProfileSource> = {}): ProfileSource => ({
  rankedStats: async () => fakeRankedStats(),
  matchHistory: async () => fakeMatchHistory(1_000_000_000),
  ...over,
});

describe('ProfileService', () => {
  it('arma el perfil con rango, 20 partidas e historial de LP (sin key de Riot)', async () => {
    let t = 1000;
    const svc = new ProfileService({
      db: openMemoryDb(),
      source: () => source(),
      summoner: () => summoner,
      log,
      now: () => t,
    });
    const p = await svc.get();
    expect(p.available).toBe(true);
    expect(p.summoner).toMatchObject({ gameName: 'Yo', level: 200 });
    expect(p.ranked.find((q) => q.queueType === 'RANKED_SOLO_5x5')).toMatchObject({
      tier: 'PLATINUM',
      lp: 38,
    });
    expect(p.highest).toEqual({ tier: 'PLATINUM', division: 'III' });
    expect(p.matches).toHaveLength(20);
    expect(p.lpHistory).toHaveLength(1); // primer punto al consultar
    t += 120_000;
    await svc.get(); // mismo LP: no agrega otro punto
    expect((await svc.get(true)).lpHistory).toHaveLength(1);
  });

  it('guarda un punto solo cuando cambia el rango y devuelve la serie en orden', () => {
    const svc = new ProfileService({
      db: openMemoryDb(),
      source: () => null,
      summoner: () => summoner,
      log,
    });
    expect(svc.recordLp('p1', { tier: 'GOLD', division: 'II', lp: 10 }, 1)).toBe(true);
    expect(svc.recordLp('p1', { tier: 'GOLD', division: 'II', lp: 10 }, 2)).toBe(false);
    expect(svc.recordLp('p1', { tier: 'GOLD', division: 'II', lp: 31 }, 3)).toBe(true);
    expect(svc.lpHistory('p1').map((x) => x.lp)).toEqual([10, 31]);
    expect(svc.lpHistory('otro')).toEqual([]);
    for (const q of fakeLpPoints()) svc.recordLp('s', q, q.at);
    expect(svc.lpHistory('s').length).toBe(fakeLpPoints().length);
  });

  it('sin cliente conectado: no disponible, con el motivo (no lanza)', async () => {
    const svc = new ProfileService({
      db: openMemoryDb(),
      source: () => null,
      summoner: () => null,
      log,
    });
    expect(await svc.get()).toMatchObject({
      available: false,
      reason: expect.stringContaining('no está conectado'),
    });
  });

  it('si el cliente falla en una parte, igual muestra lo que sí pudo leer', async () => {
    const svc = new ProfileService({
      db: openMemoryDb(),
      source: () => source({ matchHistory: async () => Promise.reject(new Error('500')) }),
      summoner: () => summoner,
      log,
    });
    const p = await svc.get();
    expect(p.available).toBe(true);
    expect(p.matches).toEqual([]);
    expect(p.ranked.length).toBeGreaterThan(0);
  });

  it('guarda la respuesta un rato (no consulta al cliente en cada pedido)', async () => {
    let calls = 0;
    const svc = new ProfileService({
      db: openMemoryDb(),
      source: () => source({ rankedStats: async () => (calls++, fakeRankedStats()) }),
      summoner: () => summoner,
      log,
    });
    await svc.get();
    await svc.get();
    expect(calls).toBe(1);
    await svc.get(true);
    expect(calls).toBe(2);
  });
});
