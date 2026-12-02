'use client';

import { useEffect, useState } from 'react';
import type { PatchSummary } from '@lolcoach/shared';
import { SERVER_URL } from './config';

/** Resumen del parche (qué cambió y qué te afecta). `undefined` = cargando, `null` = no hay parche anterior para comparar. */
export function usePatchSummary(): PatchSummary | null | undefined {
  const [s, setS] = useState<PatchSummary | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    fetch(`${SERVER_URL}/api/patch`)
      .then((r) => r.json())
      .then((j: { summary: PatchSummary | null }) => live && setS(j.summary))
      .catch(() => live && setS(null));
    return () => {
      live = false;
    };
  }, []);
  return s;
}
