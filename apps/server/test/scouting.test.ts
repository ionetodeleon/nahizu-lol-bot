import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LivePlayer, LiveSnapshot, ScoutedPlayer } from '@lolcoach/shared';
import { loadConfig } from '../src/config';
import { RiotApiError, RiotAuthError, RiotClient } from '../src/riot/client';
import { RiotApi } from '../src/riot/endpoints';
import { ScoutingService, type ScoutApi } from '../src/scouting/service';
import { StateStore } from '../src/state';
import { startFakeRiot, type FakeRiot } from './helpers/fake-riot';

const config = loadConfig({ MOCK: '1' });
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

const player = (
  name: string,
  championId: number,
  team: 'ORDER' | 'CHAOS',
  over: Partial<LivePlayer> = {},
): LivePlayer => ({
  name,
  championId,
  championName: `C${championId}`,
  team,
  level: 5,
  position: '',
  kills: 0,
  deaths: 0,
  assists: 0,
  creepScore: 0,
  isDead: false,
  items: [],
  spells: ['', ''],
  isBot: false,
  isActive: false,
  ...over,
});
const snap = (players: LivePlayer[]): LiveSnapshot => ({
  gameTime: 120,
  gameMode: 'CLASSIC',
  mapNumber: 11,
  activePlayer: {
    name: 'yo#LAS',
    level: 5,
    currentGold: 500,
    runeIds: [],
    stats: {},
    abilityRanks: {},
  },
  players,
  events: [],
});
const GAME = () =>
  snap([
    player('yo#LAS', 1, 'ORDER', { isActive: true }),
    player('Rival Uno#LAS', 10, 'CHAOS'),
    player('Rival Dos#LAS', 20, 'CHAOS'),
    player('Bot', 30, 'CHAOS', { isBot: true }),
    player('SinTag', 40, 'CHAOS'),
  ]);

function fakeApi(over: Partial<ScoutApi> = {}) {
  const win = (puuid: string, championId: number, w: boolean) => ({
    metadata: { matchId: 'x' },
    info: {
      gameVersion: '16.23',
      queueId: 420,
      gameDuration: 1800,
      participants: [
        {
          participantId: 1,
          puuid,
          championId,
          championName: 'X',
          teamId: 100,
          teamPosition: '',
          win: w,
          summoner1Id: 4,
          summoner2Id: 14,
          perks: { statPerks: { defense: 1, flex: 1, offense: 1 }, styles: [] },
        },
      ],
    },
  });
  const api: ScoutApi = {
    account: vi.fn(async (_p, name) => ({ puuid: `puuid-${name}` })),
    leagueEntries: vi.fn(async () => [
      {
        queueType: 'RANKED_FLEX_SR',
        tier: 'IRON',
        rank: 'IV',
        leaguePoints: 0,
        wins: 1,
        losses: 1,
        hotStreak: false,
      },
      {
        queueType: 'RANKED_SOLO_5x5',
        tier: 'GOLD',
        rank: 'II',
        leaguePoints: 54,
        wins: 28,
        losses: 12,
        hotStreak: false,
      },
    ]),
    masteryOne: vi.fn(async (_p, _u, championId) => ({
      championId,
      championPoints: 150_000,
      championLevel: 7,
    })),
    masteryTop: vi.fn(async (_p, _u) => [
      { championId: 10, championPoints: 150_000 },
      { championId: 99, championPoints: 20_000 },
    ]),
    activeGame: vi.fn(async () => null),
    recentMatchIds: vi.fn(async () => ['m1', 'm2', 'm3', 'm4']),
    scoutMatch: vi.fn(async (_p, id) => win('puuid-Rival Uno', 10, id !== 'm4') as never),
    ...over,
  };
  return api;
}

function harness(
  api: ScoutApi | undefined,
  over: Partial<ConstructorParameters<typeof ScoutingService>[0]> = {},
) {
  const state = new StateStore(config);
  state.setSummoner({
    summonerId: 1,
    puuid: 'mi-puuid',
    gameName: 'yo',
    tagLine: 'LAS',
    summonerLevel: 30,
  });
  const seen: ScoutedPlayer[][] = [];
  const orig = state.setScouting.bind(state);
  state.setScouting = (p) => (seen.push(p), orig(p));
  const warn = vi.fn();
  const svc = new ScoutingService({
    api,
    state,
    platform: () => 'la2',
    champions: () => undefined,
    log: { info: () => {}, warn },
    ...over,
  });
  return { state, svc, seen, warn };
}

describe('ScoutingService', () => {
  it('solo consulta rivales con Riot ID visible (nada de bots ni nombres sin tag)', async () => {
    const api = fakeApi();
    const h = harness(api);
    h.svc.onSnapshot(GAME());
    await tick();
    expect(h.state.scouting.map((p) => p.name)).toEqual(['Rival Uno#LAS', 'Rival Dos#LAS']);
    expect(api.account).toHaveBeenCalledTimes(2);
  });

  it('por etapas: primero pendiente, luego rango y maestría, al final partidas recientes y etiquetas', async () => {
    const h = harness(fakeApi());
    h.svc.onSnapshot(GAME());
    expect(h.seen[0]!.every((p) => p.status === 'pending')).toBe(true);
    await tick(60);
    const statuses = h.seen.flatMap((s) => s.map((p) => p.status));
    expect(statuses).toContain('partial');
    const one = h.state.scouting[0]!;
    expect(one.status).toBe('done');
    expect(one.rank).toMatchObject({ tier: 'GOLD', division: 'II', wins: 28 });
    expect(one.mastery).toMatchObject({ points: 150_000, topRank: 1 });
    expect(one.recent).toMatchObject({ games: 4, wins: 3, onChampion: 4 });
    expect(one.tags.map((t) => t.id)).toEqual(expect.arrayContaining(['otp', 'smurf']));
  });

  it('con spectator usa los PUUID de la partida y se ahorra la consulta de cuenta', async () => {
    const api = fakeApi({
      activeGame: vi.fn(async () => ({
        participants: [
          { puuid: 'mi-puuid', teamId: 100, championId: 1 },
          { puuid: 'sp-10', teamId: 200, championId: 10 },
          { puuid: 'sp-20', teamId: 200, championId: 20 },
        ],
      })),
    });
    const h = harness(api);
    h.svc.onSnapshot(GAME());
    await tick(60);
    expect(api.account).not.toHaveBeenCalled();
    expect(api.leagueEntries).toHaveBeenCalledWith('la2', 'sp-10');
  });

  it('el mismo conjunto de rivales no se vuelve a consultar con cada snapshot', async () => {
    const api = fakeApi();
    const h = harness(api);
    for (let i = 0; i < 5; i++) h.svc.onSnapshot(GAME());
    await tick(60);
    expect(api.account).toHaveBeenCalledTimes(2);
  });

  it('al terminar la partida se limpia', async () => {
    const h = harness(fakeApi());
    h.svc.onSnapshot(GAME());
    await tick(60);
    h.svc.onSnapshot(null);
    expect(h.state.scouting).toEqual([]);
  });

  it('un jugador que falla no tira a los demás ni al server', async () => {
    const api = fakeApi({
      leagueEntries: vi.fn(async (_p, puuid) => {
        if (puuid.includes('Dos')) throw new Error('500');
        return [
          {
            queueType: 'RANKED_SOLO_5x5',
            tier: 'GOLD',
            rank: 'I',
            leaguePoints: 1,
            wins: 100,
            losses: 100,
            hotStreak: false,
          },
        ];
      }),
    });
    const h = harness(api);
    h.svc.onSnapshot(GAME());
    await tick(60);
    expect(h.state.scouting.find((p) => p.name.startsWith('Rival Uno'))!.status).toBe('done');
    expect(h.state.scouting.find((p) => p.name.startsWith('Rival Dos'))).toMatchObject({
      status: 'error',
    });
  });

  it('key inválida: todos quedan en error con el motivo (no se reintenta en bucle)', async () => {
    const api = fakeApi({
      account: vi.fn(async () => {
        throw new RiotAuthError(403, 'h', '/p');
      }),
    });
    const h = harness(api);
    h.svc.onSnapshot(GAME());
    await tick(60);
    expect(h.state.scouting.every((p) => p.status === 'error' && /key/.test(p.error ?? ''))).toBe(
      true,
    );
  });

  it('un 404 al buscar la cuenta dice quién lo rechazó: el proxy o Riot', async () => {
    const proxy = harness(
      fakeApi({
        account: vi.fn(async () => {
          throw new RiotApiError(
            404,
            'americas',
            '/riot/account/x',
            'Ese pedido no está permitido en el proxy.',
          );
        }),
      }),
    );
    proxy.svc.onSnapshot(GAME());
    await tick(60);
    expect(proxy.state.scouting.some((p) => /proxy no permite/.test(p.error ?? ''))).toBe(true);
    const riot = harness(
      fakeApi({
        account: vi.fn(async () => {
          throw new RiotApiError(404, 'americas', '/riot/account/x', 'Riot no encontró lo pedido.');
        }),
      }),
    );
    riot.svc.onSnapshot(GAME());
    await tick(60);
    expect(riot.state.scouting.some((p) => /Riot no encontró .+#/.test(p.error ?? ''))).toBe(true);
  });

  it('sin key de Riot no hace nada', async () => {
    const h = harness(undefined);
    h.svc.onSnapshot(GAME());
    await tick();
    expect(h.state.scouting).toEqual([]);
  });

  it('si fallan las partidas recientes, queda lo ya mostrado (rango y maestría)', async () => {
    const h = harness(
      fakeApi({
        recentMatchIds: vi.fn(async () => {
          throw new Error('429');
        }),
      }),
    );
    h.svc.onSnapshot(GAME());
    await tick(60);
    const p = h.state.scouting[0]!;
    expect(p.status).toBe('partial');
    expect(p.rank).not.toBeNull();
  });
});

describe('endpoints de scouting contra un Riot falso', () => {
  let fake: FakeRiot | undefined;
  let client: RiotClient | undefined;
  afterEach(async () => {
    await client?.stop();
    await fake?.close();
  });
  it('arman las rutas correctas, con la key en el header y prioridad de scouting', async () => {
    fake = await startFakeRiot();
    client = new RiotClient({
      apiKey: 'KEY',
      baseUrl: () => `http://127.0.0.1:${fake!.port}`,
      limits: { perShortWindow: 50, perLongWindow: 1000, shortWindowMs: 100, longWindowMs: 10_000 },
    });
    const api = new RiotApi(client);
    fake.routes.set('/riot/account/v1/accounts/by-riot-id/Hide%20on%20bush/KR1', { puuid: 'abc' });
    fake.routes.set('/lol/league/v4/entries/by-puuid/abc', [
      {
        queueType: 'RANKED_SOLO_5x5',
        tier: 'GOLD',
        rank: 'II',
        leaguePoints: 5,
        wins: 1,
        losses: 1,
      },
    ]);
    fake.routes.set('/lol/champion-mastery/v4/champion-masteries/by-puuid/abc/by-champion/777', {
      championId: 777,
      championPoints: 12,
      championLevel: 3,
    });
    fake.routes.set('/lol/spectator/v5/active-games/by-summoner/abc', {
      participants: [{ puuid: 'abc', teamId: 100, championId: 777 }],
    });
    expect(await api.account('la2', 'Hide on bush', 'KR1')).toEqual({ puuid: 'abc' });
    expect((await api.leagueEntries('la2', 'abc'))![0]).toMatchObject({
      tier: 'GOLD',
      hotStreak: false,
    });
    expect(await api.masteryOne('la2', 'abc', 777)).toMatchObject({ championPoints: 12 });
    expect((await api.activeGame('la2', 'abc'))!.participants[0]).toMatchObject({
      championId: 777,
    });
    expect(fake.log.every((l) => l.token === 'KEY')).toBe(true);
  });
  it('un jugador sin maestría o fuera de partida es null, no un error', async () => {
    fake = await startFakeRiot();
    client = new RiotClient({ apiKey: 'KEY', baseUrl: () => `http://127.0.0.1:${fake!.port}` });
    const api = new RiotApi(client);
    expect(await api.activeGame('la2', 'nadie')).toBeNull(); // 404
    expect(await api.masteryOne('la2', 'nadie', 1)).toBeNull();
  });
});

describe('ScoutingService — aliados y posiciones', () => {
  it('también consulta a los aliados con nombre visible (nunca a vos), los marca y guarda en qué posición jugaron', async () => {
    const api = fakeApi({
      scoutMatch: vi.fn(
        async (_p, id) =>
          ({
            metadata: { matchId: id },
            info: {
              gameVersion: '16.23',
              queueId: 420,
              gameDuration: 1800,
              participants: [
                {
                  participantId: 1,
                  puuid: id.startsWith('m') ? 'puuid-Aliado Uno' : 'x',
                  championId: 10,
                  championName: 'X',
                  teamId: 100,
                  teamPosition: 'MIDDLE',
                  win: true,
                  summoner1Id: 4,
                  summoner2Id: 14,
                  perks: { statPerks: { defense: 1, flex: 1, offense: 1 }, styles: [] },
                },
              ],
            },
          }) as never,
      ),
    });
    const h = harness(api);
    h.svc.onSnapshot(
      snap([
        player('yo#LAS', 1, 'ORDER', { isActive: true }),
        player('Aliado Uno#LAS', 10, 'ORDER', { position: 'top' }),
        player('Rival Uno#LAS', 20, 'CHAOS', { position: 'middle' }),
      ]),
    );
    await tick(80);
    const names = h.state.scouting.map((p) => `${p.side}:${p.name}`);
    expect(names).toEqual(['enemy:Rival Uno#LAS', 'ally:Aliado Uno#LAS']);
    const ally = h.state.scouting.find((p) => p.side === 'ally')!;
    expect(ally.position).toBe('top');
    expect(ally.recent?.roles).toEqual({ MIDDLE: 4 }); // jugaba de mid y hoy está de top
    expect(api.account).toHaveBeenCalledTimes(2); // yo no
  });
});
