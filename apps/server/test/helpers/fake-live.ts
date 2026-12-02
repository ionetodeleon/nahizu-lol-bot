import https from 'node:https';
import type { AddressInfo } from 'node:net';
import { selfSignedCert } from './fake-lcu';

export interface FakeLive {
  port: number;
  /** Respuesta de /allgamedata: status + cuerpo JSON. */
  respond: { status: number; body: unknown };
  hits: () => number;
  close(): Promise<void>;
}

/** Live Client Data API falsa (HTTPS autofirmado en loopback). */
export async function startFakeLive(): Promise<FakeLive> {
  let hits = 0;
  const state = { status: 404, body: { error: 'Invalid URL' } as unknown };
  const server = https.createServer(await selfSignedCert(), (req, res) => {
    if (req.url !== '/liveclientdata/allgamedata') return void res.writeHead(404).end();
    hits++;
    res
      .writeHead(state.status, { 'Content-Type': 'application/json' })
      .end(JSON.stringify(state.body));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return {
    port: (server.address() as AddressInfo).port,
    get respond() {
      return state;
    },
    set respond(v) {
      state.status = v.status;
      state.body = v.body;
    },
    hits: () => hits,
    close: () =>
      new Promise<void>((r) => {
        server.closeAllConnections();
        server.close(() => r());
      }),
  };
}
