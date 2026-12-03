import fs from 'node:fs';
import http from 'node:http';
import type { Duplex } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { COOKIE, tokenFromCookie, type LanToken } from './token';
import { listLanAddresses, type LanAddress } from './ip';
import { resolveStatic } from './static';

/** Lo que el celular NO puede tocar nunca, ni con el token: keys, reinicio, acceso compartido, herramientas de desarrollo y el propio panel de red. */
export const LAN_BLOCKED = [
  '/api/secrets',
  '/api/restart',
  '/api/shutdown',
  '/api/diagnostics',
  '/api/access',
  '/api/dev',
  '/api/lan',
];

export const isLanRequest = (req: http.IncomingMessage): boolean =>
  (req as unknown as { __lan?: boolean }).__lan === true;
const markLan = (req: http.IncomingMessage) =>
  ((req as unknown as { __lan?: boolean }).__lan = true);

export interface LanOptions {
  app: FastifyInstance;
  token: LanToken;
  /** Carpeta de la web exportada (`apps/web/out`). Sin ella el celular solo puede usar la API. */
  webDir: string | undefined;
  port: number;
  /** Para tests: direcciones en lugar de las de la máquina. */
  addresses?: () => LanAddress[];
  log: { info(o: object, m?: string): void; warn(o: object, m?: string): void };
}

export interface LanState {
  enabled: boolean;
  running: boolean;
  ip: string | null;
  port: number;
  error: string | null;
}

/**
 * Acceso desde la red local (el celular como segundo monitor). Apagado por defecto. Al activarlo se abre OTRO listener, solo en la IP elegida de la red
 * local, que sirve la web y la misma API/WS; sin el token del QR (cookie) todo es 401. Las keys y los comandos peligrosos están bloqueados desde acá.
 */
export class LanServer {
  private server: http.Server | null = null;
  private state: LanState;

  constructor(private readonly o: LanOptions) {
    this.state = { enabled: false, running: false, ip: null, port: o.port, error: null };
  }

  status(): LanState {
    return { ...this.state };
  }

  /** IPs candidatas (para elegir si hay más de una). */
  addresses(): LanAddress[] {
    return (this.o.addresses ?? listLanAddresses)();
  }

  /** Aplica el setting: abre, cambia de IP o cierra el listener. */
  async sync(enabled: boolean, wantedIp: string | null): Promise<LanState> {
    const addrs = this.addresses();
    const ip = (wantedIp && addrs.find((a) => a.ip === wantedIp)?.ip) || addrs[0]?.ip || null;
    if (!enabled) {
      await this.stop();
      this.state = { ...this.state, enabled: false, running: false, ip, error: null };
      return this.status();
    }
    if (!ip) {
      await this.stop();
      this.state = {
        ...this.state,
        enabled: true,
        running: false,
        ip: null,
        error: 'No encontré una red local (Wi-Fi o cable) para compartir.',
      };
      return this.status();
    }
    if (this.server && this.state.ip === ip) return this.status();
    await this.stop();
    try {
      await this.start(ip);
      this.state = { enabled: true, running: true, ip, port: this.o.port, error: null };
      this.o.log.info({ ip, port: this.o.port }, 'Red local: acceso desde el celular activado');
    } catch (err) {
      this.state = {
        enabled: true,
        running: false,
        ip,
        port: this.o.port,
        error: `No pude abrir el puerto en ${ip}: ${String(err)}`,
      };
      this.o.log.warn({ err: String(err) }, 'Red local: no pude abrir el acceso');
    }
    return this.status();
  }

  private authorized(req: http.IncomingMessage): boolean {
    return this.o.token.verify(tokenFromCookie(req.headers.cookie));
  }

  private start(ip: string): Promise<void> {
    const { app, token, webDir } = this.o;
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://x');
      // Primer acceso: el QR trae `?t=<token>`; se guarda en una cookie y se limpia la URL.
      const t = url.searchParams.get('t');
      if (t !== null) {
        if (!token.verify(t)) return deny(res);
        res.writeHead(302, {
          'set-cookie': `${COOKIE}=${encodeURIComponent(t)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`,
          location: url.pathname === '/' ? '/' : url.pathname,
        });
        return void res.end();
      }
      if (!this.authorized(req)) return deny(res);
      if (url.pathname.startsWith('/api') || url.pathname === '/ws') {
        if (LAN_BLOCKED.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`))) {
          res.writeHead(403, { 'content-type': 'application/json' });
          return void res.end('{"error":"No disponible desde la red local."}');
        }
        markLan(req);
        return void app.routing(req, res);
      }
      const f = webDir ? resolveStatic(webDir, url.pathname) : null;
      if (!f) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        return void res.end('No encontrado');
      }
      res.writeHead(200, {
        'content-type': f.type,
        'cache-control': url.pathname.startsWith('/_next/')
          ? 'public, max-age=31536000, immutable'
          : 'no-cache',
      });
      fs.createReadStream(f.file).pipe(res);
    });
    // WebSocket: se valida la cookie y se le pasa al listener de Fastify.
    server.on('upgrade', (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
      if (!this.authorized(req) || (req.url ?? '').split('?')[0] !== '/ws') {
        socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
        return void socket.destroy();
      }
      markLan(req);
      app.server.emit('upgrade', req, socket, head);
    });
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen({ port: this.o.port, host: ip }, () => {
        server.off('error', reject);
        this.server = server;
        resolve();
      });
    });
  }

  async stop(): Promise<void> {
    const s = this.server;
    this.server = null;
    if (!s) return;
    s.closeAllConnections?.();
    await new Promise<void>((r) => s.close(() => r()));
  }
}

function deny(res: http.ServerResponse): void {
  res.writeHead(401, { 'content-type': 'text/html; charset=utf-8' });
  res.end(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:system-ui;background:#090c12;color:#f1f4fa;padding:2rem"><h1>Nahizu Sensei</h1><p>Escaneá el código QR que muestra la app de escritorio (Configuración → Celular) para entrar.</p>',
  );
}
