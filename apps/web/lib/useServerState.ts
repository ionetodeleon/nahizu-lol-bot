'use client';

import { ServerEvent, type ClientCommand } from '@lolcoach/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { WS_URL } from './config';
import { INITIAL, applyServerEvent, type ServerState } from './serverState';

export type { LoggedEvent, ServerState } from './serverState';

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
        setState((s) => applyServerEvent(s, ev, () => seq++));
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
