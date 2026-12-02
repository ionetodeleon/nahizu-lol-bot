'use client';

import { useEffect, useState } from 'react';
import type { MapSide, RouteStat } from '@lolcoach/shared';
import { SERVER_URL } from './config';

export interface JungleData {
  patch: string;
  games: number;
  routes: RouteStat[];
}

/** Rutas de apertura del campeón de jungla en ese lado del mapa (`null` = todavía cargando; `routes` vacío = sin datos suficientes). */
export function useJungleRoutes(
  championId: number | null,
  side: MapSide | null,
  active: boolean,
): JungleData | null {
  const [data, setData] = useState<JungleData | null>(null);
  useEffect(() => {
    if (!active || !championId) return setData(null);
    let live = true;
    fetch(`${SERVER_URL}/api/jungle/${championId}${side ? `?side=${side}` : ''}`)
      .then((r) => (r.ok ? r.json() : { patch: '', games: 0, routes: [] }))
      .then((j: JungleData) => live && setData(j))
      .catch(() => live && setData({ patch: '', games: 0, routes: [] }));
    return () => {
      live = false;
    };
  }, [championId, side, active]);
  return data;
}
