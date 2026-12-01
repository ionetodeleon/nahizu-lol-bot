import type { DdragonLocaleData, DdragonStatus } from '@lolcoach/shared';
import type { FastifyBaseLogger } from 'fastify';
import { DDRAGON_FILES, DdragonClient } from './client';
import { normalizeLocale, type RawDdragonFiles } from './normalize';
import { DdragonStore } from './store';

export interface DdragonServiceOptions {
  dataDir: string;
  /** Locales a cachear. La primera es la "principal" (UI). */
  locales: readonly string[];
  client?: DdragonClient;
  log: Pick<FastifyBaseLogger, 'info' | 'warn' | 'error'>;
}

export class DdragonService {
  private readonly store: DdragonStore;
  private readonly client: DdragonClient;
  private version: string | null = null;
  private source: DdragonStatus['source'] = 'none';
  private data = new Map<string, DdragonLocaleData>();

  constructor(private readonly opts: DdragonServiceOptions) {
    this.store = new DdragonStore(opts.dataDir);
    this.client = opts.client ?? new DdragonClient();
  }

  /**
   * Carga la última versión (descargando lo que falte). Si no hay red usa la versión
   * más nueva que esté completa en caché. Nunca lanza: queda en `source: 'none'` si no hay nada.
   */
  async refresh(): Promise<DdragonStatus> {
    const { log, locales } = this.opts;
    let version: string | null = null;
    let source: DdragonStatus['source'] = 'network';
    try {
      const latest = await this.client.latestVersion();
      await this.download(latest);
      version = latest;
    } catch (err) {
      log.warn({ err }, 'Data Dragon: sin red o descarga incompleta, uso la caché local');
    }
    if (!version) {
      source = 'cache';
      for (const v of await this.store.listVersions()) {
        if (await this.store.hasAll(v, locales)) {
          version = v;
          break;
        }
      }
    }
    if (!version) {
      log.error('Data Dragon: no hay datos en red ni en caché');
      return this.status();
    }
    const data = new Map<string, DdragonLocaleData>();
    for (const locale of locales) data.set(locale, await this.loadLocale(version, locale));
    this.data = data;
    this.version = version;
    this.source = source;
    await this.store.prune(2);
    log.info({ version, source, locales }, 'Data Dragon listo');
    return this.status();
  }

  private async download(version: string): Promise<void> {
    for (const locale of this.opts.locales) {
      for (const file of DDRAGON_FILES) {
        if (await this.store.has(version, locale, file)) continue;
        this.opts.log.info({ version, locale, file }, 'Data Dragon: descargando');
        await this.store.write(
          version,
          locale,
          file,
          await this.client.fetchFile(version, locale, file),
        );
      }
    }
  }

  private async loadLocale(version: string, locale: string): Promise<DdragonLocaleData> {
    const raw = {} as Record<string, unknown>;
    for (const file of DDRAGON_FILES) raw[file] = await this.store.read(version, locale, file);
    return normalizeLocale(locale, version, raw as unknown as RawDdragonFiles);
  }

  get(locale: string): DdragonLocaleData | undefined {
    return this.data.get(locale);
  }

  status(): DdragonStatus {
    const main = this.data.get(this.opts.locales[0] ?? '');
    return {
      version: this.version,
      locales: [...this.data.keys()],
      counts: main
        ? {
            champions: main.champions.length,
            items: main.items.length,
            runes: main.runes.length,
            spells: main.spells.length,
          }
        : null,
      source: this.source,
    };
  }
}
