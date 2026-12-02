'use client';

import type { Champion, Item } from '@lolcoach/shared';
import { useEffect, useState } from 'react';
import { SERVER_URL } from './config';

export interface DdragonMaps {
  champions: ReadonlyMap<number, Champion>;
  items: ReadonlyMap<number, Item>;
}

const EMPTY: DdragonMaps = { champions: new Map(), items: new Map() };

async function getList<T>(resource: string): Promise<T[]> {
  const res = await fetch(`${SERVER_URL}/api/ddragon/es_MX/${resource}`);
  return res.ok ? ((await res.json()) as T[]) : [];
}

/** Campeones e ítems (es_MX) indexados por id numérico. Se recarga cuando cambia la versión de Data Dragon. */
export function useDdragon(version: string | null): DdragonMaps {
  const [maps, setMaps] = useState<DdragonMaps>(EMPTY);

  useEffect(() => {
    if (!version) return;
    let cancelled = false;
    Promise.all([getList<Champion>('champions'), getList<Item>('items')])
      .then(([champions, items]) => {
        if (!cancelled)
          setMaps({
            champions: new Map(champions.map((c) => [c.key, c])),
            items: new Map(items.map((i) => [i.id, i])),
          });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [version]);

  return maps;
}
