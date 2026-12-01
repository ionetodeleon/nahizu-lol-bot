import fs from 'node:fs/promises';
import path from 'node:path';
import { DDRAGON_FILES, type DdragonFile } from './client';

/** Caché en disco: `<dataDir>/ddragon/<versión>/<locale>/<archivo>.json` */
export class DdragonStore {
  private readonly root: string;

  constructor(dataDir: string) {
    this.root = path.join(dataDir, 'ddragon');
  }

  private filePath(version: string, locale: string, file: DdragonFile): string {
    return path.join(this.root, version, locale, `${file}.json`);
  }

  async write(version: string, locale: string, file: DdragonFile, data: unknown): Promise<void> {
    const target = this.filePath(version, locale, file);
    await fs.mkdir(path.dirname(target), { recursive: true });
    const tmp = `${target}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data));
    await fs.rename(tmp, target);
  }

  async read(version: string, locale: string, file: DdragonFile): Promise<unknown | undefined> {
    try {
      return JSON.parse(await fs.readFile(this.filePath(version, locale, file), 'utf8'));
    } catch {
      return undefined;
    }
  }

  async has(version: string, locale: string, file: DdragonFile): Promise<boolean> {
    try {
      await fs.access(this.filePath(version, locale, file));
      return true;
    } catch {
      return false;
    }
  }

  async hasAll(version: string, locales: readonly string[]): Promise<boolean> {
    for (const locale of locales) {
      for (const file of DDRAGON_FILES) {
        if (!(await this.has(version, locale, file))) return false;
      }
    }
    return true;
  }

  async listVersions(): Promise<string[]> {
    try {
      const entries = await fs.readdir(this.root, { withFileTypes: true });
      return entries
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
        .sort(compareVersions)
        .reverse();
    } catch {
      return [];
    }
  }

  /** Borra versiones viejas dejando las `keep` más nuevas. */
  async prune(keep = 2): Promise<string[]> {
    const removed = (await this.listVersions()).slice(keep);
    await Promise.all(
      removed.map((v) => fs.rm(path.join(this.root, v), { recursive: true, force: true })),
    );
    return removed;
  }
}

/** Compara versiones tipo `14.20.1` numéricamente. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}
