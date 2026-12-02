'use client';

import { useEffect, useState } from 'react';
import type { AugmentsAdvice } from '@lolcoach/shared';
import { SERVER_URL } from './config';

/** Aumentos del campeón en el modo (`null` = cargando; `source: 'none'` = sin datos). Solo lee la meta guardada: nunca elige por el usuario. */
export function useAugments(
  gameMode: string | null,
  championId: number | null,
  active = true,
): AugmentsAdvice | null {
  const [data, setData] = useState<AugmentsAdvice | null>(null);
  useEffect(() => {
    if (!active || !gameMode || !championId) return setData(null);
    let live = true;
    fetch(`${SERVER_URL}/api/augments?mode=${encodeURIComponent(gameMode)}&champion=${championId}`)
      .then((r) => (r.ok ? (r.json() as Promise<AugmentsAdvice>) : null))
      .then((j) => live && setData(j))
      .catch(() => live && setData(null));
    return () => {
      live = false;
    };
  }, [gameMode, championId, active]);
  return data;
}
