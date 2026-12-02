import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MIGRATIONS, migrate, openDb, openMemoryDb } from '../src/db';
import { MemoryCache, SqliteCache } from '../src/riot/cache';

describe('base de datos', () => {
  it('aplica las migraciones una sola vez (idempotente)', () => {
    const db = openMemoryDb();
    expect(migrate(db)).toEqual([]);
    expect((db.prepare('SELECT COUNT(*) n FROM schema_migrations').get() as { n: number }).n).toBe(
      MIGRATIONS.length,
    );
  });

  it('aplica solo las migraciones nuevas sobre una base existente', () => {
    const db = openMemoryDb();
    const applied = migrate(db, [
      ...MIGRATIONS,
      { id: 999, sql: 'CREATE TABLE extra (x INTEGER)' },
    ]);
    expect(applied).toEqual([999]);
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name = 'extra'").get()).toBeDefined();
  });

  it('una migración que falla no deja nada a medias', () => {
    const db = openMemoryDb();
    expect(() =>
      migrate(db, [
        ...MIGRATIONS,
        { id: 50, sql: 'CREATE TABLE ok_t (x); CREATE TABLE ok_t (x);' },
      ]),
    ).toThrow();
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name = 'ok_t'").get()).toBeUndefined();
    expect(db.prepare('SELECT id FROM schema_migrations WHERE id = 50').get()).toBeUndefined();
  });

  it('abre el archivo en modo WAL y dos conexiones comparten datos (server + meta:collect)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'db-'));
    const a = openDb(dir);
    const b = openDb(dir);
    expect(a.pragma('journal_mode', { simple: true })).toBe('wal');
    new SqliteCache(a).set('k', '{"x":1}', 60_000);
    expect(new SqliteCache(b).get('k')).toBe('{"x":1}');
    a.close();
    b.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe.each([
  ['memoria', (now: () => number) => new MemoryCache(now)],
  ['SQLite', (now: () => number) => new SqliteCache(openMemoryDb(), now)],
])('caché %s', (_name, make) => {
  it('respeta el TTL', () => {
    let t = 1000;
    const c = make(() => t);
    c.set('a', '1', 500);
    expect(c.get('a')).toBe('1');
    t = 1499;
    expect(c.get('a')).toBe('1');
    t = 1500;
    expect(c.get('a')).toBeUndefined();
  });

  it('sobrescribe una clave existente', () => {
    const c = make(() => 0);
    c.set('a', '1', 100);
    c.set('a', '2', 100);
    expect(c.get('a')).toBe('2');
  });
});

it('SqliteCache.purge borra lo vencido', () => {
  let t = 0;
  const c = new SqliteCache(openMemoryDb(), () => t);
  c.set('viejo', '1', 10);
  c.set('nuevo', '2', 1000);
  t = 100;
  expect(c.purge()).toBe(1);
  expect(c.get('nuevo')).toBe('2');
});
