'use client';

import { useEffect, useRef, useState } from 'react';
import {
  laneOpponentOf,
  peakEvents,
  powerWindow,
  teamInPeak,
  viewOf,
  type LiveSnapshot,
  type PeakEvent,
  type PowerView,
  type PowerWindow,
  type WindowState,
} from '@lolcoach/shared';
import type { DdragonMaps } from './useDdragon';

export interface PowerState {
  window: PowerWindow | null;
  events: PeakEvent[];
  teamPeak: boolean;
  /** Eventos nuevos del último snapshot (para avisar sin repetir). */
  fresh: PeakEvent[];
}

/**
 * Ventana de poder contra el rival de línea (con histéresis) y picos de todos los jugadores. Todo sale de lo visible en la partida:
 * niveles, ítems completos y marcador.
 */
export function usePower(snapshot: LiveSnapshot | null, maps: DdragonMaps): PowerState {
  const [state, setState] = useState<PowerState>({
    window: null,
    events: [],
    teamPeak: false,
    fresh: [],
  });
  const prev = useRef<{ views: PowerView[]; t: number } | null>(null);
  const win = useRef<WindowState | null>(null);
  const events = useRef<PeakEvent[]>([]);
  const t = snapshot?.gameTime ?? null;

  useEffect(() => {
    if (!snapshot) {
      prev.current = null;
      win.current = null;
      events.current = [];
      setState({ window: null, events: [], teamPeak: false, fresh: [] });
      return;
    }
    const me = snapshot.players.find((p) => p.isActive);
    if (!me || maps.items.size === 0) return;
    if (prev.current && snapshot.gameTime < prev.current.t) {
      prev.current = null; // otra partida o retroceso (simulador)
      win.current = null;
      events.current = [];
    }
    const lookup = (id: number) => maps.items.get(id);
    const views = snapshot.players.map((p) => viewOf(p, me.team, lookup));
    const opp = laneOpponentOf(snapshot, me);
    const myView = views.find((v) => v.name === me.name);
    const oppView = opp ? views.find((v) => v.name === opp.name) : undefined;
    let w: PowerWindow | null = null;
    if (myView && oppView) {
      w = powerWindow(
        myView,
        oppView,
        snapshot.activePlayer.currentGold,
        snapshot.gameTime,
        win.current,
      );
      win.current = w.state;
    }
    const fresh = peakEvents(
      prev.current?.views ?? null,
      views,
      snapshot.gameTime,
      opp?.name ?? null,
    );
    if (fresh.length > 0) events.current = [...fresh, ...events.current].slice(0, 8);
    prev.current = { views, t: snapshot.gameTime };
    setState({ window: w, events: events.current, teamPeak: teamInPeak(views), fresh });
    // Se recalcula con cada cambio del tiempo de partida.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, maps.items.size]);
  return state;
}
