import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { MemoryCache } from '../src/riot/cache';
import {
  RiotApiError,
  RiotAuthError,
  RiotClient,
  platformHost,
  regionalHost,
  type RiotStatus,
} from '../src/riot/client';
import { Match, RiotApi, patchOf } from '../src/riot/endpoints';
import { Priority, type RiotLimits } from '../src/riot/limiter';
import { startFakeRiot, type FakeRiot } from './helpers/fake-riot';

const KEY = 'RGAPI-secreta-1234';
const FAST: RiotLimits = {
  perShortWindow: 50,
  perLongWindow: 1000,
  shortWindowMs: 100,
  longWindowMs: 10_000,
};
let fake: FakeRiot | undefined;
let client: RiotClient | undefined;
afterEach(async () => {
  await client?.stop();
  await fake?.close();
  fake = client = undefined;
});

async function setup(over: Partial<ConstructorParameters<typeof RiotClient>[0]> = {}) {
  fake = await startFakeRiot();
  const logs: string[] = [];
  const statuses: RiotStatus[] = [];
  client = new RiotClient({
    apiKey: KEY,
    limits: FAST,
    retry: { maxServerErrors: 2, max429: 3, baseDelayMs: 10 },
    baseUrl: () => `http://127.0.0.1:${fake!.port}`,
    log: {
      debug: (o, m) => logs.push(JSON.stringify([o, m])),
      warn: (o, m) => logs.push(JSON.stringify([o, m])),
    },
    onStatus: (s) => statuses.push(s),
    ...over,
  });
  return { fake, client, logs, statuses };
}
const schema = z.object({ ok: z.boolean() });
const HOST = 'la2.api.riotgames.com';

describe('RiotClient', () => {
  it('manda la key SOLO en el header X-Riot-Token (nunca en la URL ni en los logs) y avisa "connected"', async () => {
    const { fake, client, logs, statuses } = await setup();
    fake.routes.set('/x', { ok: true });
    expect(await client.get(HOST, '/x', { schema })).toEqual({ ok: true });
    expect(fake.log[0]?.token).toBe(KEY);
    expect(fake.log[0]?.url).not.toContain(KEY);
    expect(JSON.stringify(logs)).not.toContain(KEY);
    expect(statuses).toEqual(['connected']);
  });

  it('arma la query ordenada y descarta los valores undefined', async () => {
    const { fake, client } = await setup();
    fake.routes.set('/q', { ok: true });
    await client.get(HOST, '/q', {
      schema,
      query: { start: 0, count: 20, queue: 420, startTime: undefined },
    });
    expect(fake.log[0]?.url).toBe('/q?count=20&queue=420&start=0');
  });

  it('404 → null (o error si se pide)', async () => {
    const { client } = await setup();
    expect(await client.get(HOST, '/nada', { schema })).toBeNull();
    await expect(client.get(HOST, '/nada', { schema, notFound: 'throw' })).rejects.toMatchObject({
      status: 404,
    });
  });

  it('401/403 → RiotAuthError sin reintentar, y el estado pasa a "disconnected"', async () => {
    const { fake, client, statuses } = await setup();
    fake.routes.set('/auth', () => ({ status: 403 }));
    await expect(client.get(HOST, '/auth', { schema })).rejects.toBeInstanceOf(RiotAuthError);
    expect(fake.log).toHaveLength(1);
    expect(statuses).toEqual(['disconnected']);
    fake.routes.set('/auth', { ok: true });
    await client.get(HOST, '/auth', { schema });
    expect(statuses).toEqual(['disconnected', 'connected']); // se recupera si la key vuelve a andar
  });

  it('429: respeta Retry-After, frena TODO el host y reintenta', async () => {
    const { fake, client } = await setup();
    fake.routes.set('/rl', (n: number) =>
      n === 1
        ? { status: 429, headers: { 'retry-after': '0.4' } }
        : { status: 200, body: { ok: true } },
    );
    fake.routes.set('/otra', { ok: true });
    const t0 = Date.now();
    const rl = client.get(HOST, '/rl', { schema });
    await new Promise((r) => setTimeout(r, 60));
    const otraAt = client.get(HOST, '/otra', { schema }).then(() => Date.now() - t0); // mismo host: también espera
    expect(await rl).toEqual({ ok: true });
    expect(Date.now() - t0).toBeGreaterThanOrEqual(380);
    expect(await otraAt).toBeGreaterThanOrEqual(380);
    expect(client.stats.rateLimited).toBe(1);
  });

  it('429 sin cabecera usa 1 s; y si sigue limitando, termina con error claro', async () => {
    const { fake, client } = await setup({
      retry: { maxServerErrors: 1, max429: 1, baseDelayMs: 1 },
    });
    fake.routes.set('/siempre', () => ({ status: 429, headers: { 'retry-after': '0.1' } }));
    await expect(client.get(HOST, '/siempre', { schema })).rejects.toMatchObject({ status: 429 });
    expect(fake.log).toHaveLength(2); // 1 intento + 1 reintento
  });

  it('5xx se reintenta con backoff y se recupera; si no, falla', async () => {
    const { fake, client } = await setup();
    fake.routes.set('/flaky', (n: number) =>
      n < 3 ? { status: 503 } : { status: 200, body: { ok: true } },
    );
    expect(await client.get(HOST, '/flaky', { schema })).toEqual({ ok: true });
    expect(client.stats.retries).toBe(2);
    fake.routes.set('/roto', () => ({ status: 500 }));
    await expect(client.get(HOST, '/roto', { schema })).rejects.toBeInstanceOf(RiotApiError);
  });

  it('error de red también se reintenta', async () => {
    let calls = 0;
    const { client } = await setup({
      fetch: (async () => {
        if (++calls < 3) throw new Error('ECONNRESET');
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }) as typeof fetch,
    });
    expect(await client.get(HOST, '/x', { schema })).toEqual({ ok: true });
    expect(calls).toBe(3);
  });

  it('respuesta con forma inesperada → error descriptivo (no rompe con TypeError)', async () => {
    const { fake, client } = await setup();
    fake.routes.set('/raro', { otra: 'cosa' });
    await expect(client.get(HOST, '/raro', { schema })).rejects.toThrow(/inesperada/);
  });

  it('caché: con TTL el segundo pedido no sale a la red; sin TTL siempre sale', async () => {
    const { fake, client } = await setup({ cache: new MemoryCache() });
    fake.routes.set('/c', { ok: true });
    await client.get(HOST, '/c', { schema, ttlMs: 60_000 });
    await client.get(HOST, '/c', { schema, ttlMs: 60_000 });
    expect(fake.log).toHaveLength(1);
    expect(client.stats.cacheHits).toBe(1);
    await client.get(HOST, '/c', { schema });
    expect(fake.log).toHaveLength(2);
  });

  it('el límite se cuenta por host: dos hosts no se frenan entre sí', async () => {
    const { fake, client } = await setup({
      limits: { perShortWindow: 1, perLongWindow: 1000, shortWindowMs: 1000, longWindowMs: 10_000 },
    });
    fake.routes.set('/h', { ok: true });
    const t0 = Date.now();
    await Promise.all([
      client.get('la2.api.riotgames.com', '/h', { schema }),
      client.get('americas.api.riotgames.com', '/h', { schema }),
    ]);
    expect(Date.now() - t0).toBeLessThan(500); // en un mismo host el 2.º habría esperado ~1 s
  });

  it('la meta (baja prioridad) no demora a un pedido interactivo', async () => {
    const { fake, client } = await setup({
      limits: { perShortWindow: 2, perLongWindow: 1000, shortWindowMs: 200, longWindowMs: 10_000 },
    });
    for (const p of ['/m1', '/m2', '/m3', '/m4', '/ui']) fake.routes.set(p, { ok: true });
    const metas = ['/m1', '/m2', '/m3', '/m4'].map((p) =>
      client.get(HOST, p, { schema, priority: Priority.meta }),
    );
    await new Promise((r) => setTimeout(r, 20));
    await client.get(HOST, '/ui', { schema, priority: Priority.interactive });
    await Promise.all(metas);
    const order = fake.log.map((l) => l.url);
    expect(order.indexOf('/ui')).toBeLessThan(order.indexOf('/m3')); // llegó después, salió antes
  });
});

describe('hosts y endpoints', () => {
  it('plataforma → host de plataforma y host regional', () => {
    expect(platformHost('la2')).toBe('la2.api.riotgames.com');
    expect(regionalHost('la2')).toBe('americas.api.riotgames.com');
    expect(regionalHost('kr')).toBe('asia.api.riotgames.com');
    expect(regionalHost('euw1')).toBe('europe.api.riotgames.com');
    expect(regionalHost('americas')).toBe('americas.api.riotgames.com');
  });

  it('patchOf recorta la versión del juego a mayor.menor', () => {
    expect(patchOf('16.23.614.1234')).toBe('16.23');
    expect(patchOf('15.9.1')).toBe('15.9');
  });

  it('RiotApi pide las rutas correctas (liga de alto elo, ids de partidas, partida, timeline)', async () => {
    const { fake, client } = await setup();
    fake.routes.set('/lol/league/v4/challengerleagues/by-queue/RANKED_SOLO_5x5', {
      tier: 'CHALLENGER',
      queue: 'RANKED_SOLO_5x5',
      entries: [
        { puuid: 'p1', leaguePoints: 500, wins: 10, losses: 5 },
        { leaguePoints: 1, wins: 1, losses: 1 },
      ],
    });
    fake.routes.set('/lol/match/v5/matches/by-puuid/p1/ids', ['LA2_1', 'LA2_2']);
    fake.routes.set('/lol/match/v5/matches/LA2_1/timeline', {
      info: {
        frames: [
          { events: [{ type: 'ITEM_PURCHASED', timestamp: 1000, participantId: 1, itemId: 1055 }] },
        ],
      },
    });
    const api = new RiotApi(client);
    const ladder = await api.ladder('la2', 'challenger');
    expect(ladder?.entries).toHaveLength(2);
    expect(ladder?.entries[1]?.puuid).toBeUndefined(); // sin puuid: el recolector lo saltea
    expect(await api.matchIds('la2', 'p1', { startTime: 1_700_000_000 })).toEqual([
      'LA2_1',
      'LA2_2',
    ]);
    expect(fake.log.find((l) => l.url.startsWith('/lol/match/v5/matches/by-puuid'))?.url).toBe(
      '/lol/match/v5/matches/by-puuid/p1/ids?count=20&queue=420&start=0&startTime=1700000000',
    );
    expect(await api.matchIds('la2', 'desconocido')).toEqual([]); // 404 → []
    expect((await api.timeline('la2', 'LA2_1'))?.info.frames[0]?.events[0]?.itemId).toBe(1055);
    expect(await api.match('la2', 'LA2_NO')).toBeNull();
  });

  it('el schema de partida exige los campos que usa la meta', () => {
    const base = {
      metadata: { matchId: 'LA2_1' },
      info: { gameVersion: '16.23.1', queueId: 420, gameDuration: 1800, participants: [] },
    };
    expect(Match.safeParse(base).success).toBe(true);
    expect(
      Match.safeParse({ ...base, info: { ...base.info, gameVersion: undefined } }).success,
    ).toBe(false);
  });
});
