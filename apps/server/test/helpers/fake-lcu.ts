import https from 'node:https';
import type { AddressInfo } from 'node:net';
import selfsigned from 'selfsigned';
import { WebSocketServer, type WebSocket } from 'ws';

let certCache: Promise<{ key: string; cert: string }> | undefined;

/** Certificado autofirmado para 127.0.0.1 (como el de la LCU real). JS puro: no requiere `openssl`. */
export function selfSignedCert(): Promise<{ key: string; cert: string }> {
  certCache ??= selfsigned
    .generate([{ name: 'commonName', value: '127.0.0.1' }], {
      keySize: 2048,
      algorithm: 'sha256',
      notAfterDate: new Date(Date.now() + 24 * 3600 * 1000),
      extensions: [{ name: 'subjectAltName', altNames: [{ type: 7, ip: '127.0.0.1' }] }],
    })
    .then((pems) => ({ key: pems.private, cert: pems.cert }));
  return certCache;
}

export interface FakeLcu {
  port: number;
  password: string;
  /** Rutas HTTP: valor JSON o `undefined` → 404. */
  routes: Map<string, unknown>;
  /** Respuestas de error forzadas (estado + cuerpo) por URL. */
  errors: Map<string, { status: number; body: string }>;
  /** Pedidos recibidos (método, URL y cuerpo) para verificar lo que la app ESCRIBE. */
  requests: Array<{ method: string; url: string; body: string }>;
  push(uri: string, data: unknown, eventType?: string): void;
  subscribers(): number;
  close(): Promise<void>;
}

export async function startFakeLcu(password = 'secreto123'): Promise<FakeLcu> {
  const routes = new Map<string, unknown>();
  const errors = new Map<string, { status: number; body: string }>();
  const requests: Array<{ method: string; url: string; body: string }> = [];
  const expected = `Basic ${Buffer.from(`riot:${password}`).toString('base64')}`;
  const server = https.createServer(await selfSignedCert(), (req, res) => {
    if (req.headers.authorization !== expected) {
      res.writeHead(401).end();
      return;
    }
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      requests.push({
        method: req.method ?? '',
        url: req.url ?? '',
        body: Buffer.concat(chunks).toString(),
      });
      const forced = errors.get(req.url ?? '');
      if (forced) {
        res.writeHead(forced.status, { 'Content-Type': 'application/json' }).end(forced.body);
        return;
      }
      respond();
    });
    function respond() {
      const body = routes.get(req.url ?? '');
      if (body === undefined) {
        res
          .writeHead(404, { 'Content-Type': 'application/json' })
          .end(JSON.stringify({ message: 'not found' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    }
  });
  const wss = new WebSocketServer({
    server,
    verifyClient: (info: { req: { headers: Record<string, string | string[] | undefined> } }) =>
      info.req.headers.authorization === expected,
  });
  const subs = new Set<WebSocket>();
  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as unknown[];
      if (msg[0] === 5 && msg[1] === 'OnJsonApiEvent') subs.add(ws);
    });
    ws.on('close', () => subs.delete(ws));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    port,
    password,
    routes,
    errors,
    requests,
    push(uri, data, eventType = 'Update') {
      for (const ws of subs)
        ws.send(JSON.stringify([8, 'OnJsonApiEvent', { uri, eventType, data }]));
    },
    subscribers: () => subs.size,
    close: () =>
      new Promise<void>((resolve) => {
        for (const c of wss.clients) c.terminate();
        wss.close();
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

export const SUMMONER_RAW = {
  summonerId: 4242,
  puuid: 'puuid-abc',
  gameName: 'Ione',
  tagLine: 'LAS',
  summonerLevel: 321,
  displayName: 'Ione',
};
