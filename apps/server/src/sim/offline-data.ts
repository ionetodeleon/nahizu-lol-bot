import fs from 'node:fs';
import path from 'node:path';
import type { DdragonLocaleData } from '@lolcoach/shared';
import { normalizeLocale } from '../ddragon/normalize';
import { openMemoryDb } from '../db';
import { MetaService } from '../meta/provider';
import { MetaStore } from '../meta/store';
import { seedSimMeta } from './seed-meta';

/** Data Dragon del snapshot (`fixtures/ddragon`), ya normalizado, sin pasar por la red ni por el servicio. */
export function loadSnapshot(fixturesDir: string, locale = 'es_MX'): DdragonLocaleData {
  const root = path.join(fixturesDir, 'ddragon');
  const [version] = JSON.parse(
    fs.readFileSync(path.join(root, 'versions.json'), 'utf8'),
  ) as string[];
  const read = (f: string) =>
    JSON.parse(fs.readFileSync(path.join(root, version!, locale, `${f}.json`), 'utf8')) as unknown;
  return normalizeLocale(locale, version!, {
    champion: read('champion'),
    item: read('item'),
    runesReforged: read('runesReforged'),
    summoner: read('summoner'),
  });
}

/** Meta sintética en memoria (para los chequeos y los tests): estándar y Meta Korea. */
export function simMeta(profile: 'standard' | 'high_elo' = 'standard'): {
  store: MetaStore;
  service: MetaService;
} {
  const store = new MetaStore(openMemoryDb(), { minSample: 30 });
  seedSimMeta(store, '16.23');
  return {
    store,
    service: new MetaService(
      store,
      () => '16.23',
      Date.now,
      () => profile,
    ),
  };
}
