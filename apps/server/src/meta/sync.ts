import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { META_PROFILES, type MetaProfile } from '@lolcoach/shared';
import {
  META_SCHEMA,
  MetaManifest,
  cmp,
  importMetaFile,
  unpackMetaFile,
  type ManifestEntry,
} from './share';
import type { MetaStore } from './store';

export type SyncStatus =
  | 'idle'
  | 'disabled'
  | 'local-data'
  | 'offline'
  | 'up-to-date'
  | 'imported'
  | 'incompatible'
  | 'error';

export interface MetaSummary {
  patch: string;
  matches: number;
  /** ISO del archivo importado (null si la meta es solo local). */
  generatedAt: string | null;
}

export interface SyncResult {
  status: SyncStatus;
  /** Parches importados en esta corrida. */
  imported: string[];
  /** Parches que ya estaban al día. */
  upToDate: string[];
  message: string;
  at: number;
}

export interface MetaSyncOptions {
  store: MetaStore;
  dataDir: string;
  /** Parche vigente (de Data Dragon). */
  currentPatch: () => string;
  baseUrl: string;
  enabled: boolean;
  log: { info(o: object, m?: string): void; warn(o: object, m?: string): void };
  fetch?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
}

const Seen = z.object({ sha256: z.string(), generatedAt: z.string() });
const CachedManifest = z.object({ etag: z.string().nullable(), body: MetaManifest });

/**
 * Descarga la meta compartida al iniciar: el manifiesto (con ETag) dice qué parches hay y su hash; solo se baja lo que cambió, se verifica el hash
 * y el schema, y se importa en una transacción. Todo queda en caché local (`<datos>/meta-cache`): sin internet se sigue con lo último importado.
 * Una instalación que recolecta sus propios datos de un parche NO lo pisa con el de otros. Nunca lanza: devuelve el estado.
 */
export class MetaSync {
  private last: SyncResult = {
    status: 'idle',
    imported: [],
    upToDate: [],
    message: 'Todavía no se buscó la meta.',
    at: 0,
  };
  private running: Promise<SyncResult> | undefined;
  private readonly cacheDir: string;

  constructor(private readonly o: MetaSyncOptions) {
    this.cacheDir = path.join(o.dataDir, 'meta-cache');
  }

  get status(): SyncResult {
    return this.last;
  }

  /**
   * Qué meta tiene la app en este momento (para «Acerca de»): el parche más nuevo (sin pasar el vigente) con datos del perfil,
   * las partidas ÚNICAS por matchId (si el archivo es viejo y no las trae, se estiman como filas ÷ 10) y cuándo se generó el archivo importado.
   * `null` si todavía no hay datos del perfil.
   */
  summary(profile: string): MetaSummary | null {
    const current = this.o.currentPatch();
    const rows = this.o.store
      .database()
      .prepare(
        "SELECT patch, SUM(games) AS g FROM meta_agg WHERE profile = ? AND category = 'total' GROUP BY patch",
      )
      .all(profile) as Array<{ patch: string; g: number }>;
    const best = rows
      .filter((r) => r.g > 0 && (!current || cmp(r.patch, current) <= 0))
      .sort((x, y) => cmp(y.patch, x.patch))[0];
    if (!best) return null;
    return {
      patch: best.patch,
      matches:
        this.o.store.matchCount(best.patch, profile as MetaProfile) || Math.round(best.g / 10),
      generatedAt: this.seen(best.patch, profile)?.generatedAt ?? null,
    };
  }

  /** Evita corridas simultáneas (el arranque y el botón de la UI). */
  sync(): Promise<SyncResult> {
    this.running ??= this.run()
      .catch((err): SyncResult =>
        this.done('error', `Falló la sincronización de la meta: ${String(err)}`),
      )
      .finally(() => {
        this.running = undefined;
      });
    return this.running;
  }

  private done(
    status: SyncStatus,
    message: string,
    imported: string[] = [],
    upToDate: string[] = [],
  ): SyncResult {
    this.last = { status, imported, upToDate, message, at: (this.o.now ?? Date.now)() };
    const level = status === 'error' || status === 'incompatible' ? 'warn' : 'info';
    this.o.log[level]({ status, imported, upToDate }, message);
    return this.last;
  }

  private async get(url: string, headers: Record<string, string> = {}): Promise<Response> {
    return (this.o.fetch ?? fetch)(url, {
      headers: { 'User-Agent': 'nahizu-sensei', ...headers },
      signal: AbortSignal.timeout(this.o.timeoutMs ?? 15_000),
    });
  }

  private readCachedManifest(): z.infer<typeof CachedManifest> | null {
    try {
      return CachedManifest.parse(
        JSON.parse(fs.readFileSync(path.join(this.cacheDir, 'manifest.json'), 'utf8')),
      );
    } catch {
      return null;
    }
  }

  private async manifest(): Promise<{ manifest: MetaManifest; offline: boolean } | null> {
    const cached = this.readCachedManifest();
    try {
      const res = await this.get(
        `${this.o.baseUrl}/meta-manifest.json`,
        cached?.etag ? { 'If-None-Match': cached.etag } : {},
      );
      if (res.status === 304 && cached) return { manifest: cached.body, offline: false };
      if (res.status === 404) return null; // todavía no se publicó nada
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = MetaManifest.parse(await res.json());
      fs.mkdirSync(this.cacheDir, { recursive: true });
      fs.writeFileSync(
        path.join(this.cacheDir, 'manifest.json'),
        JSON.stringify({ etag: res.headers.get('etag'), body }),
      );
      return { manifest: body, offline: false };
    } catch {
      // Sin internet (o GitHub caído): se usa el último manifiesto guardado, si hay.
      return cached
        ? { manifest: cached.body, offline: true }
        : { manifest: { schema: META_SCHEMA, updatedAt: '', patches: [] }, offline: true };
    }
  }

  private seen(patch: string, profile: string): z.infer<typeof Seen> | null {
    const raw = this.o.store.kvGet(`meta_import:${profile}:${patch}`);
    if (!raw) return null;
    try {
      return Seen.parse(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  /** Borra del caché los archivos que ya no están en la lista de lo que se necesita (por hash). */
  private pruneCache(wanted: ManifestEntry[]): void {
    try {
      const keep = new Set(wanted.map((e) => `${e.sha256}.json.gz`));
      for (const f of fs.readdirSync(this.cacheDir))
        if (f.endsWith('.json.gz') && !keep.has(f))
          fs.rmSync(path.join(this.cacheDir, f), { force: true });
    } catch {
      /* sin caché todavía */
    }
  }

  private async fetchFile(entry: ManifestEntry): Promise<Buffer | null> {
    const cacheFile = path.join(this.cacheDir, `${entry.sha256}.json.gz`);
    try {
      const cached = fs.readFileSync(cacheFile);
      if (cached.length === entry.bytes) return cached; // ya bajado (versión por hash)
    } catch {
      /* no está en caché */
    }
    const res = await this.get(`${this.o.baseUrl}/${entry.file}`);
    if (!res.ok) return null;
    const data = Buffer.from(await res.arrayBuffer());
    fs.mkdirSync(this.cacheDir, { recursive: true });
    // Se guarda por hash y solo si coincide (unpack lo verifica antes de importar).
    fs.writeFileSync(cacheFile, data);
    return data;
  }

  private async run(): Promise<SyncResult> {
    if (!this.o.enabled)
      return this.done('disabled', 'La descarga de la meta está desactivada (META_IMPORT=0).');
    const current = this.o.currentPatch();
    if (!current)
      return this.done('idle', 'Todavía no sé el parche vigente (Data Dragon no cargó).');
    const m = await this.manifest();
    if (!m || m.manifest.patches.length === 0)
      return this.done(
        m?.offline ? 'offline' : 'up-to-date',
        m?.offline
          ? 'Sin conexión: sigo con la meta que ya tenía.'
          : 'Todavía no hay meta publicada.',
      );
    if (m.manifest.schema > META_SCHEMA)
      return this.done(
        'incompatible',
        'La meta publicada es de una versión más nueva de la app: actualizá Nahizu Sensei.',
      );

    // El parche vigente y el anterior (los dos más nuevos que no superen el vigente).
    // Se baja cada perfil (estándar y alto elo) por separado.
    // Solo los perfiles públicos: `personal` (tus partidas) nunca se descarga ni se publica.
    const wanted = [
      ...new Set(m.manifest.patches.map((p) => p.profile).filter((p) => META_PROFILES.includes(p))),
    ].flatMap((profile) =>
      m.manifest.patches
        .filter((p) => p.profile === profile && cmp(p.patch, current) <= 0)
        .sort((a, b) => cmp(b.patch, a.patch))
        .slice(0, 2),
    );
    this.pruneCache(wanted);
    const imported: string[] = [];
    const upToDate: string[] = [];
    let incompatible = false;
    let failed = false;
    for (const entry of wanted) {
      // Quien recolecta sus propios datos de un parche no lo pisa con los de otros.
      if (this.o.store.hasParticipants(entry.patch, entry.profile)) {
        upToDate.push(entry.patch);
        continue;
      }
      if (this.seen(entry.patch, entry.profile)?.sha256 === entry.sha256) {
        upToDate.push(entry.patch);
        continue;
      }
      try {
        const data = await this.fetchFile(entry);
        if (!data) {
          failed = true;
          continue;
        }
        const file = unpackMetaFile(data, entry.sha256);
        if (file.schema > META_SCHEMA) {
          incompatible = true;
          continue;
        }
        if (file.patch !== entry.patch || file.profile !== entry.profile)
          throw new Error('el archivo es de otro parche');
        importMetaFile(this.o.store.database(), file);
        if (file.label) this.o.store.kvSet(`meta_label:${file.profile}`, file.label);
        if (file.matches > 0)
          this.o.store.kvSet(`matches_n:${file.patch}:${file.profile}`, String(file.matches));
        this.o.store.kvSet(
          `meta_import:${entry.profile}:${entry.patch}`,
          JSON.stringify({ sha256: entry.sha256, generatedAt: file.generatedAt }),
        );
        imported.push(entry.patch);
      } catch (err) {
        failed = true;
        this.o.log.warn(
          { patch: entry.patch, err: String(err) },
          'Meta: no pude importar este parche (sigo con lo anterior)',
        );
      }
    }
    if (imported.length > 0)
      return this.done(
        'imported',
        `Meta descargada: parche ${imported.join(', ')}.`,
        imported,
        upToDate,
      );
    if (incompatible)
      return this.done(
        'incompatible',
        'La meta publicada es de una versión más nueva de la app: actualizá Nahizu Sensei.',
        imported,
        upToDate,
      );
    if (failed)
      return this.done(
        m.offline ? 'offline' : 'error',
        m.offline
          ? 'Sin conexión: sigo con la meta que ya tenía.'
          : 'No pude descargar la meta; sigo con la que ya tenía.',
        imported,
        upToDate,
      );
    return this.done(
      m.offline ? 'offline' : 'up-to-date',
      m.offline
        ? 'Sin conexión: la meta que tengo está al día con lo último que vi.'
        : 'La meta ya está al día.',
      imported,
      upToDate,
    );
  }
}
