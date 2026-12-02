'use client';

import { useCallback, useEffect, useState } from 'react';
import type { PostGameAnalysis, ProgressLine } from '@lolcoach/shared';
import { SERVER_URL } from './config';

export interface PostGameListItem {
  id: number;
  endedAt: number;
  championName: string;
  role: string;
  win: boolean | null;
  durationSec: number;
}
export interface PostGameHistory {
  games: PostGameListItem[];
  progress: ProgressLine[];
  focus: { type: string; text: string } | null;
}

/** Último análisis (con unos reintentos: se arma al terminar la partida) y el historial «Mis partidas». */
export function usePostGame(active: boolean): {
  latest: PostGameAnalysis | null;
  history: PostGameHistory | null;
  loading: boolean;
  open: (id: number) => Promise<PostGameAnalysis | null>;
} {
  const [latest, setLatest] = useState<PostGameAnalysis | null>(null);
  const [history, setHistory] = useState<PostGameHistory | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let tries = 0;
    const load = async () => {
      try {
        const [l, h] = await Promise.all([
          fetch(`${SERVER_URL}/api/postgame/latest`).then((r) => r.json()),
          fetch(`${SERVER_URL}/api/postgame`).then((r) => r.json()),
        ]);
        if (cancelled) return;
        setLatest((l as { latest: PostGameAnalysis | null }).latest);
        setHistory(h as PostGameHistory);
      } catch {
        /* el server todavía no responde: se reintenta */
      }
      if (!cancelled && ++tries < 4) setTimeout(() => void load(), 1500);
      else if (!cancelled) setLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [active]);
  const open = useCallback(async (id: number) => {
    try {
      const r = await fetch(`${SERVER_URL}/api/postgame/${id}`);
      return r.ok ? ((await r.json()) as PostGameAnalysis) : null;
    } catch {
      return null;
    }
  }, []);
  return { latest, history, loading, open };
}

/** Solo el historial y el foco (lobby). */
export function usePostGameFocus(active: boolean): PostGameHistory | null {
  const [h, setH] = useState<PostGameHistory | null>(null);
  useEffect(() => {
    if (!active) return;
    fetch(`${SERVER_URL}/api/postgame`)
      .then((r) => r.json())
      .then((j) => setH(j as PostGameHistory))
      .catch(() => {});
  }, [active]);
  return h;
}
