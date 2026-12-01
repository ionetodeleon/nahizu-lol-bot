'use client';

import { ServerEvent, type ConnectionStatus, type GameflowPhase } from '@lolcoach/shared';
import { useEffect, useState } from 'react';
import { WS_URL } from './config';

export interface ServerState {
  /** WebSocket hacia nuestro server (no es la LCU). */
  serverUp: boolean;
  mock: boolean;
  ddragonVersion: string | null;
  connections: ConnectionStatus | null;
  phase: GameflowPhase;
}

const INITIAL: ServerState = {
  serverUp: false,
  mock: false,
  ddragonVersion: null,
  connections: null,
  phase: 'None',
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
        if (ev.type === 'hello')
          setState((s) => ({ ...s, mock: ev.mock, ddragonVersion: ev.ddragonVersion }));
        else if (ev.type === 'connections') setState((s) => ({ ...s, connections: ev.status }));
        else if (ev.type === 'phase') setState((s) => ({ ...s, phase: ev.phase }));
      };
      socket.onclose = () => {
        setState((s) => ({ ...s, serverUp: false, connections: null }));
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
