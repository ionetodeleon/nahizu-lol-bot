import { describe, expect, it } from 'vitest';
import type { DdragonLocaleData, ServerEvent } from '@lolcoach/shared';
import { loadConfig } from '../src/config';
import { loadScenario } from '../src/mock/fixture';
import { MockService } from '../src/mock/service';
import { GamePipeline } from '../src/pipeline';
import { StateStore } from '../src/state';

const config = loadConfig({ MOCK: '1' });
const log = { info() {}, warn() {} };

const champ = (id: string, key: number) => ({
  id,
  key,
  name: id,
  title: '',
  tags: [],
  partype: '',
  info: { attack: 0, defense: 0, magic: 0, difficulty: 0 },
  icon: '',
});
const ddragon = {
  get: (): DdragonLocaleData => ({
    locale: 'es_MX',
    items: [],
    runes: [],
    spells: [],
    champions: [champ('Yone', 777), champ('Syndra', 134), champ('Karma', 43)],
  }),
};

async function run(name: string) {
  const state = new StateStore(config);
  const events: ServerEvent[] = [];
  const orig = state.hub.broadcast.bind(state.hub);
  state.hub.broadcast = (e, sticky) => (events.push(e), orig(e, sticky));
  const pipeline = new GamePipeline(state, ddragon, 'es_MX');
  const mock = new MockService({
    state,
    pipeline,
    scenario: await loadScenario(config.fixturesDir, name),
    speed: 1_000_000,
    loop: false,
    log,
  });
  mock.start();
  await mock.done();
  return { state, events };
}

describe('MockService', () => {
  it('recorre lobby → champ select → cargando → en partida → fin, en orden', async () => {
    const { events, state } = await run('yone-mid-vs-ap');
    const phases = events
      .filter((e) => e.type === 'phase')
      .map((e) => (e as { phase: string }).phase);
    expect(phases).toEqual(['Lobby', 'ChampSelect', 'GameStart', 'InProgress', 'EndOfGame']);
    expect(state.connections.lcu).toBe('connected');
    expect(state.snapshot).toBeNull(); // se limpia al terminar
    expect(state.champSelect).toBeNull();
  });

  it('pasa por el pipeline real: snapshots, diff y championId resuelto desde Data Dragon', async () => {
    const { events } = await run('yone-mid-vs-ap');
    const snaps = events.filter((e) => e.type === 'snapshot' && e.snapshot);
    expect(snaps.length).toBeGreaterThanOrEqual(19);
    const first = snaps[0] as Extract<ServerEvent, { type: 'snapshot' }>;
    expect(first.snapshot!.players.find((p) => p.isActive)!.championId).toBe(777);
    const diffs = events
      .filter((e) => e.type === 'diff')
      .flatMap((e) => (e as Extract<ServerEvent, { type: 'diff' }>).events);
    expect(diffs.some((d) => d.type === 'enemy_item_bought' && d.itemId === 3089)).toBe(true);
  });

  it('el champ select llega bloqueado con el rival de línea visible', async () => {
    const { events } = await run('yone-mid-vs-ap');
    const cs = events.flatMap((e) => (e.type === 'champ_select' && e.state ? [e.state] : []));
    expect(
      cs.some(
        (s) => s.myChampionId === 777 && s.myChampionLocked && s.laneOpponentChampionId === 134,
      ),
    ).toBe(true);
  });

  it('el estado de liveApi sigue idle → connecting → connected → idle', async () => {
    const { events } = await run('yone-mid-vs-ad-tank');
    const live = events
      .filter((e) => e.type === 'connections')
      .map((e) => (e as Extract<ServerEvent, { type: 'connections' }>).status.liveApi);
    expect(live).toEqual(expect.arrayContaining(['connecting', 'connected']));
    expect(live.at(-1)).toBe('idle');
  });

  it('stop() corta la reproducción', async () => {
    const state = new StateStore(config);
    const pipeline = new GamePipeline(state, ddragon, 'es_MX');
    const mock = new MockService({
      state,
      pipeline,
      scenario: await loadScenario(config.fixturesDir, 'yone-mid-vs-ap'),
      speed: 1,
      loop: true,
      log,
    });
    mock.start();
    await new Promise((r) => setTimeout(r, 30));
    await mock.stop();
    expect(state.phase).toBe('Lobby');
  });
});
