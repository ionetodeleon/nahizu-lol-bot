import http from 'node:http';
import type { AddressInfo } from 'node:net';

type Handler = (
  n: number,
  req: http.IncomingMessage,
) => { status: number; body?: unknown; headers?: Record<string, string>; delayMs?: number };

export interface FakeRiot {
  port: number;
  /** Ruta → respuesta. Función: se evalúa en cada pedido (permite 429, 500, etc.). */
  routes: Map<string, Handler | Record<string, unknown> | unknown[]>;
  /** Pedidos recibidos (path con query, header de key, instante). */
  log: Array<{ url: string; token: string | undefined; at: number }>;
  close(): Promise<void>;
}

export async function startFakeRiot(): Promise<FakeRiot> {
  const counts = new Map<string, number>();
  const routes: FakeRiot['routes'] = new Map();
  const log: FakeRiot['log'] = [];
  const server = http.createServer((req, res) => {
    const url = req.url ?? '';
    log.push({ url, token: req.headers['x-riot-token'] as string | undefined, at: Date.now() });
    const path = url.split('?')[0] ?? '';
    const n = (counts.get(path) ?? 0) + 1;
    counts.set(path, n);
    const route = routes.get(path) ?? routes.get(url);
    if (route === undefined) return void res.writeHead(404).end('{}');
    const out =
      typeof route === 'function'
        ? route(n, req)
        : { status: 200, body: route, headers: undefined, delayMs: undefined };
    res
      .writeHead(out.status, { 'Content-Type': 'application/json', ...(out.headers ?? {}) })
      .end(JSON.stringify(out.body ?? {}));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return {
    port: (server.address() as AddressInfo).port,
    routes,
    log,
    close: () =>
      new Promise<void>((r) => {
        server.closeAllConnections();
        server.close(() => r());
      }),
  };
}
