import WebSocket from 'ws';
import type { LcuCredentials } from './credentials';
import { LCU_HOST } from './http';

export interface LcuEvent {
  uri: string;
  eventType: 'Create' | 'Update' | 'Delete' | string;
  data: unknown;
}

/** WAMP: `[8, "OnJsonApiEvent", { uri, eventType, data }]` */
export function parseWampMessage(raw: string): LcuEvent | undefined {
  let msg: unknown;
  try {
    msg = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!Array.isArray(msg) || msg[0] !== 8 || msg[1] !== 'OnJsonApiEvent') return undefined;
  const payload = msg[2] as { uri?: unknown; eventType?: unknown; data?: unknown } | undefined;
  if (!payload || typeof payload.uri !== 'string') return undefined;
  return {
    uri: payload.uri,
    eventType: typeof payload.eventType === 'string' ? payload.eventType : 'Update',
    data: payload.data,
  };
}

export interface LcuSocketHandlers {
  onEvent(event: LcuEvent): void;
  onClose(): void;
}

/** WebSocket de la LCU (TLS autofirmado, solo loopback). */
export class LcuSocket {
  private ws: WebSocket | undefined;

  constructor(
    private readonly creds: Pick<LcuCredentials, 'port' | 'password'>,
    private readonly handlers: LcuSocketHandlers,
  ) {}

  connect(timeoutMs = 5000): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`wss://${LCU_HOST}:${this.creds.port}/`, {
        headers: {
          Authorization: `Basic ${Buffer.from(`riot:${this.creds.password}`).toString('base64')}`,
        },
        rejectUnauthorized: false,
        handshakeTimeout: timeoutMs,
      });
      this.ws = ws;
      let opened = false;
      ws.on('open', () => {
        opened = true;
        ws.send(JSON.stringify([5, 'OnJsonApiEvent']));
        resolve();
      });
      ws.on('message', (data) => {
        const event = parseWampMessage(data.toString());
        if (event) this.handlers.onEvent(event);
      });
      ws.on('error', (err) => {
        if (!opened) reject(err);
      });
      ws.on('close', () => {
        if (!opened) reject(new Error('WebSocket de la LCU cerrado antes de abrir'));
        else this.handlers.onClose();
      });
    });
  }

  close(): void {
    this.ws?.close();
  }
}
