import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';

let certCache: { key: string; cert: string } | undefined;

/** Certificado autofirmado para 127.0.0.1 (como el de la LCU real). Requiere `openssl`. */
export function selfSignedCert(): { key: string; cert: string } {
  if (certCache) return certCache;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-lcu-cert-'));
  const keyPath = path.join(dir, 'k.pem');
  const certPath = path.join(dir, 'c.pem');
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      keyPath,
      '-out',
      certPath,
      '-days',
      '1',
      '-subj',
      '/CN=127.0.0.1',
      '-addext',
      'subjectAltName=IP:127.0.0.1',
    ],
    { stdio: 'ignore' },
  );
  certCache = { key: fs.readFileSync(keyPath, 'utf8'), cert: fs.readFileSync(certPath, 'utf8') };
  return certCache;
}

export interface FakeLcu {
  port: number;
  password: string;
  /** Rutas HTTP: valor JSON o `undefined` → 404. */
  routes: Map<string, unknown>;
  push(uri: string, data: unknown, eventType?: string): void;
  subscribers(): number;
  close(): Promise<void>;
}

export async function startFakeLcu(password = 'secreto123'): Promise<FakeLcu> {
  const routes = new Map<string, unknown>();
  const expected = `Basic ${Buffer.from(`riot:${password}`).toString('base64')}`;
  const server = https.createServer(selfSignedCert(), (req, res) => {
    if (req.headers.authorization !== expected) {
      res.writeHead(401).end();
      return;
    }
    const body = routes.get(req.url ?? '');
    if (body === undefined) {
      res
        .writeHead(404, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ message: 'not found' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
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
