'use client';

import {
  ServerEvent,
  type DraftAdvice,
  type MatchupSheet,
  appendEvents,
  type HistoryEntry,
  type ImportResult,
  type PreGameRecommendation,
  type ScoutedPlayer,
  type Settings,
  type ItemRecommendation,
  type ThreatProfile,
  type ChampSelectState,
  type ClientCommand,
  type ConnectionStatus,
  type DiffEvent,
  type GameflowPhase,
  type LiveSnapshot,
  type SummonerInfo,
} from '@lolcoach/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { WS_URL } from './config';

/** Evento del diff con un número de orden (clave estable para la lista). */
export type LoggedEvent = DiffEvent & { seq: number };
const MAX_EVENTS = 40;

export interface ServerState {
  /** WebSocket hacia nuestro server (no es la LCU). */
  serverUp: boolean;
  mock: boolean;
  ddragonVersion: string | null;
  connections: ConnectionStatus | null;
  phase: GameflowPhase;
  summoner: SummonerInfo | null;
  champSelect: ChampSelectState | null;
  snapshot: LiveSnapshot | null;
  recommendation: ItemRecommendation | null;
  threat: ThreatProfile | null;
  settings: Settings | null;
  /** Runas, hechizos e item set recomendados durante el champ select. */
  pregame: PreGameRecommendation | null;
  draft: DraftAdvice | null;
  matchup: MatchupSheet | null;
  /** Último aviso de importación al cliente (manual o automática). */
  importResult: ImportResult | null;
  /** Scouting de los rivales con nombre visible (se completa de a poco). */
  scouting: ScoutedPlayer[];
  /** Cambios de recomendación ("min 14: cambió a X porque …"), el más reciente primero. */
  history: HistoryEntry[];
  /** Más reciente primero. Se borra al terminar la partida. */
  events: LoggedEvent[];
}

const INITIAL: ServerState = {
  serverUp: false,
  mock: false,
  ddragonVersion: null,
  connections: null,
  phase: 'None',
  summoner: null,
  champSelect: null,
  snapshot: null,
  recommendation: null,
  threat: null,
  settings: null,
  pregame: null,
  draft: null,
  matchup: null,
  importResult: null,
  scouting: [],
  history: [],
  events: [],
};

/** Conecta al WS del server con reconexión automática (backoff hasta 10 s). */
export function useServerState(): ServerState & { send: (cmd: ClientCommand) => void } {
  const [state, setState] = useState<ServerState>(INITIAL);
  const socketRef = useRef<WebSocket | undefined>(undefined);

  useEffect(() => {
    let socket: WebSocket | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let closed = false;
    let seq = 0;

    const connect = () => {
      const mine = new WebSocket(WS_URL);
      socket = mine;
      socketRef.current = mine;
      mine.onopen = () => {
        attempt = 0;
        setState((s) => ({ ...s, serverUp: true }));
      };
      mine.onmessage = (msg) => {
        let json: unknown;
        try {
          json = JSON.parse(String(msg.data));
        } catch {
          return;
        }
        const parsed = ServerEvent.safeParse(json);
        if (!parsed.success) return;
        const ev = parsed.data;
        switch (ev.type) {
          case 'hello':
            setState((s) => ({ ...s, mock: ev.mock, ddragonVersion: ev.ddragonVersion }));
            break;
          case 'connections':
            setState((s) => ({ ...s, connections: ev.status }));
            break;
          case 'phase':
            setState((s) => ({ ...s, phase: ev.phase }));
            break;
          case 'summoner':
            setState((s) => ({ ...s, summoner: ev.summoner }));
            break;
          case 'champ_select':
            setState((s) => ({ ...s, champSelect: ev.state }));
            break;
          case 'snapshot':
            setState((s) => ({ ...s, snapshot: ev.snapshot, events: ev.snapshot ? s.events : [] }));
            break;
          case 'item_recommendation':
            setState((s) => ({ ...s, recommendation: ev.recommendation }));
            break;
          case 'history':
            setState((s) => ({ ...s, history: ev.entries }));
            break;
          case 'settings':
            setState((s) => ({ ...s, settings: ev.settings }));
            break;
          case 'matchup_sheet':
            setState((s) => ({ ...s, matchup: ev.sheet }));
            break;
          case 'draft_advice':
            setState((s) => ({ ...s, draft: ev.advice }));
            break;
          case 'pregame_recommendation':
            setState((s) => ({ ...s, pregame: ev.recommendation }));
            break;
          case 'scouting':
            setState((s) => ({ ...s, scouting: ev.players }));
            break;
          case 'import_result':
            setState((s) => ({ ...s, importResult: ev.result }));
            break;
          case 'threat_profile':
            setState((s) => ({ ...s, threat: ev.profile }));
            break;
          case 'diff':
            setState((s) => ({
              ...s,
              // Subidas de nivel seguidas se funden en una sola ("del 8 al 18").
              events: appendEvents(
                s.events,
                ev.events.map((e) => ({ ...e, seq: seq++ })),
              ).slice(0, MAX_EVENTS),
            }));
            break;
          default:
        }
      };
      mine.onclose = () => {
        if (socket !== mine) return; // lo reemplazó una reconexión
        // Sin server no sabemos nada del cliente: se muestra como desconectado.
        setState((s) => ({ ...INITIAL, mock: s.mock, ddragonVersion: s.ddragonVersion }));
        if (closed) return;
        timer = setTimeout(connect, Math.min(10_000, 500 * 2 ** attempt++));
      };
      mine.onerror = () => mine.close();
    };

    connect();
    // El celular se bloquea y vuelve (o se cae el Wi-Fi): al volver a la pantalla se reconecta enseguida si pasó un rato oculta o el socket no está abierto.
    let hiddenAt = 0;
    const wake = () => {
      if (closed) return;
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      const stale = hiddenAt > 0 && Date.now() - hiddenAt > 3000;
      hiddenAt = 0;
      if (socket && socket.readyState === WebSocket.OPEN && !stale) return;
      if (timer) clearTimeout(timer);
      attempt = 0;
      const old = socket;
      socket = undefined;
      old?.close();
      connect();
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      closed = true;
      if (timer) clearTimeout(timer);
      socket?.close();
    };
  }, []);

  const send = useCallback((cmd: ClientCommand) => {
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(cmd));
  }, []);

  return { ...state, send };
}
