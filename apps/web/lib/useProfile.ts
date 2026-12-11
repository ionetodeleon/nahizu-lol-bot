'use client';

import { useEffect, useState } from 'react';
import type { DuoRow, MatchDetail, ProfileData } from '@lolcoach/shared';
import { SERVER_URL } from './config';

/** Perfil del jugador (de la LCU, sin key de Riot). Se pide al entrar al lobby y se refresca cada minuto. */
export function useProfile(active: boolean): {
  data: ProfileData | null;
  loading: boolean;
  error: boolean;
  /** Vuelve a pedir el perfil al cliente (ignora lo guardado). */
  refresh: () => void;
} {
  const [nonce, setNonce] = useState(0);
  const [data, setData] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`${SERVER_URL}/api/profile${nonce > 0 ? '?force=1' : ''}`);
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
  }, [active, nonce]);
  return { data, loading, error, refresh: () => setNonce((n) => n + 1) };
}

/** "Jugaste con": compañeros que se repiten en tus últimas partidas (se pide aparte porque lee el detalle de cada una). */
export function useDuos(active: boolean): { duos: DuoRow[] | null } {
  const [duos, setDuos] = useState<DuoRow[] | null>(null);
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    fetch(`${SERVER_URL}/api/profile/duos`)
      .then((r) => (r.ok ? (r.json() as Promise<{ duos: DuoRow[] }>) : { duos: [] }))
      .then((j) => !cancelled && setDuos(j.duos))
      .catch(() => !cancelled && setDuos([]));
    return () => {
      cancelled = true;
    };
  }, [active]);
  return { duos };
}

/** Detalle de una partida (rival de línea y participación). `undefined` = cargando, `null` = no disponible. */
export function useMatchDetail(gameId: number, open: boolean): MatchDetail | null | undefined {
  const [detail, setDetail] = useState<MatchDetail | null | undefined>(undefined);
  useEffect(() => {
    if (!open || detail !== undefined) return;
    let cancelled = false;
    fetch(`${SERVER_URL}/api/profile/match/${gameId}`)
      .then((r) => (r.ok ? (r.json() as Promise<MatchDetail>) : null))
      .then((j) => !cancelled && setDetail(j))
      .catch(() => !cancelled && setDetail(null));
    return () => {
      cancelled = true;
    };
  }, [gameId, open, detail]);
  return detail;
}
