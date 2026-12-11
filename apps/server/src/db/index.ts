import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

type SqliteModule = { DatabaseSync: typeof DatabaseSync };

/**
 * SQLite viene dentro de Node (`node:sqlite`, Node ≥ 22.13): no hay módulo nativo que compilar, así que `pnpm install` funciona igual en Windows
 * sin Visual Studio ni Python (y el instalador de la fase 10 no depende de binarios por versión de Node).
 */
export type SqlValue = string | number | bigint | null | Uint8Array;
export type Row = Record<string, unknown>;

export interface Statement {
  /** Parámetros posicionales (`?`) o un único objeto con nombres (`@nombre`). */
  run(...params: SqlValue[] | [Record<string, SqlValue>]): { changes: number };
  get(...params: SqlValue[] | [Record<string, SqlValue>]): Row | undefined;
  all(...params: SqlValue[] | [Record<string, SqlValue>]): Row[];
}

export interface Db {
  exec(sql: string): void;
  prepare(sql: string): Statement;
  /** Envuelve `fn` en una transacción (anidable con savepoints): si lanza, se deshace todo. */
  transaction<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R;
  /** `PRAGMA …`; con `simple` devuelve solo el valor. */
  pragma(sql: string, opts?: { simple?: boolean }): unknown;
  close(): void;
}

const MIN_NODE = 'Node 22.13 o más nuevo';

/** Carga `node:sqlite` silenciando su aviso de "experimental" (ruido en la consola del usuario). */
function loadSqlite(): SqliteModule {
  const original = process.emitWarning;
  process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
    if (String(typeof warning === 'string' ? warning : warning.message).includes('SQLite')) return;
    return (original as (...a: unknown[]) => void).call(process, warning, ...rest);
  }) as typeof process.emitWarning;
  try {
    return createRequire(import.meta.url)('node:sqlite') as SqliteModule;
  } catch (err) {
    throw new Error(
      `Esta versión de Node (${process.version}) no trae SQLite integrado. Instalá ${MIN_NODE} (https://nodejs.org).`,
      { cause: err },
    );
  } finally {
    process.emitWarning = original;
  }
}

class SqliteDb implements Db {
  private depth = 0;
  constructor(private readonly raw: DatabaseSync) {}

  exec(sql: string): void {
    this.raw.exec(sql);
  }

  prepare(sql: string): Statement {
    const st = this.raw.prepare(sql);
    // node:sqlite devuelve objetos sin prototipo: se copian a objetos normales.
    const plain = (r: unknown) => (r ? { ...(r as Row) } : undefined);
    return {
      run: (...p) => {
        const r = st.run(...(p as never[]));
        return { changes: Number(r.changes) };
      },
      get: (...p) => plain(st.get(...(p as never[]))),
      all: (...p) => st.all(...(p as never[])).map((r) => ({ ...(r as Row) })),
    };
  }

  transaction<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
    return (...args: A) => {
      const outer = this.depth === 0;
      const sp = `sp_${this.depth}`;
      this.raw.exec(outer ? 'BEGIN' : `SAVEPOINT ${sp}`);
      this.depth++;
      try {
        const result = fn(...args);
        this.depth--;
        this.raw.exec(outer ? 'COMMIT' : `RELEASE ${sp}`);
        return result;
      } catch (err) {
        this.depth--;
        this.raw.exec(outer ? 'ROLLBACK' : `ROLLBACK TO ${sp}; RELEASE ${sp}`);
        throw err;
      }
    };
  }

  pragma(sql: string, opts?: { simple?: boolean }): unknown {
    const row = this.raw.prepare(`PRAGMA ${sql}`).get() as Row | undefined;
    if (!row) return undefined;
    return opts?.simple ? Object.values(row)[0] : { ...row };
  }

  close(): void {
    this.raw.close();
  }
}

function open(file: string): Db {
  const { DatabaseSync: Database } = loadSqlite();
  return new SqliteDb(new Database(file));
}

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
  {
    // Filtro por maestría: se guarda si un jugador sirve para los campeones de interés (y con qué prioridad) para no volver a consultarlo.
    id: 3,
    sql: `
      ALTER TABLE meta_players ADD COLUMN mastery_checked INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE meta_players ADD COLUMN useful INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE meta_players ADD COLUMN priority REAL NOT NULL DEFAULT 0;
      CREATE INDEX meta_players_useful ON meta_players (platform, useful, priority);
    `,
  },
  {
    // Registro por partida de cada recomendación y sus motivos (alimenta el "por qué" del análisis post-partida del backlog). Sin nombres de jugadores.
    id: 4,
    sql: `
      CREATE TABLE rec_log (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        game_key     TEXT NOT NULL,
        at           REAL NOT NULL,
        gold         INTEGER NOT NULL,
        trigger      TEXT NOT NULL,
        next_item    INTEGER NOT NULL,
        path         TEXT NOT NULL,
        source       TEXT NOT NULL,
        reason       TEXT NOT NULL,
        reasons_json TEXT NOT NULL,
        threat_json  TEXT NOT NULL,
        meta_json    TEXT,
        created_at   INTEGER NOT NULL
      );
      CREATE INDEX rec_log_game ON rec_log (game_key, at);
    `,
  },
  {
    // Perfiles de la meta (estándar / alto elo): cada fila y cada agregado lleva su perfil. Lo recolectado hasta ahora fue Master+, así que queda como `high_elo`.
    id: 5,
    sql: `
      ALTER TABLE meta_participants ADD COLUMN profile TEXT NOT NULL DEFAULT 'high_elo';
      ALTER TABLE meta_participants ADD COLUMN tier TEXT NOT NULL DEFAULT '';
      DROP INDEX IF EXISTS meta_participants_group;
      CREATE INDEX meta_participants_group ON meta_participants (patch, profile, champion_id, role);

      -- meta_agg: la clave primaria cambia (suma el perfil), así que se reconstruye.
      CREATE TABLE meta_agg_v5 (
        patch       TEXT NOT NULL,
        profile     TEXT NOT NULL,
        champion_id INTEGER NOT NULL,
        role        TEXT NOT NULL,
        category    TEXT NOT NULL,
        key         TEXT NOT NULL,
        ctx         TEXT NOT NULL DEFAULT '',
        games       INTEGER NOT NULL,
        wins        INTEGER NOT NULL,
        PRIMARY KEY (patch, profile, champion_id, role, category, key, ctx)
      );
      INSERT INTO meta_agg_v5 (patch, profile, champion_id, role, category, key, ctx, games, wins)
        SELECT patch, 'high_elo', champion_id, role, category, key, ctx, games, wins FROM meta_agg;
      DROP TABLE meta_agg;
      ALTER TABLE meta_agg_v5 RENAME TO meta_agg;

      -- Una partida puede servir a más de un perfil (la de un Master de Corea cuenta para los dos): perfiles separados por coma.
      ALTER TABLE meta_matches ADD COLUMN profiles TEXT NOT NULL DEFAULT 'high_elo';

      ALTER TABLE meta_players ADD COLUMN division TEXT NOT NULL DEFAULT '';
      -- Avance de la paginación de las ligas con divisiones (Esmeralda, Diamante…): para muestrear parejo entre ligas y regiones.
      CREATE TABLE meta_cells (
        platform  TEXT NOT NULL,
        tier      TEXT NOT NULL,
        division  TEXT NOT NULL,
        next_page INTEGER NOT NULL DEFAULT 1,
        exhausted INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (platform, tier, division)
      );
    `,
  },
  {
    id: 6,
    sql: `
      -- Historial de LP del jugador (pantalla de perfil): un punto cada vez que cambia el rango. Solo derivados (liga, división, LP): nada de partidas.
      CREATE TABLE lp_snapshots (
        id       INTEGER PRIMARY KEY AUTOINCREMENT,
        puuid    TEXT NOT NULL,
        queue    TEXT NOT NULL,
        at       INTEGER NOT NULL,
        tier     TEXT NOT NULL,
        division TEXT NOT NULL,
        lp       INTEGER NOT NULL
      );
      CREATE INDEX idx_lp_snapshots ON lp_snapshots (puuid, queue, at);
    `,
  },
  {
    id: 7,
    sql: `
      -- Referencia por liga y rol (pantalla de perfil): SUMAS de lo que hicieron los jugadores recolectados (asesinatos, muertes, asistencias, súbditos,
      -- visión, duración). Son totales, no partidas: de ahí salen CS/min, KDA, muertes/min y visión/min de "tu liga".
      CREATE TABLE meta_bench (
        tier         TEXT NOT NULL,
        role         TEXT NOT NULL,
        games        INTEGER NOT NULL DEFAULT 0,
        wins         INTEGER NOT NULL DEFAULT 0,
        kills        INTEGER NOT NULL DEFAULT 0,
        deaths       INTEGER NOT NULL DEFAULT 0,
        assists      INTEGER NOT NULL DEFAULT 0,
        cs           INTEGER NOT NULL DEFAULT 0,
        vision       INTEGER NOT NULL DEFAULT 0,
        duration_sec INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (tier, role)
      );
    `,
  },
  {
    id: 8,
    sql: `
      -- Análisis post-partida (uno por partida): JSON completo + el conteo de errores por tipo para ver el progreso entre partidas.
      CREATE TABLE post_games (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        game_key      TEXT NOT NULL UNIQUE,
        ended_at      INTEGER NOT NULL,
        champion_name TEXT NOT NULL,
        role          TEXT NOT NULL,
        win           INTEGER,
        duration_sec  INTEGER NOT NULL,
        analysis_json TEXT NOT NULL,
        errors_json   TEXT NOT NULL
      );
      CREATE INDEX idx_post_games_ended ON post_games (ended_at);
    `,
  },
  {
    id: 9,
    sql: `
      -- Emparejamientos (rival de línea) y sinergias (compañero de dúo) para el coach de draft. 0 = no se sabe (partidas anteriores a esta migración).
      ALTER TABLE meta_participants ADD COLUMN opponent INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE meta_participants ADD COLUMN partner INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    id: 10,
    sql: `
      -- Ficha del matchup (champ select): se calcula una vez por campeón propio + rival + parche y se reutiliza (no se vuelve a llamar a la IA).
      CREATE TABLE matchup_cache (
        me        TEXT NOT NULL,
        rival     TEXT NOT NULL,
        patch     TEXT NOT NULL,
        sheet_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (me, rival, patch)
      );
    `,
  },
  {
    id: 11,
    sql: `
      -- Objetivos semanales: los elige, edita o descarta el usuario. El progreso se calcula con las partidas analizadas de la semana (post_games).
      CREATE TABLE weekly_goals (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        week_start  INTEGER NOT NULL,
        type        TEXT NOT NULL,
        target      REAL NOT NULL,
        status      TEXT NOT NULL DEFAULT 'active',
        why         TEXT NOT NULL DEFAULT '',
        created_at  INTEGER NOT NULL
      );
      CREATE INDEX idx_weekly_goals_week ON weekly_goals (week_start);
      -- Marca de que ya se propusieron objetivos esta semana (para no volver a proponer los que el usuario descartó).
      CREATE TABLE weekly_goal_weeks (week_start INTEGER PRIMARY KEY, proposed_at INTEGER NOT NULL);
    `,
  },
  {
    id: 12,
    sql: `
      -- Rutas de apertura de la jungla (ver jungle.ts): ruta con su lado del mapa y minuto del primer gank/cangrejo. NULL = no es jungla o no hubo ruta reconocible.
      ALTER TABLE meta_participants ADD COLUMN jg_route TEXT;
      ALTER TABLE meta_participants ADD COLUMN jg_first INTEGER;
    `,
  },
  {
    id: 13,
    sql: `
      -- Aumentos elegidos (ARAM Caos y Arena), ids separados por coma y ordenados. NULL = no aplica.
      ALTER TABLE meta_participants ADD COLUMN augments TEXT;
    `,
  },
  {
    id: 14,
    sql: `
      -- Jugadores vistos en partidas de un modo (ARAM, Caos, URF, Arena): de ahí salen los próximos a revisar (los modos no tienen escalera).
      CREATE TABLE IF NOT EXISTS meta_mode_seeds (
        platform TEXT NOT NULL,
        mode TEXT NOT NULL,
        puuid TEXT NOT NULL,
        checked_at INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (platform, mode, puuid)
      );
      CREATE INDEX IF NOT EXISTS idx_mode_seeds_due ON meta_mode_seeds (platform, mode, checked_at);
    `,
  },
  {
    id: 15,
    sql: `
      -- Ban rate de la tier list: cuántas veces se baneó cada campeón y de cuántas partidas de clasificatoria (por parche y perfil).
      CREATE TABLE IF NOT EXISTS meta_bans (
        patch TEXT NOT NULL,
        profile TEXT NOT NULL,
        champion_id INTEGER NOT NULL,
        bans INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (patch, profile, champion_id)
      );
      CREATE TABLE IF NOT EXISTS meta_ban_matches (
        patch TEXT NOT NULL,
        profile TEXT NOT NULL,
        matches INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (patch, profile)
      );
    `,
  },
  {
    id: 16,
    sql: `
      -- Orden de subida de habilidades de los primeros 18 niveles (letras Q/W/E/R) y plataforma de la partida (región), para filtrar después por región.
      ALTER TABLE meta_participants ADD COLUMN skill_seq TEXT;
      ALTER TABLE meta_participants ADD COLUMN platform TEXT NOT NULL DEFAULT '';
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
  const db = open(path.join(dataDir, file));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
  migrate(db);
  return db;
}

export function openMemoryDb(): Db {
  const db = open(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  migrate(db);
  return db;
}
