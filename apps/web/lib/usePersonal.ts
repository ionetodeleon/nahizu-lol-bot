'use client';

import { useCallback, useEffect, useState } from 'react';
import { SERVER_URL } from './config';

export interface PersonalChampion {
  championId: number;
  role: string;
  games: number;
  wins: number;
}
export interface PersonalRow {
  key: string;
  games: number;
  winrate: number | null;
  metaWinrate: number | null;
  metaGames: number;
  diff: number | null;
}
export interface PersonalTable {
  games: number;
  keystone: PersonalRow[];
  spells: PersonalRow[];
  boots: PersonalRow[];
  core: PersonalRow[];
  items: PersonalRow[];
}

/** «Mis estadísticas»: mis campeones con partidas, la tabla de uno y «actualizar mis partidas». */
export function usePersonal(active: boolean) {
  const [list, setList] = useState<{ total: number; champions: PersonalChampion[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const j = (await (await fetch(`${SERVER_URL}/api/personal`)).json()) as {
        total: number;
        champions: PersonalChampion[];
      };
      setList(j);
    } catch {
      /* sin server: queda vacío */
    }
  }, []);
  useEffect(() => {
    if (active) void load();
  }, [active, load]);
  const table = useCallback(async (c: PersonalChampion): Promise<PersonalTable | null> => {
    try {
      const r = await fetch(`${SERVER_URL}/api/personal/${c.championId}/${c.role}`);
      return r.ok ? ((await r.json()) as PersonalTable) : null;
    } catch {
      return null;
    }
  }, []);
  const update = useCallback(async () => {
    setBusy(true);
    try {
      const r = await fetch(`${SERVER_URL}/api/personal/collect`, { method: 'POST' });
      const j = (await r.json()) as { added: number; unavailable?: boolean };
      await load();
      return j;
    } catch {
      return null;
    } finally {
      setBusy(false);
    }
  }, [load]);
  return { list, busy, table, update };
}
