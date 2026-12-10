import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CHAMPION_MAP, INDEX } from '../../../packages/shared/test/helpers/catalog';
import { openDb, openMemoryDb } from '../src/db';
import { MetaCollector } from '../src/meta/collector';
import type { ParticipantRow } from '../src/meta/extract';
import { MetaStore } from '../src/meta/store';
import { SqliteCache } from '../src/riot/cache';
import { RiotClient } from '../src/riot/client';
import { RiotApi } from '../src/riot/endpoints';
import { apMatch, ev, mkTimeline } from './helpers/meta-fixtures';
import { startFakeRiot, type FakeRiot } from './helpers/fake-riot';

const row = (first3: string, win = true, over: Partial<ParticipantRow> = {}): ParticipantRow => ({
  championId: 777,
  role: 'MIDDLE',
  win,
  runePage: '8000:1,2,3,4|8100:5,6|5008,5008,5011',
  keystone: 8010,
  shards: '1,2,3',
  spells: '4,14',
  boots: 3006,
  itemsFinal: [3031],
  enemyTags: [],
  startItems: '1055,2003',
  first3,
  skillOrder: 'Q>E>W',
  skillStart: 'QEW',
  ...over,
});

function seed(store: MetaStore, patch: string, n: number, first3 = '3031>3036>3033') {
  for (let i = 0; i < n; i++)
    store.insertMatch(
      {
        matchId: `${patch}-${i}`,
        platform: 'la2',
        patch,
        queue: 420,
        duration: 1800,
        hasTimeline: true,
      },
      [row(first3, i % 2 === 0)],
    );
}
const participantsByPatch = (db: ReturnType<typeof openMemoryDb>) =>
  Object.fromEntries(
    (
      db
        .prepare('SELECT patch, COUNT(*) AS n FROM meta_participants GROUP BY patch')
        .all() as Array<{ patch: string; n: number }>
    ).map((r) => [r.patch, r.n]),
  );
const G = (patch: string) => ({ patch, championId: 777, role: 'MIDDLE' });

describe('retención: filas por participante solo del parche vigente', () => {
  function build() {
    const db = openMemoryDb();
    const store = new MetaStore(db, { minSample: 5 });
    seed(store, '16.21', 12, '3071>3053>6333');
    seed(store, '16.22', 12, '3031>3046>3036');
    seed(store, '16.23', 12);
    store.aggregateAll();
    return { db, store };
  }

  it('borra las filas de todos los parches más viejos y conserva solo el vigente', () => {
    const { db, store } = build();
    expect(participantsByPatch(db)).toEqual({ '16.21': 12, '16.22': 12, '16.23': 12 });
    const r = store.pruneParticipants('16.23');
    expect(r).toMatchObject({ deleted: 24 });
    expect(r.prunedPatches.sort()).toEqual(['16.21', '16.22']);
    expect(r.keptPatches).toEqual(['16.23']);
    expect(participantsByPatch(db)).toEqual({ '16.23': 12 });
  });

  it('los AGREGADOS del parche podado se mantienen (partidas, ítems, runas, core)', () => {
    const { store } = build();
    const before = {
      total: store.total(G('16.21')),
      core: store.coreSlots(G('16.21'))!.ids,
      runes: store.stats(G('16.21'), 'rune_page'),
    };
    expect(before.total.games).toBe(12);
    store.pruneParticipants('16.23');
    expect(store.total(G('16.21'))).toEqual(before.total);
    expect(store.stats(G('16.21'), 'rune_page')).toEqual(before.runes);
    // el core se guardó como agregado: sigue disponible sin las filas de participantes
    expect(store.coreSlots(G('16.21'))!.ids).toEqual(before.core);
    expect(before.core).toEqual([3071, 3053, 6333]);
  });

  it('recalcular los agregados después de podar NO borra los del parche viejo', () => {
    const { store } = build();
    store.pruneParticipants('16.23');
    store.aggregateAll();
    store.aggregateGroup(G('16.21')); // un grupo sin filas se deja como está
    expect(store.total(G('16.21')).games).toBe(12);
    expect(store.total(G('16.22')).games).toBe(12);
  });

  it('el respaldo sigue funcionando: con el parche vigente sin muestra se usa el anterior (con sus agregados, sin filas)', () => {
    const { store } = build();
    store.pruneParticipants('16.23');
    expect(store.hasParticipants('16.22')).toBe(false);
    expect(store.resolvePatch(777, 'MIDDLE', '16.24')).toMatchObject({
      patch: '16.23',
      fallback: true,
    });
  });

  it('si el parche vigente todavía no tiene filas, igual se podan los viejos y sus agregados quedan', () => {
    const db = openMemoryDb();
    const store = new MetaStore(db, { minSample: 5 });
    seed(store, '16.21', 6);
    seed(store, '16.22', 6);
    store.aggregateAll();
    const r = store.pruneParticipants('16.23'); // 16.23 sin datos todavía
    expect(r.prunedPatches.sort()).toEqual(['16.21', '16.22']);
    expect(participantsByPatch(db)).toEqual({});
    expect(store.total(G('16.22')).games).toBe(6);
  });

  it('nunca borra parches más nuevos que el vigente ni se rompe sin nada que podar', () => {
    const db = openMemoryDb();
    const store = new MetaStore(db, { minSample: 5 });
    seed(store, '16.24', 6);
    expect(store.pruneParticipants('16.23').deleted).toBe(0);
    expect(participantsByPatch(db)).toEqual({ '16.24': 6 });
    expect(new MetaStore(openMemoryDb()).pruneParticipants('16.23').deleted).toBe(0);
  });

  it('la poda también vacía lo vencido de la caché de Riot', () => {
    const db = openMemoryDb();
    const store = new MetaStore(db, { minSample: 5, now: () => 1000 });
    db.prepare('INSERT INTO riot_cache (key, body, expires_at) VALUES (?, ?, ?)').run(
      'viejo',
      '[]',
      500,
    );
    db.prepare('INSERT INTO riot_cache (key, body, expires_at) VALUES (?, ?, ?)').run(
      'vigente',
      '[]',
      5000,
    );
    store.pruneParticipants('16.23');
    expect(
      (db.prepare('SELECT key FROM riot_cache').all() as Array<{ key: string }>).map((r) => r.key),
    ).toEqual(['vigente']);
  });
});

describe('tamaño de la base (meta:status)', () => {
  it('informa bytes, bytes libres y las filas de cada tabla', () => {
    const db = openMemoryDb();
    const store = new MetaStore(db, { minSample: 5 });
    seed(store, '16.23', 10);
    store.aggregateAll();
    const size = store.size();
    expect(size.bytes).toBeGreaterThan(0);
    expect(size.tables.find((t) => t.name === 'meta_participants')).toMatchObject({ rows: 10 });
    expect(size.tables.find((t) => t.name === 'meta_agg')!.rows).toBeGreaterThan(0);
    expect(size.tables.map((t) => t.name)).toEqual(
      expect.arrayContaining(['meta_matches', 'riot_cache']),
    );
  });

  it('VACUUM tras podar achica el archivo', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'size-'));
    const db = openDb(dir);
    const store = new MetaStore(db, { minSample: 5 });
    for (let i = 0; i < 800; i++)
      store.insertMatch(
        {
          matchId: `old-${i}`,
          platform: 'la2',
          patch: '16.10',
          queue: 420,
          duration: 1800,
          hasTimeline: true,
        },
        [row('3031>3036>3033', true, { runePage: `8000:${i},2,3,4|8100:5,6|5008,5008,5011` })],
      );
    seed(store, '16.22', 5);
    seed(store, '16.23', 5);
    store.aggregateAll();
    db.pragma('wal_checkpoint(TRUNCATE)');
    const before = fs.statSync(path.join(dir, 'nahizu-sensei.sqlite')).size;
    store.pruneParticipants('16.23', { vacuum: true });
    const after = fs.statSync(path.join(dir, 'nahizu-sensei.sqlite')).size;
    expect(after).toBeLessThan(before);
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }, 60_000);
});

describe('nunca se guarda el JSON crudo de partidas ni de timelines', () => {
  let fake: FakeRiot | undefined;
  let client: RiotClient | undefined;
  afterEach(async () => {
    await client?.stop();
    await fake?.close();
  });

  it('el recolector procesa y descarta: ni en la caché ni en ninguna tabla queda el cuerpo de la partida/timeline', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'raw-'));
    const db = openDb(dir);
    fake = await startFakeRiot();
    client = new RiotClient({
      apiKey: 'k',
      cache: new SqliteCache(db),
      limits: {
        perShortWindow: 100,
        perLongWindow: 10_000,
        shortWindowMs: 100,
        longWindowMs: 10_000,
      },
      retry: { maxServerErrors: 0, max429: 0, baseDelayMs: 1 },
      baseUrl: () => `http://127.0.0.1:${fake!.port}`,
    });
    const store = new MetaStore(db, { minSample: 1 });
    const MARK_MATCH = 'RAWMARKER_MATCH_QJ7';
    const MARK_TL = 'RAWMARKER_TIMELINE_QJ7';
    fake.routes.set('/lol/league/v4/challengerleagues/by-queue/RANKED_SOLO_5x5', {
      tier: 'CHALLENGER',
      queue: 'RANKED_SOLO_5x5',
      entries: [{ puuid: 'p1' }],
    });
    fake.routes.set('/lol/match/v5/matches/by-puuid/p1/ids', ['M1']);
    const m = apMatch('M1');
    fake.routes.set('/lol/match/v5/matches/M1', {
      ...m,
      info: { ...m.info, marker: MARK_MATCH },
      marker: MARK_MATCH,
    });
    const tl = mkTimeline([ev.buy(3, 1036, 5_000), ev.buy(3, 3031, 600_000)]);
    fake.routes.set('/lol/match/v5/matches/M1/timeline', {
      ...tl,
      marker: MARK_TL,
      info: { ...tl.info, marker: MARK_TL },
    });

    const collector = new MetaCollector({
      api: new RiotApi(client),
      store,
      log: { info() {}, warn() {}, debug() {} },
      platforms: ['la2'],
      tiers: ['challenger'],
      currentPatch: () => '16.23',
      items: INDEX,
      championsMap: CHAMPION_MAP,
      recheckMs: -1,
    });
    await collector.refreshLadders();
    await collector.runOnce();
    expect(store.summary().used).toBe(1); // se procesó

    // 1) la caché de Riot no tiene partidas ni timelines (solo escalera e ids)
    const keys = (db.prepare('SELECT key FROM riot_cache').all() as Array<{ key: string }>).map(
      (r) => r.key,
    );
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) expect(k).not.toMatch(/\/matches\/[^/]+(\/timeline)?$/);
    // 2) ningún byte del cuerpo crudo llegó al archivo de la base
    db.pragma('wal_checkpoint(TRUNCATE)');
    const bytes = Buffer.concat(
      fs
        .readdirSync(dir)
        .filter((f) => f.startsWith('nahizu-sensei.sqlite'))
        .map((f) => fs.readFileSync(path.join(dir, f))),
    ).toString('latin1');
    expect(bytes).not.toContain(MARK_MATCH);
    expect(bytes).not.toContain(MARK_TL);
    // 3) las filas por participante solo tienen los campos derivados (sin nombres ni puuids)
    const cols = (
      db.prepare('PRAGMA table_info(meta_participants)').all() as Array<{ name: string }>
    ).map((c) => c.name);
    expect(cols.join()).not.toMatch(/puuid|name|json|raw|body/i);
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('compactar siempre (VACUUM) aunque no haya nada que podar', () => {
  it('con always:true no falla sin filas para borrar y deja los agregados', () => {
    const db = openMemoryDb();
    const store = new MetaStore(db, { minSample: 5 });
    seed(store, '16.23', 6);
    store.aggregateAll();
    const r = store.pruneParticipants('16.23', { vacuum: true, always: true });
    expect(r.deleted).toBe(0);
    expect(
      store.total({ patch: '16.23', championId: 777, role: 'MIDDLE', profile: 'standard' }).games,
    ).toBe(6);
  });
});
