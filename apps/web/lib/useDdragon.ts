'use client';

import type { Champion, ItemLite, Rune, RuneTree, SummonerSpell } from '@lolcoach/shared';
import { useEffect, useState } from 'react';
import { SERVER_URL } from './config';

export interface DdragonMaps {
  champions: ReadonlyMap<number, Champion>;
  /** TODOS los ítems de Data Dragon (comprables o no): así nunca se muestra un número pelado. */
  items: ReadonlyMap<number, ItemLite>;
  /** Árboles de runas y cada runa por id (con el id del árbol al que pertenece). */
  trees: ReadonlyMap<number, RuneTree>;
  runes: ReadonlyMap<number, Rune>;
  /** Hechizos por id numérico (4 = Destello). */
  spells: ReadonlyMap<number, SummonerSpell>;
}

const EMPTY: DdragonMaps = {
  champions: new Map(),
  items: new Map(),
  trees: new Map(),
  runes: new Map(),
  spells: new Map(),
};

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
    Promise.all([
      getList<Champion>('champions'),
      getList<ItemLite>('items?lite=1'),
      getList<RuneTree>('runes'),
      getList<SummonerSpell>('spells'),
    ])
      .then(([champions, items, trees, spells]) => {
        if (!cancelled)
          setMaps({
            champions: new Map(champions.map((c) => [c.key, c])),
            items: new Map(items.map((i) => [i.id, i])),
            trees: new Map(trees.map((t) => [t.id, t])),
            runes: new Map(trees.flatMap((t) => t.slots.flat().map((r) => [r.id, r] as const))),
            spells: new Map(spells.map((sp) => [sp.key, sp])),
          });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [version]);

  return maps;
}
