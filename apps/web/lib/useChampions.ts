'use client';

import type { Champion } from '@lolcoach/shared';
import { useEffect, useState } from 'react';
import { SERVER_URL } from './config';

/** Campeones (es_MX) indexados por id numérico. Reintenta mientras el server baja Data Dragon. */
export function useChampions(version: string | null): ReadonlyMap<number, Champion> {
  const [map, setMap] = useState<ReadonlyMap<number, Champion>>(new Map());

  useEffect(() => {
    if (!version) return;
    let cancelled = false;
    fetch(`${SERVER_URL}/api/ddragon/es_MX/champions`)
      .then((r) => (r.ok ? (r.json() as Promise<Champion[]>) : []))
      .then((list) => {
        if (!cancelled) setMap(new Map(list.map((c) => [c.key, c])));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [version]);

  return map;
}
