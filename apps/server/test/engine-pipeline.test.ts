import { describe, expect, it } from 'vitest';
import type { DdragonLocaleData, ServerEvent } from '@lolcoach/shared';
import { loadConfig } from '../src/config';
import { loadScenario, type Scenario } from '../src/mock/fixture';
import { MockService } from '../src/mock/service';
import { GamePipeline } from '../src/pipeline';
import { StateStore } from '../src/state';
import { CHAMPS, ITEMS } from '../../../packages/shared/test/helpers/catalog';

const config = loadConfig({ MOCK: '1' });
const log = { info() {}, warn() {} };
const ddragon = {
  get: (): DdragonLocaleData => ({
    locale: 'es_MX',
    items: ITEMS,
    runes: [],
    spells: [],
    champions: Object.values(CHAMPS),
  }),
};

async function play(scenario: Scenario) {
  const state = new StateStore(config);
  const events: ServerEvent[] = [];
  const orig = state.hub.broadcast.bind(state.hub);
  state.hub.broadcast = (e, sticky) => (events.push(e), orig(e, sticky));
  const pipeline = new GamePipeline(state, ddragon, 'es_MX');
  const mock = new MockService({ state, pipeline, scenario, speed: 1_000_000, loop: false, log });
  mock.start();
  await mock.done();
  const recs = events.flatMap((e) =>
    e.type === 'item_recommendation' && e.recommendation ? [e.recommendation] : [],
  );
  const threats = events.flatMap((e) =>
    e.type === 'threat_profile' && e.profile ? [e.profile] : [],
  );
  return { events, recs, threats };
}

describe('motor conectado al pipeline', () => {
  it('Yone vs AP: emite recomendaciones y el perfil termina ap_heavy', async () => {
    const { recs, threats } = await play(await loadScenario(config.fixturesDir, 'yone-mid-vs-ap'));
    expect(recs.length).toBeGreaterThan(10);
    expect(threats.at(-1)!.tags).toContain('ap_heavy');
    expect(threats.at(-1)!.laneOpponent).toBe('Syndra');
    for (const r of recs) {
      expect(ITEMS.some((i) => i.id === r.nextItemId)).toBe(true); // el id siempre sale de la lista de candidatos
      expect(r.source).toBe('heuristic');
      expect(r.reason.length).toBeGreaterThan(5);
    }
  });

  it('Yone vs AD/tanque: el perfil cambia a ad_heavy / tanky', async () => {
    const { threats } = await play(await loadScenario(config.fixturesDir, 'yone-mid-vs-ad-tank'));
    expect(threats.at(-1)!.tags).toEqual(expect.arrayContaining(['ad_heavy']));
    expect(threats.at(-1)!.tags).not.toContain('ap_heavy');
  });

  it('la recomendación depende de la composición: AP y AD/tanque no terminan con el mismo próximo ítem', async () => {
    const ap = await play(await loadScenario(config.fixturesDir, 'yone-mid-vs-ap'));
    const ad = await play(await loadScenario(config.fixturesDir, 'yone-mid-vs-ad-tank'));
    expect(ap.recs.at(-1)!.nextItemId).not.toBe(ad.recs.at(-1)!.nextItemId);
  });

  it('herramienta de práctica: sin recomendaciones ni perfil de amenaza', async () => {
    const sc = await loadScenario(config.fixturesDir, 'yone-mid-vs-ap');
    const practice: Scenario = {
      ...sc,
      live: {
        ...sc.live!,
        frames: sc.live!.frames.map((f) => {
          const raw = JSON.parse(JSON.stringify(f.allgamedata));
          raw.gameData.gameMode = 'PRACTICETOOL';
          return { ...f, allgamedata: raw };
        }),
      },
    };
    const { recs, threats, events } = await play(practice);
    expect(recs).toHaveLength(0);
    expect(threats).toHaveLength(0);
    expect(
      events.some((e) => e.type === 'snapshot' && e.snapshot?.gameMode === 'PRACTICETOOL'),
    ).toBe(true);
  });

  it('sin Data Dragon cargado no hay consejo pero la partida sigue funcionando', async () => {
    const state = new StateStore(config);
    const pipeline = new GamePipeline(state, { get: () => undefined }, 'es_MX');
    const sc = await loadScenario(config.fixturesDir, 'yone-mid-vs-ap');
    const mock = new MockService({
      state,
      pipeline,
      scenario: sc,
      speed: 1_000_000,
      loop: false,
      log,
    });
    mock.start();
    await mock.done();
    expect(state.recommendation).toBeNull();
  });
});
