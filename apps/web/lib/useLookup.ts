'use client';

import { useEffect, useState } from 'react';
import type { ProfileData } from '@lolcoach/shared';
import { SERVER_URL } from './config';

export interface LookupState {
  data: ProfileData | null;
  loading: boolean;
  /** Mensaje listo para mostrar (es_MX). */
  error: string | null;
}

/** Perfil de cualquier jugador por Riot ID (`/api/lookup`). `null` = no buscar. */
export function useLookup(riotId: string | null): LookupState {
  const [st, setSt] = useState<LookupState>({ data: null, loading: false, error: null });
  useEffect(() => {
    if (!riotId) {
      setSt({ data: null, loading: false, error: null });
      return;
    }
    let cancelled = false;
    setSt({ data: null, loading: true, error: null });
    fetch(`${SERVER_URL}/api/lookup?riotId=${encodeURIComponent(riotId)}`)
      .then(async (res) => {
        const j = (await res.json().catch(() => ({}))) as ProfileData & { error?: string };
        if (cancelled) return;
        if (!res.ok || j.error)
          setSt({
            data: null,
            loading: false,
            error: j.error ?? 'No pude buscar a ese jugador. Probá de nuevo.',
          });
        else setSt({ data: j, loading: false, error: null });
      })
      .catch(() => {
        if (!cancelled)
          setSt({
            data: null,
            loading: false,
            error: 'No pude hablar con la app local. Revisá que siga abierta.',
          });
      });
    return () => {
      cancelled = true;
    };
  }, [riotId]);
  return st;
}
