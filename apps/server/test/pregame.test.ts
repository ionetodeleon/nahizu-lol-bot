import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Writable } from 'node:stream';
import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';
import type { ChampSelectState, RuneTree, Settings } from '@lolcoach/shared';
import { ClientCommand, DEFAULT_SETTINGS, ServerEvent } from '@lolcoach/shared';
import { loadConfig } from '../src/config';
import { openMemoryDb } from '../src/db';
import type { ParticipantRow } from '../src/meta/extract';
import { MetaService } from '../src/meta/provider';
import { MetaStore } from '../src/meta/store';
import { buildPreGame } from '../src/pregame/builder';
import { ClientImporter, type ClientApi } from '../src/pregame/importer';
import { RuneAdvisor } from '../src/pregame/rune-advisor';
import { PreGameService } from '../src/pregame/service';
import { SettingsStore } from '../src/settings/store';
import { StateStore } from '../src/state';
import { CHAMPS, INDEX } from '../../../packages/shared/test/helpers/catalog';

const rune = (id: number) => ({ id, key: `r${id}`, name: `Runa ${id}`, shortDesc: '', icon: '' });
const tree = (id: number, name: string): RuneTree => ({
  id,
  key: name,
  name,
  icon: '',
  slots: [0, 1, 2, 3].map((row) => [1, 2, 3].map((n) => rune(id + row * 10 + n))),
});
const TREES = [
  tree(8000, 'Precisión'),
  tree(8100, 'Dominación'),
  tree(8200, 'Brujería'),
  tree(8300, 'Inspiración'),
  tree(8400, 'Valor'),
];
const PAGE_A = '8000:8001,8011,8021,8031|8100:8111,8121|5008,5008,5011';
const PAGE_B = '8000:8002,8012,8022,8032|8100:8111,8121|5005,5008,5011';
const PAGE_BAD = '8000:8001,8011,8021,8031|8100:8111,8121|1,2,3';

const YONE = CHAMPS.Yone!;
const config = loadConfig({ MOCK: '1' });

const row = (o: Partial<ParticipantRow>): ParticipantRow => ({
  championId: YONE.key,
  role: 'MIDDLE',
  win: true,
  runePage: 'p',
  keystone: 1,
  shards: '1',
  spells: '4,14',
  boots: 3006,
  itemsFinal: [3031],
  enemyTags: [],
  startItems: '1055,2003',
  first3: '3031>3036>3033',
  skillOrder: 'Q>E>W',
  skillStart: 'QEW',
  ...o,
});

function seed(pages: Array<[string, number, number]>, spells = '4,14') {
  const store = new MetaStore(openMemoryDb(), { minSample: 10 });
  let n = 0;
  for (const [key, games, wins] of pages)
    for (let i = 0; i < games; i++)
      store.insertMatch(
        {
          matchId: `m${n++}`,
          platform: 'la2',
          patch: '16.23',
          queue: 420,
          duration: 1800,
          hasTimeline: true,
        },
        [row({ runePage: key, win: i < wins, spells })],
      );
  store.aggregateAll();
  return store;
}

const cs = (over: Partial<ChampSelectState> = {}): ChampSelectState => ({
  phase: 'BAN_PICK',
  localCellId: 0,
  myTeam: [],
  theirTeam: [],
  myChampionId: YONE.key,
  myChampionLocked: false,
  myPosition: 'middle',
  laneOpponentChampionId: null,
  bans: [],
  enemyRoles: [],
  laneOpponents: [],
  queueId: null,
  mySide: null,
  timer: null,
  ...over,
});
const them = (ids: number[]) =>
  ids.map((championId, i) => ({
    cellId: 5 + i,
    championId,
    championPickIntent: 0,
    position: '',
    isLocalPlayer: false,
    locked: true,
  }));

const data = { champions: Object.values(CHAMPS), items: INDEX, runes: TREES };
const deps = (store: MetaStore) => ({
  store,
  meta: new MetaService(store, () => '16.23'),
  patch: () => '16.23',
});

describe('recomendación de champ select', () => {
  it('usa la página de la meta con más respaldo, los hechizos de la meta y la tecla de Destello', () => {
    const store = seed([
      [PAGE_A, 40, 26],
      [PAGE_B, 15, 7],
    ]);
    const d = buildPreGame({ cs: cs(), flashKey: 'F', data, deps: deps(store) })!;
    expect(d.rec.runeSource).toMatchObject({ kind: 'meta', repaired: false, candidates: 2 });
    expect(d.rec.runes.selectedPerkIds).toEqual([8001, 8011, 8021, 8031, 8111, 8121]);
    expect(d.rec.runes.name).toBe('Nahizu Sensei – Yone');
    expect(d.rec.summonerSpellIds).toEqual([4, 14]);
    expect(d.rec.spells).toEqual({ spell1Id: 14, spell2Id: 4 }); // Destello en F
    expect(d.rec.skillOrder).toEqual(['Q', 'E', 'W']);
    expect(d.rec.startingItemIds).toEqual([1055, 2003]);
    expect(d.rec.meta).toMatchObject({ patch: '16.23', fallback: false });
    expect(d.rec.itemSet.blocks.map((b) => b.name)).toEqual(
      expect.arrayContaining(['Iniciales', 'Core']),
    );
  });

  it('con Destello en D va primero', () => {
    const d = buildPreGame({
      cs: cs(),
      flashKey: 'D',
      data,
      deps: deps(seed([[PAGE_A, 40, 26]])),
    })!;
    expect(d.rec.spells).toEqual({ spell1Id: 4, spell2Id: 14 });
  });

  it('una página inválida de la meta se descarta y se repara con la de por defecto', () => {
    const d = buildPreGame({
      cs: cs(),
      flashKey: 'D',
      data,
      deps: deps(seed([[PAGE_BAD, 40, 26]])),
    })!;
    expect(d.rec.runeSource).toMatchObject({ kind: 'default', repaired: true });
    expect(d.rec.notes.join(' ')).toMatch(/no eran válidas/);
    expect(d.rec.runes.primaryStyleId).toBeGreaterThan(0);
  });

  it('sin meta: página por defecto de su clase y hechizos Destello + Prender', () => {
    const d = buildPreGame({ cs: cs(), flashKey: 'D', data, deps: deps(seed([])) })!;
    expect(d.rec).toMatchObject({ meta: null, runeSource: { kind: 'default', games: 0 } });
    expect(d.rec.summonerSpellIds).toEqual([4, 14]);
  });

  it('el LLM solo elige el índice entre páginas completas', () => {
    const store = seed([
      [PAGE_A, 40, 26],
      [PAGE_B, 15, 7],
    ]);
    const d = buildPreGame({
      cs: cs(),
      flashKey: 'D',
      data,
      deps: deps(store),
      runeIndex: 1,
      llmReason: 'Contra su línea conviene esta.',
    })!;
    expect(d.rec.runes.selectedPerkIds[0]).toBe(8002);
    expect(d.rec).toMatchObject({ source: 'llm', reason: 'Contra su línea conviene esta.' });
    const bad = buildPreGame({ cs: cs(), flashKey: 'D', data, deps: deps(store), runeIndex: 9 })!;
    expect(bad.rec.runes.selectedPerkIds[0]).toBe(8001); // índice fuera de lista: se ignora
  });

  it('lo que viaja por el WebSocket cumple los schemas (la web valida con zod)', () => {
    const rec = recFor();
    expect(
      ServerEvent.safeParse({ type: 'pregame_recommendation', recommendation: rec }).success,
    ).toBe(true);
    expect(
      ServerEvent.safeParse({ type: 'pregame_recommendation', recommendation: null }).success,
    ).toBe(true);
    expect(
      ServerEvent.safeParse({
        type: 'import_result',
        result: { what: 'all', ok: true, message: 'x', auto: false, parts: [], at: 1 },
      }).success,
    ).toBe(true);
    expect(ClientCommand.safeParse({ type: 'import', what: 'all' }).success).toBe(true);
    expect(ClientCommand.parse({ type: 'set_auto_import', enabled: true })).toMatchObject({
      confirmed: false,
    });
  });

  it('sin campeón no hay recomendación', () => {
    expect(
      buildPreGame({ cs: cs({ myChampionId: 0 }), flashKey: 'D', data, deps: deps(seed([])) }),
    ).toBeNull();
  });
});

describe('champ select por modo', () => {
  const seedAram = (games: number) => {
    const store = seed([[PAGE_A, 40, 26]]); // Grieta
    let n = 0;
    for (let i = 0; i < games; i++)
      store.insertMatch(
        {
          matchId: `aram${n++}`,
          platform: 'la2',
          patch: '16.23',
          queue: 450,
          duration: 1500,
          hasTimeline: true,
        },
        [row({ role: 'ALL', runePage: PAGE_B, spells: '4,32', win: i % 2 === 0 })],
        { profiles: ['aram'] },
      );
    store.aggregateAll();
    return store;
  };

  it('ARAM: runas, hechizos (Destello + Marca) e item set salen de la meta de ARAM, y respeta la tecla de Destello', () => {
    const d = buildPreGame({
      cs: cs({ queueId: 450, myPosition: '' }),
      flashKey: 'F',
      data,
      deps: deps(seedAram(30)),
    })!;
    expect(d.rec.meta).toMatchObject({ profile: 'aram', mode: 'aram', modeNotice: null });
    expect(d.rec.runeSource).toMatchObject({ kind: 'meta', candidates: 1 });
    expect(d.rec.runes.selectedPerkIds[0]).toBe(8002); // PAGE_B, no la de la Grieta
    expect(d.rec.summonerSpellIds).toEqual([4, 32]);
    expect(d.rec.spells).toEqual({ spell1Id: 32, spell2Id: 4 }); // Destello en F
    expect(d.rec.itemSet.title).toBe('Nahizu Sensei – Yone · ARAM');
    expect(d.rec.position).toBe('');
  });

  it('ARAM sin muestra de este campeón: build de la Grieta con el aviso', () => {
    const d = buildPreGame({
      cs: cs({ queueId: 450, myPosition: '' }),
      flashKey: 'D',
      data,
      deps: deps(seedAram(3)),
    })!;
    expect(d.rec.meta).toMatchObject({
      profile: 'standard',
      modeNotice: 'Build de la Grieta (no hay datos de este modo)',
    });
    expect(d.rec.notes).toContain('Build de la Grieta (no hay datos de este modo)');
    expect(d.rec.itemSet.title).toBe('Nahizu Sensei – Yone');
  });
});

function fakeApi(over: Partial<Record<keyof ClientApi, unknown>> = {}) {
  const calls: Array<[string, unknown]> = [];
  const rec = (name: string, ret: unknown = null) =>
    vi.fn(async (arg?: unknown) => {
      calls.push([name, arg]);
      return ret;
    });
  const api = {
    perkPages: rec('perkPages', [
      { id: 1, name: 'Mi página', isEditable: true, isActive: false, lastModified: 100 },
      { id: 2, name: 'Nahizu Sensei – Yone', isEditable: true, isActive: false, lastModified: 300 },
      { id: 3, name: 'Otra', isEditable: true, isActive: true, lastModified: 200 },
    ]),
    perkInventory: rec('perkInventory', { ownedPageCount: 3 }),
    deletePerkPage: rec('deletePerkPage'),
    createPerkPage: rec('createPerkPage', { id: 77 }),
    setCurrentPerkPage: rec('setCurrentPerkPage'),
    setMySelection: rec('setMySelection'),
    itemSets: rec('itemSets', {
      accountId: 9,
      itemSets: [{ uid: 'x', title: 'Del usuario', blocks: [] }],
    }),
    putItemSets: vi.fn(async (_id: number, body: unknown) => {
      calls.push(['putItemSets', body]);
      return null;
    }),
    ...over,
  } as unknown as ClientApi;
  return { api, calls };
}

const recFor = () =>
  buildPreGame({ cs: cs(), flashKey: 'D', data, deps: deps(seed([[PAGE_A, 40, 26]])) })!.rec;

describe('importación al cliente', () => {
  it('runas: reemplaza la página de la app, no toca las del usuario y la deja actual', async () => {
    const { api, calls } = fakeApi();
    const r = await new ClientImporter(api).runes(recFor());
    expect(r.ok).toBe(true);
    const names = calls.map((c) => c[0]);
    expect(calls.filter((c) => c[0] === 'deletePerkPage').map((c) => c[1])).toEqual([2]); // solo la propia
    const create = calls.find((c) => c[0] === 'createPerkPage')![1] as {
      selectedPerkIds: number[];
      name: string;
      current: boolean;
    };
    expect(create.name).toBe('Nahizu Sensei – Yone');
    expect(create.selectedPerkIds).toHaveLength(9); // 6 runas + 3 fragmentos
    expect(create.current).toBe(true);
    expect(names).toContain('setCurrentPerkPage');
    expect(calls.find((c) => c[0] === 'setCurrentPerkPage')![1]).toBe(77);
  });

  it('sin lugar, libera la editable más vieja (y solo esa)', async () => {
    const { api, calls } = fakeApi({
      perkPages: vi.fn(async () => [
        { id: 1, name: 'A', isEditable: true, isActive: false, lastModified: 500 },
        { id: 2, name: 'B', isEditable: true, isActive: false, lastModified: 100 },
        { id: 3, name: 'C', isEditable: true, isActive: true, lastModified: 300 },
        { id: 4, name: 'Fija', isEditable: false, isActive: false, lastModified: 1 },
      ]),
    });
    await new ClientImporter(api).runes(recFor());
    expect(calls.filter((c) => c[0] === 'deletePerkPage').map((c) => c[1])).toEqual([2]);
  });

  it('hechizos: manda spell1Id (D) y spell2Id (F) según la tecla de Destello', async () => {
    const { api, calls } = fakeApi();
    const rec = buildPreGame({
      cs: cs(),
      flashKey: 'F',
      data,
      deps: deps(seed([[PAGE_A, 40, 26]])),
    })!.rec;
    await new ClientImporter(api).spells(rec);
    expect(calls[0]).toEqual(['setMySelection', { spell1Id: 14, spell2Id: 4 }]);
  });

  it('item set: conserva los sets del usuario y agrega el de la app', async () => {
    const { api, calls } = fakeApi();
    const r = await new ClientImporter(api).itemSet(recFor(), 123);
    expect(r.ok).toBe(true);
    const body = calls.find((c) => c[0] === 'putItemSets')![1] as {
      itemSets: Array<{ title: string }>;
    };
    expect(body.itemSets.map((s) => s.title)).toEqual(['Del usuario', 'Nahizu Sensei – Yone']);
    expect((await new ClientImporter(api).itemSet(recFor(), null)).ok).toBe(false);
  });

  it('"Importar todo": una parte que falla no frena las otras y el aviso lo dice', async () => {
    const { api } = fakeApi({
      setMySelection: vi.fn(async () => {
        throw new Error('LCU 404');
      }),
    });
    const res = await new ClientImporter(api, () => 5).all(recFor(), 123, false);
    expect(res.ok).toBe(false);
    expect(res.parts.map((p) => p.ok)).toEqual([true, false, true]);
    expect(res.message).toMatch(
      /Importé runas e item set de Yone, pero no pude importar los hechizos/,
    );
    const ok = await new ClientImporter(fakeApi().api).all(recFor(), 123, true);
    expect(ok).toMatchObject({
      ok: true,
      auto: true,
      message: 'Importé runas, hechizos e item set de Yone',
    });
  });
});

describe('PreGameService: publicar, importar y auto-importar', () => {
  function harness(settings: Partial<Settings> = {}, withClient = true) {
    const state = new StateStore(config);
    const events: string[] = [];
    const orig = state.hub.broadcast.bind(state.hub);
    state.hub.broadcast = (e, sticky) => (events.push(e.type), orig(e, sticky));
    state.setSummoner({
      summonerId: 123,
      puuid: 'p',
      gameName: 'x',
      tagLine: 'y',
      summonerLevel: 30,
    });
    let current: Settings = { ...DEFAULT_SETTINGS, ...settings };
    const fake = fakeApi();
    const svc = new PreGameService({
      state,
      deps: deps(seed([[PAGE_A, 40, 26]])),
      data: () => data,
      settings: { get: () => current, update: (p) => (current = { ...current, ...(p as object) }) },
      client: () => (withClient ? fake.api : null),
      log: { info: () => {}, warn: () => {} },
    });
    state.champSelectListener = (s) => svc.onChampSelect(s);
    return { state, svc, fake, events, settings: () => current };
  }
  const tick = () => new Promise((r) => setTimeout(r, 10));

  it('publica la recomendación al elegir campeón y la limpia al salir', () => {
    const h = harness();
    h.state.setChampSelect(cs({ theirTeam: them([CHAMPS.Syndra!.key]) }));
    expect(h.state.pregame?.championName).toBe('Yone');
    h.state.setChampSelect(null);
    expect(h.state.pregame).toBeNull();
  });

  it('importar a mano: "Importar todo" deja el aviso visible', async () => {
    const h = harness();
    h.state.setChampSelect(cs());
    h.svc.command({ type: 'import', what: 'all' });
    await tick();
    expect(h.state.importResult).toMatchObject({
      ok: true,
      auto: false,
      message: 'Importé runas, hechizos e item set de Yone',
    });
  });

  it('sin cliente conectado avisa en vez de fallar en silencio', async () => {
    const h = harness({}, false);
    h.state.setChampSelect(cs());
    h.svc.command({ type: 'import', what: 'runes' });
    await tick();
    expect(h.state.importResult).toMatchObject({ ok: false });
    expect(h.state.importResult!.message).toMatch(/no está conectado/);
  });

  it('auto-importar: solo si está activado, solo al BLOQUEAR, y una sola vez por campeón', async () => {
    const off = harness({ autoImport: false });
    off.state.setChampSelect(cs({ myChampionLocked: true }));
    await tick();
    expect(off.state.importResult).toBeNull();

    const h = harness({ autoImport: true });
    h.state.setChampSelect(cs({ myChampionLocked: false }));
    await tick();
    expect(h.state.importResult).toBeNull(); // hover: no importa
    h.state.setChampSelect(cs({ myChampionLocked: true }));
    await tick();
    expect(h.state.importResult).toMatchObject({ ok: true, auto: true });
    const count = h.fake.api.createPerkPage as unknown as ReturnType<typeof vi.fn>;
    expect(count).toHaveBeenCalledTimes(1);
    h.state.setChampSelect(cs({ myChampionLocked: true, theirTeam: them([CHAMPS.Syndra!.key]) }));
    await tick();
    expect(count).toHaveBeenCalledTimes(1); // no repite por el mismo campeón
  });

  it('activar el auto-importar exige confirmación', () => {
    const h = harness();
    h.svc.command({ type: 'set_auto_import', enabled: true, confirmed: false });
    expect(h.settings().autoImport).toBe(false);
    expect(h.state.importResult?.message).toMatch(/confirmarlo/);
    h.svc.command({ type: 'set_auto_import', enabled: true, confirmed: true });
    expect(h.settings().autoImport).toBe(true);
    h.svc.command({ type: 'set_auto_import', enabled: false, confirmed: false });
    expect(h.settings().autoImport).toBe(false);
  });

  it('el LLM de runas elige entre páginas completas y la recomendación se recalcula', async () => {
    const state = new StateStore(config);
    const client = {
      chatJson: vi.fn(async () => ({
        data: { pageIndex: 1, reason: 'Mejor contra su línea.' },
        usage: { promptTokens: 1, completionTokens: 1 },
      })),
    };
    const store = seed([
      [PAGE_A, 40, 26],
      [PAGE_B, 20, 10],
    ]);
    const svcRef: { s?: PreGameService } = {};
    const svc = new PreGameService({
      state,
      deps: deps(store),
      data: () => data,
      settings: { get: () => DEFAULT_SETTINGS, update: () => DEFAULT_SETTINGS },
      client: () => null,
      runeAdvisor: new RuneAdvisor(client as never, { onResult: () => svcRef.s?.refresh() }),
      log: { info: () => {}, warn: () => {} },
    });
    svcRef.s = svc;
    state.champSelectListener = (s) => svc.onChampSelect(s);
    state.setChampSelect(cs());
    expect(state.pregame?.runes.selectedPerkIds[0]).toBe(8001); // mientras tanto, la mejor por estadística
    await tick();
    expect(state.pregame?.runes.selectedPerkIds[0]).toBe(8002);
    expect(state.pregame).toMatchObject({ source: 'llm', reason: 'Mejor contra su línea.' });
  });
});

describe('el logger nunca tira el server (bug: "Cannot read properties of undefined (reading Symbol(pino.msgPrefix))")', () => {
  function build(
    log: { info(o: object, m?: string): void; warn(o: object, m?: string): void },
    api = fakeApi().api,
  ) {
    const state = new StateStore(config);
    state.setSummoner({
      summonerId: 123,
      puuid: 'p',
      gameName: 'x',
      tagLine: 'y',
      summonerLevel: 30,
    });
    const svc = new PreGameService({
      state,
      deps: deps(seed([[PAGE_A, 40, 26]])),
      data: () => data,
      settings: { get: () => DEFAULT_SETTINGS, update: () => DEFAULT_SETTINGS },
      client: () => api,
      log,
    });
    state.champSelectListener = (s) => svc.onChampSelect(s);
    state.setChampSelect(cs());
    return { state, svc };
  }
  /** Captura rechazos sin atrapar durante el test (en producción matarían el proceso). */
  async function noUnhandled(fn: () => Promise<void>) {
    const seen: unknown[] = [];
    const on = (r: unknown) => seen.push(r);
    process.on('unhandledRejection', on);
    try {
      await fn();
      await new Promise((r) => setTimeout(r, 30));
    } finally {
      process.off('unhandledRejection', on);
    }
    expect(seen).toEqual([]);
  }

  it('con un logger pino REAL, "Importar todo" termina bien y deja la línea en el log', async () => {
    const lines: string[] = [];
    const sink = new Writable({
      write(chunk, _enc, cb) {
        lines.push(String(chunk));
        cb();
      },
    });
    const log = pino({ level: 'info' }, sink);
    const { state, svc } = build(log);
    await noUnhandled(async () => {
      svc.command({ type: 'import', what: 'all' });
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(state.importResult).toMatchObject({ ok: true });
    expect(lines.join('')).toMatch(/Importación/);
  });

  it('un import fallido también se loguea con warn (rama distinta del mismo bug)', async () => {
    const lines: string[] = [];
    const log = pino(
      { level: 'info' },
      new Writable({
        write(c, _e, cb) {
          lines.push(String(c));
          cb();
        },
      }),
    );
    const failing = fakeApi({
      perkPages: vi.fn(async () => {
        throw new Error('LCU 500');
      }),
    }).api;
    const { state, svc } = build(log, failing);
    await noUnhandled(async () => {
      svc.command({ type: 'import', what: 'runes' });
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(state.importResult).toMatchObject({ ok: false });
    expect(lines.join('')).toMatch(/"level":40/); // warn
  });

  it('un logger que pierde el `this` al desreferenciarse (como pino) no rompe: los métodos se llaman sobre el logger', async () => {
    class StrictLogger {
      private readonly prefix = 'x';
      calls: string[] = [];
      info(_o: object, m?: string) {
        this.calls.push(`${this.prefix}:info:${m}`);
      }
      warn(_o: object, m?: string) {
        this.calls.push(`${this.prefix}:warn:${m}`);
      }
    }
    const log = new StrictLogger();
    const { state, svc } = build(log);
    await noUnhandled(async () => {
      svc.command({ type: 'import', what: 'all' });
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(state.importResult).toMatchObject({ ok: true });
    expect(log.calls).toContain('x:info:Importación');
  });

  it('si TODO falla (cliente que lanza, logger que lanza, estado que lanza) no hay rechazos sin atrapar', async () => {
    const boom = () => {
      throw new Error('boom');
    };
    const { state, svc } = build({ info: boom, warn: boom }, fakeApi().api);
    state.setImportResult = boom;
    await noUnhandled(async () => {
      svc.command({ type: 'import', what: 'all' });
      svc.command({ type: 'import', what: 'runes' });
      await new Promise((r) => setTimeout(r, 20));
    });
    // un `client()` que lanza
    const state2 = new StateStore(config);
    const svc2 = new PreGameService({
      state: state2,
      deps: deps(seed([[PAGE_A, 40, 26]])),
      data: () => data,
      settings: { get: () => DEFAULT_SETTINGS, update: () => DEFAULT_SETTINGS },
      client: boom,
      log: { info: boom, warn: boom },
    });
    state2.champSelectListener = (s) => svc2.onChampSelect(s);
    state2.setChampSelect(cs());
    await noUnhandled(async () => {
      svc2.command({ type: 'import', what: 'all' });
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(state2.importResult).toMatchObject({ ok: false });
    expect(state2.importResult!.message).toMatch(/inesperada/);
  });

  it('un error al calcular la recomendación no sale del listener del champ select', () => {
    const state = new StateStore(config);
    const warn = vi.fn();
    const svc = new PreGameService({
      state,
      deps: deps(seed([])),
      data: () => {
        throw new Error('ddragon roto');
      },
      settings: { get: () => DEFAULT_SETTINGS, update: () => DEFAULT_SETTINGS },
      client: () => null,
      log: { info: () => {}, warn },
    });
    state.champSelectListener = (s) => svc.onChampSelect(s);
    expect(() => state.setChampSelect(cs())).not.toThrow();
    expect(warn).toHaveBeenCalled();
  });
});

describe('tecla de Destello: del setting al PATCH de la LCU', () => {
  const tick2 = (ms = 15) => new Promise((r) => setTimeout(r, ms));

  async function flow() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flash-'));
    const settings = new SettingsStore(path.join(dir, 'settings.json'), 'la2');
    const state = new StateStore(config);
    state.setSummoner({
      summonerId: 123,
      puuid: 'p',
      gameName: 'x',
      tagLine: 'y',
      summonerLevel: 30,
    });
    const sent: Array<{ spell1Id: number; spell2Id: number }> = [];
    const api = fakeApi({
      setMySelection: vi.fn(async (sel: { spell1Id: number; spell2Id: number }) => {
        sent.push(sel);
        return null;
      }),
    }).api;
    const svc = new PreGameService({
      state,
      deps: deps(seed([[PAGE_A, 40, 26]])),
      data: () => data,
      settings,
      client: () => api,
      log: { info: () => {}, warn: () => {} },
    });
    state.champSelectListener = (s) => svc.onChampSelect(s);
    settings.onChange(() => svc.onSettings()); // como en index.ts
    state.setChampSelect(cs());
    return { settings, state, svc, sent, dir };
  }

  it('flashKey D: Destello en spell1Id (D) y el otro hechizo en spell2Id (F)', async () => {
    const h = await flow();
    h.settings.update({ flashKey: 'D' });
    expect(h.state.pregame).toMatchObject({ flashKey: 'D', spells: { spell1Id: 4, spell2Id: 14 } });
    h.svc.command({ type: 'import', what: 'spells' });
    await tick2();
    expect(h.sent).toEqual([{ spell1Id: 4, spell2Id: 14 }]);
  });

  it('flashKey F: Destello en spell2Id (F) y el otro hechizo en spell1Id (D)', async () => {
    const h = await flow();
    h.settings.update({ flashKey: 'F' });
    expect(h.state.pregame).toMatchObject({ flashKey: 'F', spells: { spell1Id: 14, spell2Id: 4 } });
    h.svc.command({ type: 'import', what: 'spells' });
    await tick2();
    expect(h.sent).toEqual([{ spell1Id: 14, spell2Id: 4 }]);
  });

  it('el setting no queda con el default viejo: cambiar D → F → D vuelve a recalcular siempre', async () => {
    const h = await flow();
    for (const key of ['F', 'D', 'F'] as const) {
      h.settings.update({ flashKey: key });
      expect(h.state.pregame!.flashKey).toBe(key);
      expect(h.state.pregame!.spells.spell1Id === 4).toBe(key === 'D');
    }
    // y se persiste: un server nuevo arranca con la última elección
    expect(new SettingsStore(path.join(h.dir, 'settings.json'), 'la2').get().flashKey).toBe('F');
  });

  it('con "Importar todo" también va con la tecla elegida', async () => {
    const h = await flow();
    h.settings.update({ flashKey: 'F' });
    h.svc.command({ type: 'import', what: 'all' });
    await tick2(40);
    expect(h.sent).toEqual([{ spell1Id: 14, spell2Id: 4 }]);
    expect(h.state.importResult).toMatchObject({ ok: true });
  });

  it('cambiar la tecla DESPUÉS de bloquear con auto-importar no deja la tecla vieja: el import manual usa la nueva', async () => {
    const h = await flow();
    h.settings.update({ flashKey: 'D' });
    h.state.setChampSelect(cs({ myChampionLocked: true }));
    h.settings.update({ flashKey: 'F' });
    h.svc.command({ type: 'import', what: 'spells' });
    await tick2();
    expect(h.sent.at(-1)).toEqual({ spell1Id: 14, spell2Id: 4 });
  });
});

describe('verificación de los hechizos en el cliente', () => {
  const rec = () =>
    buildPreGame({ cs: cs(), flashKey: 'F', data, deps: deps(seed([[PAGE_A, 40, 26]])) })!.rec; // pide 14 en D y 4 en F
  const instant = () => Promise.resolve();

  it('lee lo que quedó y lo informa (D y F)', async () => {
    const { api } = fakeApi({ mySelection: vi.fn(async () => ({ spell1Id: 14, spell2Id: 4 })) });
    const r = await new ClientImporter(api, () => 1, instant).spells(rec());
    expect(r).toMatchObject({
      ok: true,
      spells: { requested: { d: 14, f: 4 }, actual: { d: 14, f: 4 } },
    });
  });

  it('si el cliente deja los hechizos al revés (Destello en la otra tecla), reintenta y avisa qué quedó en D y en F', async () => {
    const setMySelection = vi.fn(async () => null);
    const { api } = fakeApi({
      setMySelection,
      mySelection: vi.fn(async () => ({ spell1Id: 4, spell2Id: 14 })),
    });
    const r = await new ClientImporter(api, () => 1, instant).spells(rec());
    expect(setMySelection).toHaveBeenCalledTimes(2); // un reintento
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/pedí 14 en D y 4 en F pero quedaron 4 en D y 14 en F/);
    expect(r.spells).toEqual({ requested: { d: 14, f: 4 }, actual: { d: 4, f: 14 } });
  });

  it('si algo lo pisó la primera vez y el reintento funciona, queda bien', async () => {
    let n = 0;
    const { api } = fakeApi({
      mySelection: vi.fn(async () =>
        n++ === 0 ? { spell1Id: 4, spell2Id: 14 } : { spell1Id: 14, spell2Id: 4 },
      ),
    });
    expect((await new ClientImporter(api, () => 1, instant).spells(rec())).ok).toBe(true);
  });

  it('si no se puede leer la selección no se inventa un fallo: queda como importado, sin "actual"', async () => {
    const { api } = fakeApi({
      mySelection: vi.fn(async () => {
        throw new Error('404');
      }),
    });
    const r = await new ClientImporter(api, () => 1, instant).spells(rec());
    expect(r).toMatchObject({ ok: true, spells: { actual: null } });
  });

  it('el resultado viaja por el WebSocket con los hechizos pedidos y los que quedaron', () => {
    const result = {
      what: 'spells' as const,
      ok: false,
      message: 'x',
      auto: false,
      at: 1,
      parts: [
        {
          what: 'spells' as const,
          ok: false,
          message: 'x',
          spells: { requested: { d: 14, f: 4 }, actual: { d: 4, f: 14 } },
        },
      ],
    };
    expect(ServerEvent.safeParse({ type: 'import_result', result }).success).toBe(true);
  });
});
