import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { openDb } from '../src/db';
import type { ParticipantRow } from '../src/meta/extract';
import { canReplacePublished } from '../src/meta/share';
import { buildSeed, unpackSeed } from '../src/meta/seed';
import { MetaStore } from '../src/meta/store';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});
const tmp = (): string => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-'));
  dirs.push(d);
  return d;
};

const row = (o: Partial<ParticipantRow> = {}): ParticipantRow => ({
  championId: 777,
  role: 'MIDDLE',
  win: true,
  runePage: '8000:8001,8011,8021,8031|8100:8111,8121|5008,5008,5011',
  keystone: 8010,
  shards: '5008,5008,5011',
  spells: '4,14',
  boots: 3006,
  itemsFinal: [3031],
  enemyTags: [],
  startItems: '1055',
  first3: '3031>3036>3033',
  skillOrder: 'Q>E>W',
  skillStart: 'QEW',
  ...o,
});

describe('canReplacePublished: nunca una meta con menos muestra', () => {
  it('permite sin publicada, igual o más partidas', () => {
    expect(canReplacePublished(undefined, { games: 5 })).toBe(true);
    expect(canReplacePublished({ games: 100 }, { games: 100 })).toBe(true);
    expect(canReplacePublished({ games: 100 }, { games: 101 })).toBe(true);
  });
  it('rechaza una con menos partidas (7.595 vs 336.991) salvo con --force', () => {
    expect(canReplacePublished({ games: 336_991 }, { games: 7_595 })).toBe(false);
    expect(canReplacePublished({ games: 336_991 }, { games: 7_595 }, true)).toBe(true);
  });
});

describe('semilla del cron (meta:seed-ci)', { timeout: 30_000 }, () => {
  it('conserva la meta agregable y descarta todo lo personal', async () => {
    const dir = tmp();
    const db = openDb(dir);
    const store = new MetaStore(db, { minSample: 1 });
    store.insertMatch(
      {
        matchId: 'LA2_1',
        platform: 'la2',
        patch: '16.23',
        queue: 420,
        duration: 1800,
        hasTimeline: true,
      },
      [row()],
      { profiles: ['standard'] },
    );
    store.insertMatch(
      {
        matchId: 'me:LA2_9',
        platform: 'la2',
        patch: '16.23',
        queue: 420,
        duration: 1800,
        hasTimeline: true,
      },
      [row({ championId: 1 })],
      { profiles: ['personal'] },
    );
    store.upsertPlayers('la2', 'EMERALD', ['puuid-de-otro-jugador']);
    store.aggregateAll();
    store.kvSet('meta_label:standard', 'Builds (estándar)');
    store.kvSet('mastery_set', '1,2,3');
    db.exec('CREATE TABLE IF NOT EXISTS lp_snapshots_x (a TEXT)');
    db.close();

    const gz = path.join(dir, 'seed.gz');
    const s = await buildSeed(path.join(dir, 'nahizu-sensei.sqlite'), gz);
    expect(s.matches).toBe(1);
    expect(s.participants).toBe(1);
    expect(fs.existsSync(`${gz}.tmp.sqlite`)).toBe(false);

    const dest = path.join(tmp(), 'nahizu-sensei.sqlite');
    await unpackSeed(gz, dest);
    const out = new DatabaseSync(dest, { readOnly: true });
    const n = (sql: string) => Number((out.prepare(sql).get() as { n: number }).n);
    expect(n('SELECT COUNT(*) AS n FROM meta_participants')).toBe(1);
    expect(n("SELECT COUNT(*) AS n FROM meta_participants WHERE profile = 'personal'")).toBe(0);
    expect(n("SELECT COUNT(*) AS n FROM meta_agg WHERE profile = 'personal'")).toBe(0);
    expect(n('SELECT COUNT(*) AS n FROM meta_agg')).toBeGreaterThan(0);
    expect(n('SELECT COUNT(*) AS n FROM meta_players')).toBe(0);
    expect(n("SELECT COUNT(*) AS n FROM meta_kv WHERE key = 'mastery_set'")).toBe(0);
    expect(n("SELECT COUNT(*) AS n FROM meta_kv WHERE key = 'meta_label:standard'")).toBe(1);
    out.close();
    // La base sembrada abre y migra sin romperse (el cron la abre con openDb).
    const again = openDb(path.dirname(dest));
    expect(new MetaStore(again, { minSample: 1 }).hasMatch('LA2_1')).toBe(true);
    again.close();
  });
});
