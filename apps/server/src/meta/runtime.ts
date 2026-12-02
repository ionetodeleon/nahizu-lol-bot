import type { Champion, ItemIndex } from '@lolcoach/shared';
import { createItemIndex } from '@lolcoach/shared';
import type { Config } from '../config';
import { openDb, type Db } from '../db';
import { DdragonService } from '../ddragon/service';
import { createLogger } from '../logger';
import { patchOf } from '../riot/endpoints';
import { MetaStore } from './store';

export interface MetaRuntime {
  db: Db;
  store: MetaStore;
  champions: Champion[];
  championsMap: ReadonlyMap<number, Champion>;
  items: ItemIndex;
  /** Parche vigente según Data Dragon (`16.23`). */
  patch: string;
  ddragonVersion: string;
}

/** Datos comunes de los comandos `meta:*`: base SQLite, store y Data Dragon (descarga o usa la caché). */
export async function openMetaRuntime(config: Config): Promise<MetaRuntime> {
  const log = createLogger({ logLevel: 'warn' });
  const ddragon = new DdragonService({
    dataDir: config.dataDir,
    locales: [config.ddragonLocale, 'en_US'],
    log,
  });
  const status = await ddragon.refresh();
  const data = ddragon.get(config.ddragonLocale);
  if (!data || !status.version)
    throw new Error(
      'No hay datos de Data Dragon (sin red y sin caché). Corré primero: pnpm ddragon:sync',
    );
  const db = openDb(config.dataDir);
  return {
    db,
    store: new MetaStore(db, { minSample: config.meta.minSample }),
    champions: data.champions,
    championsMap: new Map(data.champions.map((c) => [c.key, c])),
    items: createItemIndex(data.items),
    patch: patchOf(status.version),
    ddragonVersion: status.version,
  };
}
