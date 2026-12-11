'use client';

import { useEffect, useState } from 'react';
import { SERVER_URL } from './config';

export interface ExplorerProfile {
  profile: string;
  patch: string;
  games: number;
  /** Parches que se pueden elegir (el vigente y el anterior si hay datos). */
  patches?: Array<{ id: PatchChoice; patch: string }>;
}
export type PatchChoice = 'current' | 'previous';
export interface SkillStep {
  level: number;
  letter: string;
  games: number;
  winrate: number;
}
export interface TierRow {
  championId: number;
  role: string;
  games: number;
  winrate: number;
  share: number;
  banRate: number | null;
  tier: 'S+' | 'S' | 'A' | 'B' | 'C' | null;
}
export interface ExplorerRow {
  key: string;
  games: number;
  wins: number;
  winrate: number;
  share: number;
  reliable: boolean;
}
export interface ChampionDetail {
  patch: string;
  profile: string;
  role: string;
  tier: TierRow['tier'];
  banRate: number | null;
  usedBans: boolean;
  games: number;
  winrate: number;
  runePages: ExplorerRow[];
  keystone: ExplorerRow[];
  spells: ExplorerRow[];
  startItems: ExplorerRow[];
  core: Array<ExplorerRow & { step: number }>;
  boots: ExplorerRow[];
  slots: Array<{ slot: number; options: ExplorerRow[] }>;
  skillOrder: ExplorerRow[];
  /** Camino de habilidades más común nivel por nivel; `null` mientras no haya muestra. */
  skillPath?: SkillStep[] | null;
  /** `standard`: en High elo no había muestra y se usa el orden de Esmeralda+. */
  skillPathSource?: 'profile' | 'standard';
  bestMatchups: ExplorerRow[];
  worstMatchups: ExplorerRow[];
}

const get = async <T>(path: string): Promise<T | null> => {
  try {
    const r = await fetch(`${SERVER_URL}${path}`);
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
};

/** Perfiles con datos y tier list del perfil/rol elegido (de la meta guardada: anda sin internet). */
export function useTierList(profile: string, role: string, patch: PatchChoice = 'current') {
  const [profiles, setProfiles] = useState<ExplorerProfile[] | null>(null);
  const [tier, setTier] = useState<{
    patch: string;
    rows: TierRow[];
    usedBans?: boolean;
    banMatches?: number;
  } | null>(null);
  useEffect(() => {
    void get<{ profiles: ExplorerProfile[] }>('/api/champions/profiles').then((j) =>
      setProfiles(j?.profiles ?? []),
    );
  }, []);
  useEffect(() => {
    let live = true;
    setTier(null);
    void get<{ patch: string; rows: TierRow[]; usedBans?: boolean; banMatches?: number }>(
      `/api/champions?profile=${profile}&patch=${patch}${role ? `&role=${role}` : ''}`,
    ).then((j) => live && setTier(j ?? { patch: '', rows: [] }));
    return () => {
      live = false;
    };
  }, [profile, role, patch]);
  return { profiles, tier };
}

export function useChampionDetail(
  sel: { championId: number; role: string } | null,
  profile: string,
  patch: PatchChoice = 'current',
) {
  const [detail, setDetail] = useState<ChampionDetail | null | undefined>(undefined);
  useEffect(() => {
    if (!sel) return setDetail(undefined);
    let live = true;
    setDetail(undefined);
    void get<ChampionDetail>(
      `/api/champions/${sel.championId}/${sel.role}?profile=${profile}&patch=${patch}`,
    ).then((j) => live && setDetail(j));
    return () => {
      live = false;
    };
  }, [sel?.championId, sel?.role, profile, patch]);
  return detail;
}

export interface VsRow {
  opponentId: number;
  games: number;
  winrate: number;
  reliable: boolean;
}
export interface MatchupsVs {
  patch: string;
  minSample: number;
  rows: VsRow[];
}

/** Cómo le va a mi campeón contra cada rival (de la meta guardada). `undefined` = cargando; `null` = sin respuesta. */
export function useMatchupsVs(
  sel: { championId: number; role: string } | null,
  opponents: number[],
  profile: string,
) {
  const [vs, setVs] = useState<MatchupsVs | null | undefined>(undefined);
  const key = opponents.join(',');
  useEffect(() => {
    if (!sel || opponents.length === 0) return setVs(undefined);
    let live = true;
    void get<MatchupsVs>(
      `/api/champions/${sel.championId}/${sel.role}/vs?profile=${profile}&opponents=${key}`,
    ).then((j) => live && setVs(j));
    return () => {
      live = false;
    };
  }, [sel?.championId, sel?.role, key, profile]);
  return vs;
}
