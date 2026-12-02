import { RawVersions } from './raw';

export const DDRAGON_BASE = 'https://ddragon.leagueoflegends.com';
export const DDRAGON_FILES = ['champion', 'item', 'runesReforged', 'summoner'] as const;
export type DdragonFile = (typeof DDRAGON_FILES)[number];

export interface DdragonClientOptions {
  baseUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  retries?: number;
}

export class DdragonClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly retries: number;

  constructor(opts: DdragonClientOptions = {}) {
    this.baseUrl = opts.baseUrl ?? DDRAGON_BASE;
    this.fetchImpl = opts.fetch ?? fetch;
    this.timeoutMs = opts.timeoutMs ?? 15_000;
    this.retries = opts.retries ?? 2;
  }

  private async getJson(url: string): Promise<unknown> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      try {
        const res = await this.fetchImpl(url, { signal: AbortSignal.timeout(this.timeoutMs) });
        if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
        return await res.json();
      } catch (err) {
        lastError = err;
        if (attempt < this.retries) await new Promise((r) => setTimeout(r, 300 * 2 ** attempt));
      }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  /** Última versión de parche (primer elemento de `versions.json`). */
  async latestVersion(): Promise<string> {
    const versions = RawVersions.parse(await this.getJson(`${this.baseUrl}/api/versions.json`));
    return versions[0] as string;
  }

  /** Detalle de un campeón (habilidades con enfriamientos). `id` es la clave de Data Dragon ("MonkeyKing"). */
  fetchChampion(version: string, locale: string, id: string): Promise<unknown> {
    return this.getJson(
      `${this.baseUrl}/cdn/${version}/data/${locale}/champion/${encodeURIComponent(id)}.json`,
    );
  }

  fetchFile(version: string, locale: string, file: DdragonFile): Promise<unknown> {
    return this.getJson(`${this.baseUrl}/cdn/${version}/data/${locale}/${file}.json`);
  }
}
