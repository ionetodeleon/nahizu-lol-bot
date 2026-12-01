'use client';

import {
  ServerEvent,
  type ChampSelectState,
  type ConnectionStatus,
  type GameflowPhase,
  type SummonerInfo,
} from '@lolcoach/shared';
import { useEffect, useState } from 'react';
import { WS_URL } from './config';

export interface ServerState {
  /** WebSocket hacia nuestro server (no es la LCU). */
  serverUp: boolean;
  mock: boolean;
  ddragonVersion: string | null;
  connections: ConnectionStatus | null;
  phase: GameflowPhase;
  summoner: SummonerInfo | null;
  champSelect: ChampSelectState | null;
}

const INITIAL: ServerState = {
  serverUp: false,
  mock: false,
  ddragonVersion: null,
  connections: null,
  phase: 'None',
  summoner: null,
  champSelect: null,
};

/** Conecta al WS del server con reconexión automática (backoff hasta 10 s). */
export function useServerState(): ServerState {
  const [state, setState] = useState<ServerState>(INITIAL);

  useEffect(() => {
    let socket: WebSocket | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let closed = false;

    const connect = () => {
      socket = new WebSocket(WS_URL);
      socket.onopen = () => {
        attempt = 0;
        setState((s) => ({ ...s, serverUp: true }));
      };
      socket.onmessage = (msg) => {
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
          default:
        }
      };
      socket.onclose = () => {
        // Sin server no sabemos nada del cliente: se muestra como desconectado.
        setState((s) => ({ ...INITIAL, mock: s.mock, ddragonVersion: s.ddragonVersion }));
        if (closed) return;
        timer = setTimeout(connect, Math.min(10_000, 500 * 2 ** attempt++));
      };
      socket.onerror = () => socket?.close();
    };

    connect();
    return () => {
      closed = true;
      if (timer) clearTimeout(timer);
      socket?.close();
    };
  }, []);

  return state;
}
