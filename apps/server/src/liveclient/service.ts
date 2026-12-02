import type { ConnectionState, LiveSnapshot } from '@lolcoach/shared';
import type { FastifyBaseLogger } from 'fastify';
import { LiveClientHttp } from './http';
import { parseAllGameData, type ChampionResolver } from './parse';

export interface LiveClientHandlers {
  onStatus(state: ConnectionState): void;
  onSnapshot(snapshot: LiveSnapshot): void;
  /** La partida terminó o se salió de ella: limpiar el estado. */
  onReset(): void;
}

export interface LiveClientServiceOptions {
  port: number;
  log: Pick<FastifyBaseLogger, 'info' | 'warn' | 'debug'>;
  handlers: LiveClientHandlers;
  resolveChampion?: () => ChampionResolver | undefined;
  intervalMs?: number;
  /** Fallos seguidos (en partida) antes de pasar de "conectando" a "desconectado". */
  maxSilentFailures?: number;
}

/**
 * Polling de la Live Client API. Solo corre mientras la fase de gameflow sea `InProgress`
 * (`setActive(true)`). En la pantalla de carga la API devuelve error/404/datos vacíos: eso es "cargando", no un fallo.
 */
export class LiveClientService {
  private http: LiveClientHttp | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private active = false;
  private failures = 0;
  private status: ConnectionState = 'idle';

  constructor(private readonly opts: LiveClientServiceOptions) {}

  setActive(active: boolean): void {
    if (active === this.active) return;
    this.active = active;
    if (active) {
      this.http = new LiveClientHttp(this.opts.port);
      this.failures = 0;
      this.setStatus('connecting');
      void this.tick();
    } else {
      this.shutdown();
      this.opts.handlers.onReset();
      this.setStatus('idle');
    }
  }

  async stop(): Promise<void> {
    this.active = false;
    this.shutdown();
  }

  private shutdown(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    const http = this.http;
    this.http = undefined;
    void http?.close().catch(() => {});
  }

  private async tick(): Promise<void> {
    const http = this.http;
    if (!this.active || !http) return;
    try {
      const snapshot = parseAllGameData(await http.allGameData(), this.opts.resolveChampion?.());
      if (!this.active) return; // se desactivó mientras esperábamos
      if (snapshot) {
        this.failures = 0;
        this.setStatus('connected');
        this.opts.handlers.onSnapshot(snapshot);
      } else {
        this.fail(); // 200 pero incompleto: pantalla de carga
      }
    } catch (err) {
      if (!this.active) return;
      this.opts.log.debug({ err: String(err) }, 'Live API todavía no responde (cargando)');
      this.fail();
    }
    if (this.active) this.timer = setTimeout(() => void this.tick(), this.opts.intervalMs ?? 1000);
  }

  private fail(): void {
    this.failures++;
    // Si ya estábamos conectados y se corta, o venimos esperando mucho: avisar.
    this.setStatus(
      this.failures > (this.opts.maxSilentFailures ?? 60) ? 'disconnected' : 'connecting',
    );
  }

  private setStatus(state: ConnectionState): void {
    if (state === this.status) return;
    this.status = state;
    this.opts.handlers.onStatus(state);
  }
}
