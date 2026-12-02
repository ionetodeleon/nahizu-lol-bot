'use client';

import { useEffect, useState } from 'react';
import type { ProfileData } from '@lolcoach/shared';
import { SERVER_URL } from './config';

/** Perfil del jugador (de la LCU, sin key de Riot). Se pide al entrar al lobby y se refresca cada minuto. */
export function useProfile(active: boolean): {
  data: ProfileData | null;
  loading: boolean;
  error: boolean;
} {
  const [data, setData] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`${SERVER_URL}/api/profile`);
        if (!res.ok) throw new Error(String(res.status));
        const json = (await res.json()) as ProfileData;
        if (!cancelled) {
          setData(json);
          setError(false);
        }
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    const t = setInterval(() => void load(), 60_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [active]);
  return { data, loading, error };
}
