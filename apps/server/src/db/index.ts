import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

export type Db = Database.Database;

/** Migraciones en orden. Nunca se edita una ya publicada: se agrega otra al final. */
export const MIGRATIONS: ReadonlyArray<{ id: number; sql: string }> = [
  {
    id: 1,
    sql: `
      CREATE TABLE riot_cache (
        key        TEXT PRIMARY KEY,
        body       TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      );
      CREATE INDEX riot_cache_expires ON riot_cache (expires_at);
    `,
  },
  {
    // Meta data: jugadores de la escalera, partidas vistas (dedup por matchId), filas por participante y agregados.
    id: 2,
    sql: `
      CREATE TABLE meta_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);

      CREATE TABLE meta_players (
        puuid        TEXT NOT NULL,
        platform     TEXT NOT NULL,
        tier         TEXT NOT NULL,
        last_checked INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (puuid, platform)
      );
      CREATE INDEX meta_players_due ON meta_players (platform, last_checked);

      -- Toda partida consultada queda registrada (también las descartadas): así no se vuelve a pedir.
      CREATE TABLE meta_matches (
        match_id     TEXT PRIMARY KEY,
        platform     TEXT NOT NULL,
        patch        TEXT NOT NULL,
        queue        INTEGER NOT NULL,
        duration     INTEGER NOT NULL,
        collected_at INTEGER NOT NULL,
        has_timeline INTEGER NOT NULL DEFAULT 0,
        skipped      TEXT            -- NULL = usada; si no, el motivo (patch, cola, remake, sin campeones de interés)
      );

      -- Una fila por participante. Sin nombres ni puuids.
      CREATE TABLE meta_participants (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        match_id     TEXT NOT NULL REFERENCES meta_matches(match_id) ON DELETE CASCADE,
        patch        TEXT NOT NULL,
        champion_id  INTEGER NOT NULL,
        role         TEXT NOT NULL,
        win          INTEGER NOT NULL,
        rune_page    TEXT NOT NULL,
        keystone     INTEGER NOT NULL,
        shards       TEXT NOT NULL,
        spells       TEXT NOT NULL,
        boots        INTEGER NOT NULL DEFAULT 0,
        items_final  TEXT NOT NULL,   -- JSON: legendarios finales
        enemy_tags   TEXT NOT NULL,   -- JSON: rasgos de la composición enemiga
        start_items  TEXT,            -- NULL si no hubo timeline
        first3       TEXT,
        skill_order  TEXT,
        skill_start  TEXT
      );
      CREATE INDEX meta_participants_group ON meta_participants (patch, champion_id, role);

      CREATE TABLE meta_agg (
        patch       TEXT NOT NULL,
        champion_id INTEGER NOT NULL,
        role        TEXT NOT NULL,
        category    TEXT NOT NULL,
        key         TEXT NOT NULL,
        ctx         TEXT NOT NULL DEFAULT '',
        games       INTEGER NOT NULL,
        wins        INTEGER NOT NULL,
        PRIMARY KEY (patch, champion_id, role, category, key, ctx)
      );
    `,
  },
];

export function migrate(db: Db, migrations = MIGRATIONS): number[] {
  db.exec(
    'CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)',
  );
  const done = new Set(
    (db.prepare('SELECT id FROM schema_migrations').all() as Array<{ id: number }>).map(
      (r) => r.id,
    ),
  );
  const applied: number[] = [];
  for (const m of [...migrations].sort((a, b) => a.id - b.id)) {
    if (done.has(m.id)) continue;
    db.transaction(() => {
      db.exec(m.sql);
      db.prepare('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)').run(
        m.id,
        Date.now(),
      );
    })();
    applied.push(m.id);
  }
  return applied;
}

/**
 * Abre `data/nahizu-sensei.sqlite` en modo WAL (el server y `pnpm meta:collect` lo comparten desde procesos distintos)
 * y aplica las migraciones pendientes.
 */
export function openDb(dataDir: string, file = 'nahizu-sensei.sqlite'): Db {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new Database(path.join(dataDir, file));
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  db.pragma('foreign_keys = ON');
  migrate(db);
  return db;
}

export function openMemoryDb(): Db {
  const db = new Database(':memory:');
  migrate(db);
  return db;
}
