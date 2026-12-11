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
  try {
    const res = await fetch(`${SERVER_URL}/api/ddragon/es_MX/${resource}`);
    return res.ok ? ((await res.json()) as T[]) : [];
  } catch {
    return [];
  }
}

/** Esperas entre reintentos si el catálogo vino vacío (el server todavía no lo tenía o falló un pedido): así nunca queda «#81» para siempre. */
export const DDRAGON_RETRY_MS = [1000, 2000, 4000, 8000, 15000, 30000, 60000];

/** Campeones e ítems (es_MX) indexados por id numérico. Se recarga cuando cambia la versión de Data Dragon. */
export function useDdragon(version: string | null): DdragonMaps {
  const [maps, setMaps] = useState<DdragonMaps>(EMPTY);

  useEffect(() => {
    if (!version) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = (attempt: number): void => {
      Promise.all([
        getList<Champion>('champions'),
        getList<ItemLite>('items?lite=1'),
        getList<RuneTree>('runes'),
        getList<SummonerSpell>('spells'),
      ]).then(([champions, items, trees, spells]) => {
        if (cancelled) return;
        if (champions.length === 0 || items.length === 0) {
          const wait = DDRAGON_RETRY_MS[Math.min(attempt, DDRAGON_RETRY_MS.length - 1)] ?? 60000;
          timer = setTimeout(() => load(attempt + 1), wait);
          return;
        }
        setMaps({
          champions: new Map(champions.map((c) => [c.key, c])),
          items: new Map(items.map((i) => [i.id, i])),
          trees: new Map(trees.map((t) => [t.id, t])),
          runes: new Map(trees.flatMap((t) => t.slots.flat().map((r) => [r.id, r] as const))),
          spells: new Map(spells.map((sp) => [sp.key, sp])),
        });
      });
    };
    load(0);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [version]);

  return maps;
}
