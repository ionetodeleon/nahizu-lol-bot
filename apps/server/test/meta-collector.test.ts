import { afterEach, describe, expect, it } from 'vitest';
import { CHAMPION_MAP, INDEX } from '../../../packages/shared/test/helpers/catalog';
import { openMemoryDb } from '../src/db';
import { MetaCollector, type CollectorOptions } from '../src/meta/collector';
import { MetaStore } from '../src/meta/store';
import { RiotAuthError, RiotClient } from '../src/riot/client';
import { RiotApi } from '../src/riot/endpoints';
import { formatProgress } from '../src/meta/collector';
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
const MASTERY = (p: string) => `/lol/champion-mastery/v4/champion-masteries/by-puuid/${p}/top`;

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
    fake.routes.set(MASTERY('p1'), [{ championId: 777, championPoints: 90_000 }]); // es de Yone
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

describe('MetaCollector — eficiencia (filtro por maestría, parche, paralelismo)', () => {
  const ladder = (puuids: string[]) => ({
    tier: 'CHALLENGER',
    queue: 'RANKED_SOLO_5x5',
    entries: puuids.map((puuid) => ({ puuid })),
  });

  it('con META_CHAMPIONS solo se bajan partidas de jugadores que juegan esos campeones; los demás no gastan ni un pedido de partidas', async () => {
    const { fake, store, collector, hits } = await setup({ champions: new Set([777, 360]) });
    fake.routes.set(LADDER, ladder(['yone', 'ninguno', 'samira']));
    fake.routes.set(MASTERY('yone'), [
      { championId: 777, championPoints: 300_000 },
      { championId: 1, championPoints: 20_000 },
    ]);
    fake.routes.set(MASTERY('ninguno'), [
      { championId: 1, championPoints: 100_000 },
      { championId: 2, championPoints: 90_000 },
    ]);
    fake.routes.set(MASTERY('samira'), [
      { championId: 5, championPoints: 100 },
      { championId: 360, championPoints: 80 },
    ]); // 2.º
    fake.routes.set(IDS('yone'), ['A1']);
    fake.routes.set(IDS('samira'), ['A2']);
    fake.routes.set(IDS('ninguno'), ['NUNCA']);
    for (const id of ['A1', 'A2']) {
      fake.routes.set(M(id), apMatch(id));
      fake.routes.set(TL(id), tl());
    }
    await collector.refreshLadders();
    await collector.runOnce();
    expect(hits(IDS('ninguno'))).toBe(0); // 0 pedidos de partidas para quien no juega los campeones
    expect(hits(M('NUNCA'))).toBe(0);
    expect(collector.stats).toMatchObject({ masteryChecked: 3, playersUseful: 2, players: 2 });
    expect(store.masteryCounts()).toEqual({ evaluated: 3, useful: 2, pending: 0 });
  });

  it('los OTP van primero: más arriba en su maestría y con más peso de sus puntos = más prioridad', async () => {
    const { fake, collector } = await setup({ champions: new Set([777]) });
    fake.routes.set(LADDER, ladder(['ocasional', 'otp']));
    fake.routes.set(MASTERY('ocasional'), [
      { championId: 1, championPoints: 500_000 },
      { championId: 777, championPoints: 20_000 },
    ]); // 2.º, poco peso
    fake.routes.set(MASTERY('otp'), [
      { championId: 777, championPoints: 400_000 },
      { championId: 1, championPoints: 10_000 },
    ]); // 1.º, casi todo
    fake.routes.set(IDS('ocasional'), []);
    fake.routes.set(IDS('otp'), []);
    await collector.refreshLadders();
    await collector.runOnce();
    const order = fake.log
      .filter((l) => l.url.includes('/by-puuid/') && l.url.includes('/ids'))
      .map((l) => (l.url.includes('/otp/') ? 'otp' : 'ocasional'));
    expect(order).toEqual(['otp', 'ocasional']);
  });

  it('la evaluación se guarda: una segunda pasada no vuelve a pedir la maestría ni a bajar a los que no sirven', async () => {
    const { fake, collector, hits } = await setup({ champions: new Set([777]) });
    fake.routes.set(LADDER, ladder(['a', 'b']));
    fake.routes.set(MASTERY('a'), [{ championId: 777, championPoints: 1000 }]);
    fake.routes.set(MASTERY('b'), [{ championId: 1, championPoints: 1000 }]);
    fake.routes.set(IDS('a'), []);
    await collector.refreshLadders();
    await collector.runOnce();
    await collector.runOnce();
    expect(hits(MASTERY('a'))).toBe(1);
    expect(hits(MASTERY('b'))).toBe(1);
    expect(hits(IDS('b'))).toBe(0);
  });

  it('si cambian los campeones de interés, se vuelve a evaluar a todos', async () => {
    const { fake, store, collector } = await setup({ champions: new Set([777]) });
    fake.routes.set(LADDER, ladder(['a']));
    fake.routes.set(MASTERY('a'), [{ championId: 360, championPoints: 1000 }]); // juega Samira, no Yone
    fake.routes.set(IDS('a'), []);
    await collector.refreshLadders();
    await collector.runOnce();
    expect(store.masteryCounts().useful).toBe(0);
    const again = new MetaCollector({
      api: new (await import('../src/riot/endpoints')).RiotApi(client!),
      store,
      log: { info() {}, warn() {}, debug() {} },
      platforms: ['la2'],
      tiers: ['challenger'],
      champions: new Set([360]),
      currentPatch: () => '16.23',
      items: INDEX,
      championsMap: CHAMPION_MAP,
      recheckMs: -1,
    });
    expect(store.masteryCounts().pending).toBe(1); // reiniciado
    await again.runOnce();
    expect(store.masteryCounts().useful).toBe(1);
  });

  it('un error al evaluar la maestría de un jugador no traba el lote ni corta la recolección', async () => {
    const { fake, collector } = await setup({ champions: new Set([777]) });
    fake.routes.set(LADDER, ladder(['roto', 'bueno']));
    fake.routes.set(MASTERY('roto'), () => ({ status: 500 }));
    fake.routes.set(MASTERY('bueno'), [{ championId: 777, championPoints: 1000 }]);
    fake.routes.set(IDS('bueno'), []);
    await collector.refreshLadders();
    await collector.runOnce();
    expect(collector.stats.errors).toBe(1);
    expect(collector.stats.playersUseful).toBe(1);
  });

  it('la lista viene del más nuevo al más viejo: al llegar a un parche anterior se corta, sin pedir el resto, y se aprende el final del parche anterior', async () => {
    const { fake, store, collector, hits } = await setup();
    fake.routes.set(LADDER, ladder(['p1']));
    fake.routes.set(IDS('p1'), ['NUEVA', 'VIEJA1', 'VIEJA2', 'VIEJA3']);
    fake.routes.set(M('NUEVA'), apMatch('NUEVA', { created: 2_000_000 }));
    fake.routes.set(M('VIEJA1'), apMatch('VIEJA1', { version: '16.22.9.9', created: 1_500_000 }));
    fake.routes.set(TL('NUEVA'), tl());
    await collector.refreshLadders();
    await collector.runOnce();
    expect(hits(M('VIEJA1'))).toBe(1);
    expect(hits(M('VIEJA2'))).toBe(0);
    expect(hits(M('VIEJA3'))).toBe(0);
    expect(collector.stats.matchesSpared).toBe(2);
    expect(store.kvGet('oldpatch_end:la2')).toBe('1500000');
  });

  it('startTime: pide ids solo desde el final del parche anterior (más nuevo que el límite por antigüedad)', async () => {
    const day = 24 * 3_600_000;
    const now = 100 * day;
    const { fake, store, collector } = await setup({ now: () => now, maxAgeDays: 14 });
    fake.routes.set(LADDER, ladder(['p1']));
    fake.routes.set(IDS('p1'), []);
    await collector.refreshLadders();
    await collector.collectPlayer('la2', 'p1');
    expect(fake.log.at(-1)?.url).toContain(
      `startTime=${Math.floor((now - 14 * day) / 1000)}&`.replace('&', ''),
    ); // sin parche aprendido: límite por antigüedad
    store.kvSet('oldpatch_end:la2', String(95 * day)); // el parche anterior terminó hace 5 días
    await collector.collectPlayer('la2', 'p1');
    expect(fake.log.at(-1)?.url).toContain(`startTime=${Math.floor((95 * day + 1) / 1000)}`);
    expect(fake.log.at(-1)?.url).toContain('queue=420'); // y siempre solo ranked solo/duo
    store.kvSet('oldpatch_end:la2', String(10 * day)); // un parche viejísimo: manda el límite por antigüedad
    await collector.collectPlayer('la2', 'p1');
    expect(fake.log.at(-1)?.url).toContain(`startTime=${Math.floor((now - 14 * day) / 1000)}`);
  });

  it('las plataformas trabajan EN PARALELO, cada una con su cola (no una detrás de la otra)', async () => {
    const { fake, store, collector } = await setup({ platforms: ['la2', 'kr'], aggregateEvery: 1 });
    // Mismo servidor falso para todo: se distingue por jugador. Cada partida tarda 120 ms.
    fake.routes.set(LADDER, ladder(['la-p', 'kr-p']));
    fake.routes.set(IDS('la-p'), ['L1', 'L2']);
    fake.routes.set(IDS('kr-p'), ['K1', 'K2']);
    for (const id of ['L1', 'L2', 'K1', 'K2']) {
      fake.routes.set(M(id), () => ({ status: 200, body: apMatch(id), delayMs: 120 }));
      fake.routes.set(TL(id), tl());
    }
    await collector.refreshLadders();
    // Cada plataforma tiene sus jugadores (la lista de la escalera es la misma en el servidor falso: se reparte a mano).
    store.upsertPlayers('la2', 'CHALLENGER', ['la-p']);
    store.upsertPlayers('kr', 'CHALLENGER', ['kr-p']);
    const t0 = Date.now();
    await collector.runOnce();
    const elapsed = Date.now() - t0;
    // En serie serían ≥ 4 × 120 = 480 ms solo de partidas (más ladder y demás); en paralelo, ~240 ms.
    expect(store.hasMatch('L1') && store.hasMatch('K1')).toBe(true);
    expect(elapsed).toBeLessThan(430);
  });

  it('muestra el avance por campeón ("Yone 12/30 · Samira 7/30") contra la muestra mínima', async () => {
    const { fake, store, collector } = await setup({ champions: new Set([777, 360]) });
    store.upsertPlayers('la2', 'CHALLENGER', ['p1']);
    store.setMastery('la2', 'p1', { useful: true, priority: 1 });
    fake.routes.set(IDS('p1'), ['A1', 'A2']);
    for (const id of ['A1', 'A2']) {
      fake.routes.set(M(id), apMatch(id));
      fake.routes.set(TL(id), tl());
    }
    await collector.runOnce();
    const rows = collector.progress();
    expect(rows.find((r) => r.championId === 777)).toMatchObject({
      name: 'Yone',
      role: 'MIDDLE',
      games: 2,
      minSample: 1,
    });
    expect(rows.find((r) => r.championId === 360)).toMatchObject({ games: 0, role: null });
    expect(formatProgress(rows)).toMatch(/^Yone 2\/1 \(MIDDLE\) · /);
  });
});

describe('MetaCollector: perfiles (estándar y Meta Korea)', () => {
  const PROFILES = {
    standardMinTier: 'EMERALD' as const,
    standardPlatforms: ['la2' as const],
    highEloPlatforms: ['la2' as const],
    highEloShare: 0.5,
  };
  const PAGE = (tier: string, d: string) => `/lol/league/v4/entries/RANKED_SOLO_5x5/${tier}/${d}`;
  const APEX = (t: string) => `/lol/league/v4/${t}leagues/by-queue/RANKED_SOLO_5x5`;

  it('a qué perfiles sirve cada jugador según su liga y plataforma', async () => {
    const { collector } = await setup({
      platforms: ['la2', 'kr'],
      profiles: { ...PROFILES, standardPlatforms: ['la2', 'kr'], highEloPlatforms: ['kr'] },
    });
    expect(collector.profilesFor('la2', 'EMERALD')).toEqual(['standard']);
    expect(collector.profilesFor('la2', 'GOLD')).toEqual([]);
    expect(collector.profilesFor('la2', 'MASTER')).toEqual(['standard']);
    expect(collector.profilesFor('kr', 'MASTER')).toEqual(['standard', 'high_elo']);
    expect(collector.profilesFor('kr', 'DIAMOND')).toEqual(['standard']);
  });

  it('pide las ligas con divisiones por páginas (Esmeralda+), no las de abajo, y vuelve a pedir otra página al agotarse los jugadores', async () => {
    const { fake, store, collector, hits } = await setup({
      profiles: PROFILES,
      cellRefillBelow: 1,
    });
    for (const t of ['challenger', 'grandmaster', 'master'])
      fake.routes.set(APEX(t), { tier: t.toUpperCase(), queue: 'RANKED_SOLO_5x5', entries: [] });
    fake.routes.set(PAGE('EMERALD', 'IV'), [{ puuid: 'e1' }, { puuid: 'e2' }]);
    await collector.refreshLadder('la2');
    expect(hits(PAGE('EMERALD', 'IV'))).toBe(1);
    expect(hits(PAGE('DIAMOND', 'I'))).toBe(1);
    expect(hits(PAGE('GOLD', 'I'))).toBe(0); // por debajo del mínimo: no se pide
    expect(store.duePlayers('la2', -1, 10).map((p) => p.puuid)).toEqual(['e1', 'e2']);
    expect(store.cell('la2', 'EMERALD', 'IV').nextPage).toBe(2);
  });

  it('una partida de un jugador de Esmeralda cuenta solo para el estándar; la de un Master, también para Meta Korea', async () => {
    const { fake, store, collector } = await setup({ profiles: PROFILES });
    fake.routes.set(APEX('master'), {
      tier: 'MASTER',
      queue: 'RANKED_SOLO_5x5',
      entries: [{ puuid: 'm1' }],
    });
    for (const t of ['challenger', 'grandmaster'])
      fake.routes.set(APEX(t), { tier: t.toUpperCase(), queue: 'RANKED_SOLO_5x5', entries: [] });
    fake.routes.set(PAGE('EMERALD', 'IV'), [{ puuid: 'e1' }]);
    fake.routes.set(IDS('e1'), ['ME']);
    fake.routes.set(IDS('m1'), ['ME', 'MM']);
    fake.routes.set(M('ME'), apMatch('ME'));
    fake.routes.set(M('MM'), apMatch('MM'));
    for (const id of ['ME', 'MM']) fake.routes.set(TL(id), tl());
    await collector.refreshLadder('la2');
    await collector.runOncePlatform('la2');
    // ME la bajó Esmeralda (estándar) y Master la volvió a ver (se copia a Meta Korea sin pedirla de nuevo); MM es de Master (los dos).
    expect(store.total({ ...G, profile: 'standard' }).games).toBe(2);
    expect(store.total({ ...G, profile: 'high_elo' }).games).toBe(2);
    expect(collector.stats.byProfile.standard).toBeGreaterThan(0);
  });
});

describe('MetaCollector — modos de juego', () => {
  const ladder = {
    tier: 'CHALLENGER',
    queue: 'RANKED_SOLO_5x5',
    entries: [{ puuid: 'p1', leaguePoints: 900 }],
  };

  it('con el reparto en ARAM pide las partidas de esa cola, las guarda con rol ALL en el perfil aram y descarta otras colas', async () => {
    const { fake, store, collector } = await setup({ modes: { aram: 1 } });
    fake.routes.set(LADDER, ladder);
    fake.routes.set(IDS('p1'), ['A1', 'A2', 'R1']);
    const aram = (id: string) =>
      mkMatch({ id, queue: 450, duration: 900, participants: apMatch('x').info.participants });
    fake.routes.set(M('A1'), aram('A1'));
    fake.routes.set(M('A2'), aram('A2'));
    fake.routes.set(M('R1'), apMatch('R1')); // una partida de ranked: no es ARAM
    for (const id of ['A1', 'A2']) fake.routes.set(TL(id), tl());

    await collector.refreshLadders();
    await collector.runOnce();

    const yone = { patch: '16.23', championId: 777, role: 'ALL', profile: 'aram' as const };
    expect(store.total(yone).games).toBe(2);
    expect(store.total({ ...G, profile: 'standard' }).games).toBe(0);
    expect(collector.stats.byProfile.aram).toBe(2);
    expect(collector.stats.matchesSkipped).toBe(1); // R1: cola equivocada
    // Sin filtro de liga ni de campeón: entran los 10 participantes (los de ambos equipos).
    expect(store.total({ ...yone, championId: 134 }).games).toBe(2);
  });

  it('los modos sin escalera usan como candidatos a los jugadores vistos en partidas del modo (semillas) y cuentan por modo', async () => {
    const { fake, store, collector } = await setup({ modes: { aram: 1 } });
    fake.routes.set(LADDER, ladder);
    fake.routes.set(IDS('p1'), []);
    store.addModeSeeds('la2', 'aram', ['s1']);
    fake.routes.set(IDS('s1'), ['A1']);
    fake.routes.set(
      M('A1'),
      mkMatch({
        id: 'A1',
        queue: 450,
        duration: 900,
        participants: apMatch('x').info.participants,
      }),
    );
    fake.routes.set(TL('A1'), tl());
    await collector.refreshLadders();
    await collector.runOnce();
    expect(collector.stats.modes.aram).toMatchObject({
      seedPlayers: 1,
      ladderPlayers: 0,
      matchesUsed: 1,
    });
    expect(store.nextModeSeeds('la2', 'aram', 12 * 3_600_000, 5)).not.toContain('s1'); // ya revisado
  });

  it('un modo sin jugadores propios (Caos) toma prestados los de ARAM para arrancar', async () => {
    const { fake, store, collector } = await setup({ modes: { mayhem: 1 } });
    fake.routes.set(LADDER, ladder);
    fake.routes.set(IDS('p1'), []);
    store.addModeSeeds('la2', 'aram', ['s1']);
    fake.routes.set(IDS('s1'), ['C1']);
    fake.routes.set(
      M('C1'),
      mkMatch({
        id: 'C1',
        queue: 2400,
        duration: 900,
        participants: apMatch('x').info.participants,
      }),
    );
    fake.routes.set(TL('C1'), tl());
    await collector.refreshLadders();
    await collector.runOnce();
    expect(collector.stats.modes.mayhem).toMatchObject({ seedPlayers: 1, matchesUsed: 1 });
    expect(collector.stats.byProfile.mayhem).toBe(1);
  });

  it('con el reparto en 0 todo va a la Grieta; con un modo que no devuelve partidas se apaga un rato', async () => {
    const off = await setup({ modes: {} });
    off.fake.routes.set(LADDER, ladder);
    off.fake.routes.set(IDS('p1'), ['M1']);
    off.fake.routes.set(M('M1'), apMatch('M1'));
    off.fake.routes.set(TL('M1'), tl());
    await off.collector.refreshLadders();
    await off.collector.runOnce();
    expect(off.store.total({ ...G, profile: 'standard' }).games).toBe(1);
    expect(off.collector.stats.byProfile.aram).toBe(0);
  });
  it('descubre colas nuevas de un modo (por gameMode) y las suma sin tocar nada', async () => {
    const { fake, store, collector } = await setup({ modes: { arena: 1 } });
    store.addModeSeeds('la2', 'aram', ['s1']);
    fake.routes.set(IDS('s1'), ['X1', 'X2']);
    fake.routes.set(
      M('X1'),
      mkMatch({
        id: 'X1',
        queue: 1713,
        gameMode: 'CHERRY',
        participants: apMatch('x').info.participants,
      }),
    );
    fake.routes.set(
      M('X2'),
      mkMatch({
        id: 'X2',
        queue: 450,
        gameMode: 'ARAM',
        participants: apMatch('x').info.participants,
      }),
    );
    expect(collector.queuesOf('arena')).toEqual([1700, 1710, 1740]);
    const seen = await collector.discoverQueues('la2');
    expect(seen['1713']).toMatchObject({ mode: 'CHERRY', profile: 'arena', n: 1 });
    expect(seen['450']).toMatchObject({ profile: 'aram' });
    expect(collector.queuesOf('arena')).toEqual([1700, 1710, 1740, 1713]); // ahora también se recolecta
    expect(collector.queuesOf('aram')).toEqual([450]); // la 450 ya era conocida
    expect(store.hasMatch('X1')).toBe(false); // descubrir no guarda la partida
  });
  it('busca jugadores de un modo sin partidas entre las semillas de ARAM hasta encontrar quién lo juega', async () => {
    const { fake, store, collector } = await setup({ modes: { mayhem: 1 } });
    const seeds = Array.from({ length: 12 }, (_, i) => `a${i}`);
    store.addModeSeeds('la2', 'aram', seeds);
    for (const s of seeds) fake.routes.set(IDS(s), []); // ninguno juega Caos…
    fake.routes.set(IDS('a9'), ['K1']); // …salvo el décimo
    fake.routes.set(
      M('K1'),
      mkMatch({
        id: 'K1',
        queue: 2400,
        gameMode: 'KIWI',
        duration: 900,
        participants: apMatch('x').info.participants,
      }),
    );
    fake.routes.set(TL('K1'), tl());
    const used = await collector.huntMode('la2', 'mayhem');
    expect(used).toBe(1);
    expect(collector.stats.modes.mayhem.matchesUsed).toBe(1);
    expect(collector.stats.modes.mayhem.seedPlayers).toBeGreaterThanOrEqual(10);
    expect(collector.modeLastSeen().mayhem).toBeGreaterThan(0);
    // Un modo que ya tiene partidas no se vuelve a buscar.
    expect(await collector.huntMode('la2', 'mayhem')).toBe(0);
  });

  it('Arena toma la cola 1740 y no suma colas de Clash descubiertas por gameMode', async () => {
    const { fake, store, collector } = await setup({ modes: { arena: 1 } });
    expect(collector.queuesOf('arena')).toContain(1740);
    store.addModeSeeds('la2', 'aram', ['s1']);
    fake.routes.set(IDS('s1'), ['C1', 'C2']);
    fake.routes.set(
      M('C1'),
      mkMatch({
        id: 'C1',
        queue: 720,
        gameMode: 'ARAM',
        participants: apMatch('x').info.participants,
      }),
    );
    fake.routes.set(
      M('C2'),
      mkMatch({
        id: 'C2',
        queue: 741,
        gameMode: 'URF',
        participants: apMatch('x').info.participants,
      }),
    );
    await collector.discoverQueues('la2');
    expect(collector.queuesOf('aram')).toEqual([450]);
    expect(collector.queuesOf('urf')).toEqual([900, 1900, 1010]);
  });

  it('run(): si el descubrimiento no vio partidas recientes del modo (URF), no gasta pedidos buscando jugadores', async () => {
    const ctl = new AbortController();
    let sleeps = 0;
    const { fake, store, collector, hits } = await setup({
      modes: { urf: 1 },
      sleep: async () => {
        if (++sleeps >= 1) ctl.abort();
      },
    });
    const seeds = Array.from({ length: 40 }, (_, i) => `a${i}`);
    store.addModeSeeds('la2', 'aram', seeds);
    for (const sd of seeds) fake.routes.set(IDS(sd), []);
    fake.routes.set(LADDER, { tier: 'CHALLENGER', queue: 'RANKED_SOLO_5x5', entries: [] });
    await collector.run(ctl.signal, 1);
    expect(collector.huntSkipped).toContain('la2:urf');
    // Solo miró los 5 del descubrimiento; la búsqueda (hasta 80 jugadores prestados de ARAM) no corrió.
    expect(seeds.reduce((a, sd) => a + hits(IDS(sd)), 0)).toBeLessThanOrEqual(12);
  });

  it('el descubrimiento pide los ids SIN filtro de cola (si no, solo vería solo/dúo y nunca Caos)', async () => {
    const { fake, store, collector } = await setup({ modes: { mayhem: 1 } });
    store.addModeSeeds('la2', 'aram', ['s1']);
    fake.routes.set(IDS('s1'), ['K1']);
    fake.routes.set(
      M('K1'),
      mkMatch({
        id: 'K1',
        queue: 2400,
        gameMode: 'KIWI',
        participants: apMatch('x').info.participants,
      }),
    );
    const seen = await collector.discoverQueues('la2');
    expect(seen['2400']).toMatchObject({ mode: 'KIWI', profile: 'mayhem' });
    const idsCall = fake.log.find((l) => l.url.split('?')[0] === IDS('s1'));
    expect(idsCall?.url).not.toMatch(/queue=/);
  });

  it('colas activas (META_ACTIVE_QUEUES): el modo nunca se saltea aunque el descubrimiento no lo vea', async () => {
    const ctl = new AbortController();
    let sleeps = 0;
    const { fake, store, collector } = await setup({
      modes: { mayhem: 1 },
      activeQueues: [2400],
      sleep: async () => {
        if (++sleeps >= 1) ctl.abort();
      },
    });
    const seeds = Array.from({ length: 12 }, (_, i) => `a${i}`);
    store.addModeSeeds('la2', 'aram', seeds);
    for (const sd of seeds) fake.routes.set(IDS(sd), []);
    fake.routes.set(LADDER, { tier: 'CHALLENGER', queue: 'RANKED_SOLO_5x5', entries: [] });
    expect(collector.isActive('mayhem')).toBe(true);
    await collector.run(ctl.signal, 1);
    expect(collector.huntSkipped).not.toContain('la2:mayhem');
    expect(collector.stats.modes.mayhem.seedPlayers).toBeGreaterThanOrEqual(10); // se buscó con presupuesto
  });

  it('modo activo: si la cola esperada no devuelve nada, lo encuentra por gameMode con otro queueId', async () => {
    const { fake, store, collector } = await setup({ modes: { mayhem: 1 }, activeQueues: [2400] });
    store.addModeSeeds('la2', 'aram', ['a0', 'a1']);
    fake.routes.set(IDS('a0'), []);
    fake.routes.set(IDS('a1'), ['K9']);
    fake.routes.set(
      M('K9'),
      mkMatch({
        id: 'K9',
        queue: 2450,
        gameMode: 'KIWI',
        duration: 900,
        participants: apMatch('x').info.participants,
      }),
    );
    fake.routes.set(TL('K9'), tl());
    // (el servidor falso ignora el filtro de cola, así que se prueba directo el respaldo por gameMode)
    const used = await (
      collector as unknown as {
        huntByGameMode: (p: string, m: string, ids: string[]) => Promise<number>;
      }
    ).huntByGameMode('la2', 'mayhem', ['a0', 'a1']);
    expect(used).toBe(1);
    expect(collector.queuesOf('mayhem')).toEqual([2400, 2450]); // aprendió el queueId real
  });

  it('semillas extra (META_EXTRA_SEEDS) se prueban primero para un modo sin partidas', async () => {
    const { fake, collector } = await setup({
      modes: { mayhem: 1 },
      extraSeeds: [{ platform: 'la2', puuid: 'yo' }],
    });
    fake.routes.set(IDS('yo'), ['K2']);
    fake.routes.set(
      M('K2'),
      mkMatch({
        id: 'K2',
        queue: 2400,
        gameMode: 'KIWI',
        duration: 900,
        participants: apMatch('x').info.participants,
      }),
    );
    fake.routes.set(TL('K2'), tl());
    expect(await collector.huntMode('la2', 'mayhem')).toBe(1);
  });
});
