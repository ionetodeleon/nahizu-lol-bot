import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { AUGMENT_PROFILES, BenchRow, MetaProfile } from '@lolcoach/shared';
import { z } from 'zod';
import type { Db } from '../db';
import type { MetaStore } from './store';

/**
 * Formato de la meta compartida: lo que `pnpm meta:publish` sube al repo de releases y las demás instalaciones descargan.
 * Solo AGREGADOS (por parche, campeón y rol): cantidades de partidas y victorias. Sin partidas, sin timelines, sin nombres ni puuids.
 */
/** Esquema de los ARCHIVOS de meta: 3 = trae filas de aumentos (solo ARAM Caos y Arena); las apps viejas los descartan sin afectar a los demás perfiles. */
export const META_SCHEMA = 3;
/** Esquema del manifiesto: sigue en 2 para que las apps viejas lo lean. */
export const MANIFEST_SCHEMA = 2;

/** Categorías que la app realmente lee (se descartan las que nadie usa para que el archivo pese poco). */
export const SHARED_CATEGORIES = [
  'total',
  'rune_page',
  'spells',
  'boots',
  'item',
  'start_items',
  'skill_order',
  'core_step',
  'slot_item',
  'matchup',
  'synergy',
  'jg_route',
  'jg_first',
  'augment',
] as const;
export type SharedCategory = (typeof SHARED_CATEGORIES)[number];

/**
 * El orden de subida (`skill_seq`) viaja como `skill_order` con `ctx = 'seq'`: los clientes viejos solo leen `ctx = ''`, así que lo ignoran
 * y el archivo sigue siendo válido para ellos.
 */
const SEQ_CTX = 'seq';

const Row = z.tuple([
  z.enum(SHARED_CATEGORIES),
  z.string().max(300),
  z.string().max(40),
  z.number().int().min(0),
  z.number().int().min(0),
]);

export const MetaFile = z.object({
  schema: z.number().int(),
  /** Perfil de la meta (estándar o alto elo). Los archivos del esquema 1 no lo traían: eran de alto elo. */
  profile: MetaProfile.default('high_elo'),
  /** Cómo se llama para el usuario ("Builds (estándar) · Esmeralda+"). */
  label: z.string().max(120).default(''),
  patch: z.string().regex(/^\d+\.\d+$/),
  generatedAt: z.string(),
  minSample: z.number().int().min(1),
  /** Partidas únicas (por matchId) detrás del archivo; 0 = el archivo no lo traía (se estima). */
  matches: z.number().int().min(0).default(0),
  groups: z
    .array(z.object({ c: z.number().int(), r: z.string().max(20), rows: z.array(Row).max(20_000) }))
    .max(20_000),
  /** Referencia por liga y rol (CS/min, KDA, muertes/min, visión/min de cada liga) para la pantalla de perfil. Solo lo trae el perfil estándar. */
  bench: z.array(BenchRow).max(2000).default([]),
});
export type MetaFile = z.infer<typeof MetaFile>;

export const ManifestEntry = z.object({
  patch: z.string(),
  profile: MetaProfile.default('high_elo'),
  file: z.string().regex(/^[\w.-]+$/),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  bytes: z.number().int().min(0),
  generatedAt: z.string(),
  games: z.number().int().min(0),
  groups: z.number().int().min(0),
});
export type ManifestEntry = z.infer<typeof ManifestEntry>;

export const MetaManifest = z.object({
  schema: z.number().int(),
  updatedAt: z.string(),
  patches: z.array(ManifestEntry),
});
export type MetaManifest = z.infer<typeof MetaManifest>;

export const sha256 = (data: Uint8Array): string =>
  crypto.createHash('sha256').update(data).digest('hex');

export interface PublishOptions {
  /** Cómo se llama el perfil para el usuario. */
  label?: string;
  /** Solo grupos (campeón + rol) con al menos esta cantidad de partidas: lo demás es ruido y agranda el archivo. */
  minSample: number;
  /** Páginas de runas por grupo (las más jugadas). */
  maxRunePages?: number;
  /** Ítems iniciales por grupo. */
  maxStartItems?: number;
  now?: () => Date;
}

/** ¿Se publican las victorias de esta categoría? No las de aumentos ni las de ítems/dúos de Arena. */
export const publishesWins = (profile: MetaProfile, category: string): boolean =>
  !(
    category === 'augment' ||
    (profile === 'arena' && (category === 'item' || category === 'synergy'))
  );

/** Arma el archivo de la meta de UN parche a partir de los agregados locales. */
export function buildMetaFile(
  store: MetaStore,
  patch: string,
  profile: MetaProfile,
  o: PublishOptions,
): MetaFile {
  const db = store.database();
  const maxRunes = o.maxRunePages ?? 8;
  const maxStart = o.maxStartItems ?? 10;
  const groups = db
    .prepare(
      "SELECT champion_id AS c, role AS r, games FROM meta_agg WHERE patch = ? AND profile = ? AND category = 'total'",
    )
    .all(patch, profile) as Array<{ c: number; r: string; games: number }>;
  const out: MetaFile['groups'] = [];
  for (const g of groups) {
    if (g.games < o.minSample) continue;
    const rows = db
      .prepare(
        `SELECT category, key, ctx, games, wins FROM meta_agg WHERE patch = ? AND profile = ? AND champion_id = ? AND role = ? AND category IN (${[...SHARED_CATEGORIES, 'skill_seq'].map(() => '?').join(',')})`,
      )
      .all(patch, profile, g.c, g.r, ...SHARED_CATEGORIES, 'skill_seq') as Array<{
      category: SharedCategory | 'skill_seq';
      key: string;
      ctx: string;
      games: number;
      wins: number;
    }>;
    const top = (cat: SharedCategory, n: number) => {
      const best = new Set(
        rows
          .filter((r) => r.category === cat)
          .sort((a, b) => b.games - a.games || a.key.localeCompare(b.key))
          .slice(0, n)
          .map((r) => r.key),
      );
      return (r: (typeof rows)[number]) => r.category !== cat || best.has(r.key);
    };
    const keepSeq = top('skill_seq' as SharedCategory, 160);
    // Ranuras 4 a 6: las 8 opciones más jugadas de cada una (con sus filas por composición enemiga).
    const slotKeep = new Map<number, Set<string>>();
    for (const slot of [4, 5, 6]) {
      slotKeep.set(
        slot,
        new Set(
          rows
            .filter(
              (r) => r.category === 'slot_item' && r.ctx === '' && r.key.startsWith(`${slot}:`),
            )
            .sort((a, b) => b.games - a.games || a.key.localeCompare(b.key))
            .slice(0, 8)
            .map((r) => r.key),
        ),
      );
    }
    const keepSlots = (r: (typeof rows)[number]) =>
      r.category !== 'slot_item' || !!slotKeep.get(Number(r.key.split(':')[0]))?.has(r.key);
    const keepRoutes = top('jg_route', 10);
    const keptRoutes = new Set(
      rows.filter((r) => r.category === 'jg_route' && keepRoutes(r)).map((r) => r.key),
    );
    const keepFirst = (r: (typeof rows)[number]) =>
      r.category !== 'jg_first' || keptRoutes.has(r.key);
    const keepAugments = top('augment', 120);
    const keepMatchup = top('matchup', 40);
    const keepSynergy = top('synergy', 25);
    const keepRunes = top('rune_page', maxRunes);
    const keepStart = top('start_items', maxStart);
    out.push({
      c: g.c,
      r: g.r,
      rows: rows
        .filter(
          (r) =>
            keepSeq(r) &&
            keepRunes(r) &&
            keepStart(r) &&
            keepSlots(r) &&
            keepMatchup(r) &&
            keepAugments(r) &&
            keepSynergy(r) &&
            keepRoutes(r) &&
            keepFirst(r),
        )
        .map(
          (r) =>
            [
              r.category === 'skill_seq' ? 'skill_order' : r.category,
              r.key,
              r.category === 'skill_seq' ? SEQ_CTX : r.ctx,
              r.games,
              // El archivo es público: nunca lleva winrate de aumentos ni de ítems/dúos de Arena (aunque la base local viejo lo tenga).
              publishesWins(profile, r.category) ? r.wins : 0,
            ] as MetaFile['groups'][number]['rows'][number],
        ),
    });
  }
  out.sort((a, b) => a.c - b.c || a.r.localeCompare(b.r));
  return {
    schema: (AUGMENT_PROFILES as readonly string[]).includes(profile) ? META_SCHEMA : 2,
    profile,
    label: o.label ?? '',
    patch,
    generatedAt: (o.now?.() ?? new Date()).toISOString(),
    minSample: o.minSample,
    matches: store.matchCount(patch, profile),
    groups: out,
    bench: profile === 'standard' ? store.benchRows() : [],
  };
}

export interface Publication {
  file: MetaFile;
  gz: Buffer;
  entry: ManifestEntry;
}

export function packMetaFile(file: MetaFile): Publication {
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(file)), { level: 9 });
  const games = file.groups.reduce(
    (a, g) => a + (g.rows.find((r) => r[0] === 'total')?.[3] ?? 0),
    0,
  );
  return {
    file,
    gz,
    entry: {
      patch: file.patch,
      profile: file.profile,
      file: `meta-${file.patch}-${file.profile}.json.gz`,
      sha256: sha256(gz),
      bytes: gz.length,
      generatedAt: file.generatedAt,
      games,
      groups: file.groups.length,
    },
  };
}

/** Agrega/reemplaza la entrada de (parche, perfil) y conserva solo los N parches más nuevos de CADA perfil. */
export function mergeManifest(
  existing: MetaManifest | null,
  entry: ManifestEntry,
  now: Date = new Date(),
  keep = 3,
): MetaManifest {
  const all = [
    ...(existing?.patches ?? []).filter(
      (p) => !(p.patch === entry.patch && p.profile === entry.profile),
    ),
    entry,
  ];
  const patches = [...new Set(all.map((p) => p.profile))].flatMap((profile) =>
    all
      .filter((p) => p.profile === profile)
      .sort((a, b) => cmp(b.patch, a.patch))
      .slice(0, keep),
  );
  return { schema: MANIFEST_SCHEMA, updatedAt: now.toISOString(), patches };
}

/**
 * ¿Se puede publicar `candidate` en lugar de lo ya publicado para el mismo parche y perfil? Nunca se reemplaza una meta con MÁS partidas por una con menos
 * (una base nueva, una caché vacía u otra máquina); solo se permite con `force`.
 */
export function canReplacePublished(
  published: Pick<ManifestEntry, 'games'> | undefined,
  candidate: Pick<ManifestEntry, 'games'>,
  force = false,
): boolean {
  return force || !published || candidate.games >= published.games;
}

export const cmp = (a: string, b: string): number => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
};

/** Valida y descomprime un archivo descargado. Lanza si el hash no coincide, no es gzip/JSON o no cumple el schema. */
export function unpackMetaFile(gz: Uint8Array, expectedSha: string): MetaFile {
  if (sha256(gz) !== expectedSha) throw new Error('el archivo descargado no coincide con su hash');
  let json: unknown;
  try {
    json = JSON.parse(zlib.gunzipSync(gz, { maxOutputLength: 200 * 1024 * 1024 }).toString('utf8'));
  } catch {
    throw new Error('el archivo de la meta está dañado');
  }
  const parsed = MetaFile.safeParse(json);
  if (!parsed.success)
    throw new Error(
      `el archivo de la meta no es válido: ${parsed.error.issues[0]?.message ?? '?'}`,
    );
  return parsed.data;
}

/** Reemplaza los agregados del parche por los del archivo (solo para instalaciones SIN datos locales de ese parche). */
export function importMetaFile(db: Db, file: MetaFile): { groups: number; rows: number } {
  const del = db.prepare('DELETE FROM meta_agg WHERE patch = ? AND profile = ?');
  const ins = db.prepare(
    'INSERT INTO meta_agg (patch, profile, champion_id, role, category, key, ctx, games, wins) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  // La referencia por liga se queda con la muestra más grande (no es de un parche: se acumula).
  const bench = db.prepare(
    `INSERT INTO meta_bench (tier, role, games, wins, kills, deaths, assists, cs, vision, duration_sec) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(tier, role) DO UPDATE SET games = excluded.games, wins = excluded.wins, kills = excluded.kills, deaths = excluded.deaths,
       assists = excluded.assists, cs = excluded.cs, vision = excluded.vision, duration_sec = excluded.duration_sec
     WHERE excluded.games > meta_bench.games`,
  );
  let rows = 0;
  db.transaction(() => {
    for (const b of file.bench)
      bench.run(
        b.tier.toUpperCase(),
        b.role.toLowerCase(),
        b.games,
        b.wins,
        b.kills,
        b.deaths,
        b.assists,
        b.cs,
        b.vision,
        b.durationSec,
      );
    del.run(file.patch, file.profile);
    for (const g of file.groups)
      for (const [cat, key, ctx0, games, wins] of g.rows) {
        const seq = cat === 'skill_order' && ctx0 === SEQ_CTX;
        const category = seq ? 'skill_seq' : cat;
        const ctx = seq ? '' : ctx0;
        ins.run(
          file.patch,
          file.profile,
          g.c,
          g.r,
          category,
          key,
          ctx,
          games,
          publishesWins(file.profile, category) ? Math.min(wins, games) : 0, // archivos viejos traían winrates de aumentos: se descartan
        );
        rows++;
      }
  })();
  return { groups: file.groups.length, rows };
}
