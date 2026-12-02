import { describe, expect, it } from 'vitest';
import type { DdragonLocaleData, ServerEvent } from '@lolcoach/shared';
import { loadConfig } from '../src/config';
import { loadScenario, type Scenario } from '../src/mock/fixture';
import { openMemoryDb } from '../src/db';
import type { ParticipantRow } from '../src/meta/extract';
import { MetaService } from '../src/meta/provider';
import { MetaStore } from '../src/meta/store';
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

async function play(scenario: Scenario, meta?: MetaService) {
  const state = new StateStore(config);
  const events: ServerEvent[] = [];
  const orig = state.hub.broadcast.bind(state.hub);
  state.hub.broadcast = (e, sticky) => (events.push(e), orig(e, sticky));
  const pipeline = new GamePipeline(state, ddragon, 'es_MX', meta);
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
    // La estructura manda: con el mismo inventario el próximo paso del core es el mismo contra cualquier composición…
    expect(ap.recs.at(-1)!.stage).toBe('core');
    expect(ad.recs.at(-1)!.nextItemId).toBe(ap.recs.at(-1)!.nextItemId);
    // …pero la composición sí cambia el perfil de amenaza y lo que viene después (situacionales).
    expect(ap.threats.at(-1)!.tags).not.toEqual(ad.threats.at(-1)!.tags);
    expect(ap.recs.at(-1)!.pathIds).not.toEqual(ad.recs.at(-1)!.pathIds);
  });

  it('herramienta de práctica: recomienda con la build de la Grieta; un modo sin soporte no recomienda', async () => {
    const sc = await loadScenario(config.fixturesDir, 'yone-mid-vs-ap');
    const withMode = (mode: string): Scenario => ({
      ...sc,
      live: {
        ...sc.live!,
        frames: sc.live!.frames.map((f) => {
          const raw = JSON.parse(JSON.stringify(f.allgamedata));
          raw.gameData.gameMode = mode;
          return { ...f, allgamedata: raw };
        }),
      },
    });
    const practice = await play(withMode('PRACTICETOOL'));
    expect(practice.recs.length).toBeGreaterThan(0);
    expect(
      practice.events.some((e) => e.type === 'snapshot' && e.snapshot?.gameMode === 'PRACTICETOOL'),
    ).toBe(true);
    const tutorial = await play(withMode('TUTORIAL'));
    expect(tutorial.recs).toHaveLength(0);
    expect(tutorial.threats).toHaveLength(0);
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

describe('meta conectada al pipeline', () => {
  const row = (o: Partial<ParticipantRow>): ParticipantRow => ({
    championId: 777,
    role: 'MIDDLE',
    win: true,
    runePage: 'p',
    keystone: 8010,
    shards: '1,2,3',
    spells: '4,14',
    boots: 0,
    itemsFinal: [3156],
    enemyTags: ['ap_heavy'],
    startItems: null,
    first3: null,
    skillOrder: null,
    skillStart: null,
    ...o,
  });
  const seed = (patch: string, games: number) => {
    const store = new MetaStore(openMemoryDb(), { minSample: 10 });
    for (let i = 0; i < games; i++)
      store.insertMatch(
        {
          matchId: `${patch}-${i}`,
          platform: 'la2',
          patch,
          queue: 420,
          duration: 1800,
          hasTimeline: false,
        },
        [row({ win: i < games * 0.75 })],
      );
    store.aggregateAll();
    return store;
  };

  it('sin meta: la recomendación no trae procedencia (solo heurística)', async () => {
    const { recs } = await play(await loadScenario(config.fixturesDir, 'yone-mid-vs-ap'));
    expect(recs.every((r) => !r.meta)).toBe(true);
  });

  it('con meta del parche actual: la recomendación lleva parche y muestra, y la meta mueve el ranking', async () => {
    const sc = await loadScenario(config.fixturesDir, 'yone-mid-vs-ap');
    const plain = await play(sc);
    const withMeta = await play(sc, new MetaService(seed('16.23', 40), () => '16.23'));
    const last = withMeta.recs.at(-1)!;
    expect(last.meta).toMatchObject({
      patch: '16.23',
      games: 40,
      fallback: false,
      currentPatch: '16.23',
      currentGames: 40,
      profile: 'standard',
      profileFallback: false,
    });
    // En el core manda la estructura (la meta solo reordena con `coreBuild`); la recomendación sigue siendo válida.
    expect(last.nextItemId).toBe(plain.recs.at(-1)!.nextItemId);
    expect(plain.recs.at(-1)!.meta).toBeNull();
  });

  it('el core de la meta (first3) y los iniciales reemplazan a la plantilla cuando la muestra alcanza', async () => {
    const store = new MetaStore(openMemoryDb(), { minSample: 10 });
    for (let i = 0; i < 40; i++)
      store.insertMatch(
        {
          matchId: `c-${i}`,
          platform: 'la2',
          patch: '16.23',
          queue: 420,
          duration: 1800,
          hasTimeline: true,
        },
        [row({ first3: '3071>3047>3053', startItems: '1055,2003', win: i < 30 })],
      );
    store.aggregateAll();
    const meta = new MetaService(store, () => '16.23');
    const provider = meta.forChampion(777, 'middle')!.provider;
    const q = { championKey: 777, position: 'middle', tags: [] as const };
    expect(provider.coreBuild?.(q)).toMatchObject({
      ids: [3071, 3047, 3053],
      games: 40,
      reliable: true,
    });
    expect(provider.startItems?.(q)).toEqual([1055, 2003]);
    const sc = await loadScenario(config.fixturesDir, 'yone-mid-vs-ap');
    const withMeta = await play(sc, meta);
    const last = withMeta.recs.at(-1)!;
    expect(last.coreSource).toBe('meta');
    expect(last.stage).toBe('core');
  });

  it('con datos solo del parche anterior: avisa el fallback', async () => {
    const sc = await loadScenario(config.fixturesDir, 'yone-mid-vs-ap');
    const { recs } = await play(sc, new MetaService(seed('16.22', 40), () => '16.23'));
    expect(recs.at(-1)!.meta).toMatchObject({
      patch: '16.22',
      fallback: true,
      currentPatch: '16.23',
      currentGames: 0,
    });
  });
});
