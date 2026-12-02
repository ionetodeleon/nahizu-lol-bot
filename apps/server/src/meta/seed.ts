import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { DatabaseSync } from 'node:sqlite';

/**
 * Semilla de la base para el cron de GitHub Actions: una copia de TU base local con SOLO lo agregable de la meta (partidas recolectadas y sus
 * participantes, agregados, referencia por liga), sin nada personal (perfil, tus partidas, objetivos, caché de Riot) ni jugadores muestreados.
 * El cron la usa como punto de partida cuando su caché está vacía; así no arranca de cero ni publica una meta más chica que la tuya.
 */

/** Tablas que conservan sus filas (con las excepciones de abajo); de todas las demás se vacían las filas pero queda el esquema. */
const KEEP = new Set([
  'schema_migrations',
  'meta_matches',
  'meta_participants',
  'meta_agg',
  'meta_agg_v5',
  'meta_cells',
  'meta_bench',
  'meta_kv',
]);
/** Claves de `meta_kv` que se conservan (etiquetas de perfiles, fin del parche anterior, importaciones de meta). */
const KV_PREFIXES = ['meta_label:', 'oldpatch_end:', 'meta_import:'];
export const SEED_NAME = 'meta-seed.sqlite.gz';
export const SEED_TAG = 'meta-seed';

export interface SeedSummary {
  matches: number;
  participants: number;
  rawBytes: number;
  gzBytes: number;
}

const q = (id: string): string => `"${id.replace(/"/g, '""')}"`;

/** Copia `srcDb` a `outGz` (SQLite comprimido) con solo las filas agregables. No modifica la base de origen. */
export async function buildSeed(srcDb: string, outGz: string): Promise<SeedSummary> {
  if (!fs.existsSync(srcDb)) throw new Error(`No existe la base: ${srcDb}`);
  const tmp = `${outGz}.tmp.sqlite`;
  fs.rmSync(tmp, { force: true });
  const src = new DatabaseSync(srcDb, { readOnly: true });
  try {
    // VACUUM INTO da una copia consistente aunque la app esté abierta (WAL).
    src.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
  } finally {
    src.close();
  }
  const db = new DatabaseSync(tmp);
  try {
    const tables = (
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
        .all() as Array<{
        name: string;
      }>
    ).map((t) => t.name);
    for (const t of tables) if (!KEEP.has(t)) db.exec(`DELETE FROM ${q(t)}`);
    const cols = (t: string) =>
      (db.prepare(`PRAGMA table_info(${q(t)})`).all() as Array<{ name: string }>).map(
        (c) => c.name,
      );
    // Nunca el perfil personal (tus partidas), ni en participantes ni en agregados.
    for (const t of ['meta_participants', 'meta_agg', 'meta_agg_v5', 'meta_cells'])
      if (tables.includes(t) && cols(t).includes('profile'))
        db.exec(`DELETE FROM ${q(t)} WHERE profile = 'personal'`);
    if (tables.includes('meta_matches') && cols('meta_matches').includes('match_id'))
      db.exec("DELETE FROM meta_matches WHERE match_id LIKE 'me:%'");
    if (tables.includes('meta_kv')) {
      const keep = KV_PREFIXES.map(() => 'key LIKE ?').join(' OR ');
      db.prepare(`DELETE FROM meta_kv WHERE NOT (${keep})`).run(...KV_PREFIXES.map((p) => `${p}%`));
    }
    db.exec('PRAGMA wal_checkpoint(TRUNCATE); VACUUM');
    const count = (t: string): number =>
      tables.includes(t)
        ? Number((db.prepare(`SELECT COUNT(*) AS n FROM ${q(t)}`).get() as { n: number }).n)
        : 0;
    const matches = count('meta_matches');
    const participants = count('meta_participants');
    db.close();
    const rawBytes = fs.statSync(tmp).size;
    await pipeline(
      fs.createReadStream(tmp),
      zlib.createGzip({ level: 9 }),
      fs.createWriteStream(outGz),
    );
    return { matches, participants, rawBytes, gzBytes: fs.statSync(outGz).size };
  } finally {
    try {
      db.close();
    } catch {
      /* ya cerrada */
    }
    for (const f of [tmp, `${tmp}-wal`, `${tmp}-shm`]) fs.rmSync(f, { force: true });
  }
}

/** Descomprime la semilla en `dest` (la base de la carpeta de datos). Para el workflow y para probar. */
export async function unpackSeed(gz: string, dest: string): Promise<void> {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  await pipeline(fs.createReadStream(gz), zlib.createGunzip(), fs.createWriteStream(dest));
}
