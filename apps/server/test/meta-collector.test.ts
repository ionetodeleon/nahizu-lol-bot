import { afterEach, describe, expect, it } from 'vitest';
import { CHAMPION_MAP, INDEX } from '../../../packages/shared/test/helpers/catalog';
import { openMemoryDb } from '../src/db';
import { MetaCollector, type CollectorOptions } from '../src/meta/collector';
import { MetaStore } from '../src/meta/store';
import { RiotAuthError, RiotClient } from '../src/riot/client';
import { RiotApi } from '../src/riot/endpoints';
import { apMatch, ev, mkMatch, mkTimeline } from './helpers/meta-fixtures';
import { startFakeRiot, type FakeRiot } from './helpers/fake-riot';

const FAST = {
  perShortWindow: 100,
  perLongWindow: 10_000,
  shortWindowMs: 100,
  longWindowMs: 10_000,
};
const LADDER = '/lol/league/v4/challengerleagues/by-queue/RANKED_SOLO_5x5';
const IDS = (p: string) => `/lol/match/v5/matches/by-puuid/${p}/ids`;
const M = (id: string) => `/lol/match/v5/matches/${id}`;
const TL = (id: string) => `${M(id)}/timeline`;

let fake: FakeRiot | undefined;
let client: RiotClient | undefined;
afterEach(async () => {
  await client?.stop();
  await fake?.close();
  fake = client = undefined;
});

async function setup(over: Partial<CollectorOptions> = {}) {
  fake = await startFakeRiot();
  client = new RiotClient({
    apiKey: 'k',
    limits: FAST,
    retry: { maxServerErrors: 0, max429: 0, baseDelayMs: 1 },
    baseUrl: () => `http://127.0.0.1:${fake!.port}`,
  });
  const store = new MetaStore(openMemoryDb(), { minSample: 1 });
  const collector = new MetaCollector({
    api: new RiotApi(client),
    store,
    log: { info() {}, warn() {}, debug() {} },
    platforms: ['la2'],
    tiers: ['challenger'],
    currentPatch: () => '16.23',
    items: INDEX,
    championsMap: CHAMPION_MAP,
    recheckMs: -1, // negativo: un jugador revisado ya cuenta como pendiente en el mismo milisegundo (sin depender del reloj)
    ...over,
  });
  const hits = (path: string) => fake!.log.filter((l) => l.url.split('?')[0] === path).length;
  return { fake, store, collector, hits };
}
const tl = () =>
  mkTimeline([ev.buy(3, 1036, 5_000), ev.buy(3, 3031, 600_000), ev.skill(3, 1, 1000)]);
const G = { patch: '16.23', championId: 777, role: 'MIDDLE' };

describe('MetaCollector', () => {
  it('recorre la escalera y junta solo ranked solo/duo del parche vigente, sin remakes, deduplicando por matchId', async () => {
    const { fake, store, collector, hits } = await setup();
    fake.routes.set(LADDER, {
      tier: 'CHALLENGER',
      queue: 'RANKED_SOLO_5x5',
      entries: [
        { puuid: 'p1', leaguePoints: 900 },
        { puuid: 'p2', leaguePoints: 800 },
        { leaguePoints: 1 },
      ],
    });
    fake.routes.set(IDS('p1'), ['M1', 'M2', 'M3', 'M4']);
    fake.routes.set(IDS('p2'), ['M1', 'M5']);
    fake.routes.set(M('M1'), apMatch('M1'));
    fake.routes.set(
      M('M2'),
      mkMatch({ id: 'M2', queue: 440, participants: apMatch('x').info.participants }),
    );
    fake.routes.set(
      M('M3'),
      mkMatch({ id: 'M3', duration: 200, participants: apMatch('x').info.participants }),
    );
    fake.routes.set(M('M4'), apMatch('M4', { version: '16.22.500.1' }));
    fake.routes.set(M('M5'), apMatch('M5', { yoneWins: false }));
    for (const id of ['M1', 'M5']) fake.routes.set(TL(id), tl());

    await collector.refreshLadders();
    expect(collector.stats.ladderEntriesWithoutPuuid).toBe(1); // la entrada sin puuid se saltea
    expect(await collector.runOnce()).toBe(2);

    expect(collector.stats).toMatchObject({
      players: 2,
      matchesUsed: 2,
      matchesSkipped: 3,
      timelines: 2,
      errors: 0,
    });
    expect(store.summary()).toMatchObject({ matches: 5, used: 2, skipped: 3, participants: 20 });
    expect(hits(M('M1'))).toBe(1); // M1 aparecía en dos jugadores: se pidió una sola vez
    expect(hits(TL('M2'))).toBe(0); // lo descartado no pide timeline
    expect(hits(TL('M4'))).toBe(0);
    expect(store.total(G)).toEqual({ games: 2, wins: 1 }); // agregado al terminar
    expect(store.stats(G, 'first3')[0]).toMatchObject({ key: '3031', games: 2 });
    expect(store.stats(G, 'item', { ctx: 'ap_heavy' }).find((s) => s.key === '3156')?.games).toBe(
      2,
    );
  });

  it('es reanudable: una segunda pasada pide los ids pero NO vuelve a pedir partidas ya vistas (ni descartadas)', async () => {
    const { fake, store, collector, hits } = await setup();
    fake.routes.set(LADDER, {
      tier: 'CHALLENGER',
      queue: 'RANKED_SOLO_5x5',
      entries: [{ puuid: 'p1' }],
    });
    fake.routes.set(IDS('p1'), ['M1', 'M2']);
    fake.routes.set(M('M1'), apMatch('M1'));
    fake.routes.set(M('M2'), mkMatch({ id: 'M2', queue: 440, participants: [] }));
    fake.routes.set(TL('M1'), tl());
    await collector.refreshLadders();
    await collector.runOnce();
    const before = fake.log.length;
    await collector.runOnce();
    const after = fake.log.slice(before).map((l) => l.url.split('?')[0]);
    expect(after).toEqual([IDS('p1')]); // solo la lista; cero partidas
    expect(hits(M('M1'))).toBe(1);
    expect(store.summary().matches).toBe(2);
  });

  it('con META_CHAMPIONS guarda solo esos campeones y no pide timeline de partidas sin ellos', async () => {
    const { fake, store, collector, hits } = await setup({ champions: new Set([777]) });
    fake.routes.set(LADDER, {
      tier: 'CHALLENGER',
      queue: 'RANKED_SOLO_5x5',
      entries: [{ puuid: 'p1' }],
    });
    fake.routes.set(IDS('p1'), ['CON', 'SIN']);
    fake.routes.set(M('CON'), apMatch('CON'));
    // partida sin Yone
    const sinYone = apMatch('SIN').info.participants.map((p) =>
      p.championId === 777 ? { ...p, championId: 238, championName: 'Zed' } : p,
    );
    fake.routes.set(M('SIN'), mkMatch({ id: 'SIN', participants: sinYone }));
    fake.routes.set(TL('CON'), tl());
    await collector.refreshLadders();
    await collector.runOnce();
    expect(store.summary()).toMatchObject({ used: 1, skipped: 1, participants: 1 }); // solo la fila de Yone
    expect(hits(TL('SIN'))).toBe(0);
    expect(hits(TL('CON'))).toBe(1);
    expect(store.stats(G, 'rune_page')).toHaveLength(1);
  });

  it('acepta partidas de un parche POSTERIOR (Data Dragon puede ir atrasado) y descarta las anteriores', async () => {
    const { fake, store, collector } = await setup();
    fake.routes.set(LADDER, {
      tier: 'CHALLENGER',
      queue: 'RANKED_SOLO_5x5',
      entries: [{ puuid: 'p1' }],
    });
    fake.routes.set(IDS('p1'), ['NEW', 'OLD']);
    fake.routes.set(M('NEW'), apMatch('NEW', { version: '16.24.1.1' }));
    fake.routes.set(M('OLD'), apMatch('OLD', { version: '16.22.1.1' }));
    fake.routes.set(TL('NEW'), tl());
    await collector.refreshLadders();
    await collector.runOnce();
    expect(store.total({ ...G, patch: '16.24' }).games).toBe(1);
    expect(store.total({ ...G, patch: '16.22' }).games).toBe(0);
  });

  it('una partida inexistente (404) queda registrada y no se vuelve a pedir; el resto sigue', async () => {
    const { fake, store, collector, hits } = await setup();
    fake.routes.set(LADDER, {
      tier: 'CHALLENGER',
      queue: 'RANKED_SOLO_5x5',
      entries: [{ puuid: 'p1' }],
    });
    fake.routes.set(IDS('p1'), ['FANTASMA', 'M1']);
    fake.routes.set(M('M1'), apMatch('M1'));
    fake.routes.set(TL('M1'), tl());
    await collector.refreshLadders();
    await collector.runOnce();
    await collector.runOnce();
    expect(hits(M('FANTASMA'))).toBe(1);
    expect(store.summary()).toMatchObject({ used: 1, skipped: 1 });
  });

  it('si el timeline falla, la partida se usa igual (sin los datos del timeline)', async () => {
    const { fake, store, collector } = await setup();
    fake.routes.set(LADDER, {
      tier: 'CHALLENGER',
      queue: 'RANKED_SOLO_5x5',
      entries: [{ puuid: 'p1' }],
    });
    fake.routes.set(IDS('p1'), ['M1']);
    fake.routes.set(M('M1'), apMatch('M1'));
    fake.routes.set(TL('M1'), () => ({ status: 500 }));
    await collector.refreshLadders();
    await collector.runOnce();
    expect(store.summary().used).toBe(1);
    expect(store.stats(G, 'rune_page')).toHaveLength(1); // runas y hechizos vienen de la partida
    expect(store.stats(G, 'first3')).toEqual([]); // lo del timeline no
  });

  it('un error con un jugador no frena a los demás y no lo marca como revisado', async () => {
    const { fake, store, collector } = await setup();
    fake.routes.set(LADDER, {
      tier: 'CHALLENGER',
      queue: 'RANKED_SOLO_5x5',
      entries: [{ puuid: 'malo' }, { puuid: 'bueno' }],
    });
    fake.routes.set(IDS('malo'), () => ({ status: 500 }));
    fake.routes.set(IDS('bueno'), ['M1']);
    fake.routes.set(M('M1'), apMatch('M1'));
    fake.routes.set(TL('M1'), tl());
    await collector.refreshLadders();
    expect(await collector.runOnce()).toBe(1);
    expect(collector.stats.errors).toBe(1);
    expect(store.duePlayers('la2', 60_000, 10).map((p) => p.puuid)).toEqual(['malo']);
  });

  it('key inválida (403): corta todo con RiotAuthError en vez de insistir', async () => {
    const { fake, collector } = await setup();
    fake.routes.set(LADDER, {
      tier: 'CHALLENGER',
      queue: 'RANKED_SOLO_5x5',
      entries: [{ puuid: 'p1' }, { puuid: 'p2' }],
    });
    fake.routes.set(IDS('p1'), () => ({ status: 403 }));
    await collector.refreshLadders();
    await expect(collector.runOnce()).rejects.toBeInstanceOf(RiotAuthError);
    expect(fake.log.filter((l) => l.url.includes('/by-puuid/'))).toHaveLength(1); // no probó con p2
  });

  it('la escalera solo se refresca pasado el intervalo (o forzándola)', async () => {
    const { fake, collector, hits } = await setup({ ladderRefreshMs: 60_000 });
    fake.routes.set(LADDER, {
      tier: 'CHALLENGER',
      queue: 'RANKED_SOLO_5x5',
      entries: [{ puuid: 'p1' }],
    });
    await collector.refreshLadders();
    await collector.refreshLadders();
    expect(hits(LADDER)).toBe(1);
    await collector.refreshLadders(undefined, true);
    expect(hits(LADDER)).toBe(2); // (el cliente cachea por TTL, pero el recolector sí volvió a pedirla)
  });

  it('abortar con Ctrl+C termina la partida en curso y deja los agregados al día', async () => {
    const ctl = new AbortController();
    const { fake, store, collector } = await setup();
    fake.routes.set(LADDER, {
      tier: 'CHALLENGER',
      queue: 'RANKED_SOLO_5x5',
      entries: [{ puuid: 'p1' }, { puuid: 'p2' }],
    });
    fake.routes.set(IDS('p1'), ['M1']);
    fake.routes.set(IDS('p2'), ['M5']);
    fake.routes.set(M('M1'), () => (ctl.abort(), { status: 200, body: apMatch('M1') }));
    fake.routes.set(M('M5'), apMatch('M5'));
    fake.routes.set(TL('M1'), tl());
    await collector.refreshLadders();
    await collector.runOnce(ctl.signal);
    expect(store.hasMatch('M5')).toBe(false); // ya no siguió con el 2.º jugador
    expect(store.summary().matches).toBeLessThanOrEqual(1);
  });

  it('run(): sin jugadores pendientes espera y vuelve a mirar; se detiene al abortar', async () => {
    const ctl = new AbortController();
    let sleeps = 0;
    const { fake, collector } = await setup({
      sleep: async () => {
        if (++sleeps >= 2) ctl.abort();
      },
    });
    fake.routes.set(LADDER, { tier: 'CHALLENGER', queue: 'RANKED_SOLO_5x5', entries: [] });
    await collector.run(ctl.signal, 1);
    expect(sleeps).toBe(2);
  });

  it('agrega por lotes (cada N partidas) para no recalcular de más', async () => {
    const { fake, store, collector } = await setup({ aggregateEvery: 2 });
    fake.routes.set(LADDER, {
      tier: 'CHALLENGER',
      queue: 'RANKED_SOLO_5x5',
      entries: [{ puuid: 'p1' }],
    });
    fake.routes.set(IDS('p1'), ['A1', 'A2', 'A3']);
    for (const id of ['A1', 'A2', 'A3']) {
      fake.routes.set(M(id), apMatch(id));
      fake.routes.set(TL(id), tl());
    }
    await collector.refreshLadders();
    await collector.runOnce();
    expect(store.total(G).games).toBe(3); // el último lote se vuelca al terminar la pasada
  });
});
