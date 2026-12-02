import type {
  ChampSelectState,
  ConnectionState,
  GameflowPhase,
  SummonerInfo,
} from '@lolcoach/shared';
import type { FastifyBaseLogger } from 'fastify';
import { LcuApi, parseSummoner } from './api';
import { parseChampSelectSession } from './champ-select';
import { resolveCredentials, type CommandRunner, type LcuCredentials } from './credentials';
import { toGameflowPhase } from './gameflow';
import { LcuHttp } from './http';
import { LcuSocket, type LcuEvent } from './ws';

export interface LcuHandlers {
  onStatus(state: ConnectionState): void;
  onPhase(phase: GameflowPhase): void;
  onSummoner(summoner: SummonerInfo | null): void;
  onChampSelect(state: ChampSelectState | null): void;
}

export interface LcuServiceOptions {
  lockfilePath: string;
  log: Pick<FastifyBaseLogger, 'info' | 'warn' | 'debug' | 'error'>;
  handlers: LcuHandlers;
  /** Espera entre intentos: arranca en `minMs` y sube ×1.5 hasta `maxMs`. */
  backoff?: { minMs: number; maxMs: number };
  run?: CommandRunner;
  platform?: NodeJS.Platform;
}

const URI_PHASE = '/lol-gameflow/v1/gameflow-phase';
const URI_CHAMP_SELECT = '/lol-champ-select/v1/session';
const URI_SUMMONER = '/lol-summoner/v1/current-summoner';

/**
 * Mantiene la conexión con el cliente de LoL: detecta si está abierto (lockfile / proceso),
 * se suscribe por WebSocket y se reconecta solo con backoff cuando el cliente se cierra o reabre.
 */
export class LcuService {
  private stopped = true;
  private loop: Promise<void> | undefined;
  private wake: (() => void) | undefined;
  private current: { api: LcuApi; socket: LcuSocket } | undefined;
  private lastChampSelect = '';
  /** Cola de la partida en curso (se lee del gameflow al entrar al champ select). */
  private queueId: number | null = null;
  private summoner: SummonerInfo | null = null;
  private readonly backoff: { minMs: number; maxMs: number };

  constructor(private readonly opts: LcuServiceOptions) {
    this.backoff = opts.backoff ?? { minMs: 2000, maxMs: 10_000 };
  }

  /** API de lectura mientras haya conexión (para fases posteriores). */
  get api(): LcuApi | null {
    return this.current?.api ?? null;
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.loop = this.run();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.current?.socket.close();
    this.wake?.();
    await this.loop;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const t = setTimeout(resolve, ms);
      this.wake = () => {
        clearTimeout(t);
        resolve();
      };
    });
  }

  private async run(): Promise<void> {
    const { handlers, log } = this.opts;
    let delay = this.backoff.minMs;
    this.setStatus('disconnected');
    while (!this.stopped) {
      let creds: LcuCredentials | undefined;
      try {
        creds = await resolveCredentials({
          lockfilePath: this.opts.lockfilePath,
          ...(this.opts.run ? { run: this.opts.run } : {}),
          ...(this.opts.platform ? { platform: this.opts.platform } : {}),
        });
      } catch (err) {
        log.warn({ err }, 'LCU: error buscando credenciales');
      }
      if (creds) {
        const connected = await this.session(creds);
        if (connected) delay = this.backoff.minMs; // se conectó y se cayó: reintentar rápido
        handlers.onChampSelect(null);
        handlers.onSummoner(null);
        handlers.onPhase('None');
        this.lastChampSelect = '';
        this.summoner = null;
        this.setStatus('disconnected');
      }
      if (this.stopped) break;
      await this.sleep(delay);
      delay = Math.min(this.backoff.maxMs, Math.round(delay * 1.5));
    }
  }

  /** Una sesión completa con el cliente. Devuelve `true` si llegó a conectar. */
  private async session(creds: LcuCredentials): Promise<boolean> {
    const { log, handlers } = this.opts;
    this.setStatus('connecting');
    // Todo lo que la app ESCRIBE en el cliente (runas, hechizos, item set) queda en el log con la respuesta de la LCU.
    const http = new LcuHttp(creds, (e) =>
      log.info(
        { method: e.method, path: e.path, status: e.status, body: e.body },
        'LCU: escritura',
      ),
    );
    const api = new LcuApi(http);
    let closed: () => void = () => {};
    const closedPromise = new Promise<void>((resolve) => (closed = resolve));
    const socket = new LcuSocket(creds, {
      onEvent: (e) => this.onEvent(api, e),
      onClose: () => closed(),
    });
    try {
      await socket.connect();
      this.current = { api, socket };
      // Estado inicial (los eventos WS solo informan cambios).
      handlers.onPhase(await api.gameflowPhase());
      await this.refreshSummoner(api);
      const initial = await api.champSelect();
      if (initial) await this.refreshQueue(api);
      this.emitChampSelect(initial);
      this.setStatus('connected');
      log.info({ port: creds.port, source: creds.source }, 'LCU conectada');
      await closedPromise;
      log.info('LCU desconectada (el cliente se cerró)');
      return true;
    } catch (err) {
      log.debug({ err: String(err) }, 'LCU: no se pudo conectar todavía');
      return false;
    } finally {
      this.current = undefined;
      socket.close();
      await http.close().catch(() => {});
    }
  }

  private async refreshSummoner(api: LcuApi): Promise<void> {
    try {
      this.summoner = await api.currentSummoner();
    } catch {
      this.summoner = null;
    }
    this.opts.handlers.onSummoner(this.summoner);
  }

  private onEvent(api: LcuApi, e: LcuEvent): void {
    const { handlers } = this.opts;
    switch (e.uri) {
      case URI_PHASE:
        handlers.onPhase(toGameflowPhase(e.data));
        // Tras loguearse el invocador aparece recién acá: reintentar si todavía no lo tenemos.
        if (!this.summoner) void this.refreshSummoner(api);
        break;
      case URI_CHAMP_SELECT: {
        const state = e.eventType === 'Delete' ? null : (parseChampSelectSession(e.data) ?? null);
        if (state && this.queueId === null) {
          // La cola no viene en la sesión del champ select: se pide al gameflow y se vuelve a emitir con ella.
          this.emitChampSelect(state);
          void this.refreshQueue(api).then(() => {
            if (this.queueId !== null) this.emitChampSelect(state);
          });
        } else this.emitChampSelect(state);
        break;
      }
      case URI_SUMMONER: {
        this.summoner = e.eventType === 'Delete' ? null : parseSummoner(e.data);
        handlers.onSummoner(this.summoner);
        break;
      }
      default:
    }
  }

  /** El champ select manda muchísimos updates: solo se emite si cambió algo. */
  private async refreshQueue(api: LcuApi): Promise<void> {
    try {
      const s = (await api.gameflowSession()) as { gameData?: { queue?: { id?: unknown } } } | null;
      const id = Number(s?.gameData?.queue?.id);
      this.queueId = Number.isInteger(id) && id > 0 ? id : null;
    } catch {
      this.queueId = null;
    }
  }

  private emitChampSelect(raw: ChampSelectState | null): void {
    if (!raw) this.queueId = null;
    const state = raw ? { ...raw, queueId: this.queueId } : null;
    const key = JSON.stringify(state);
    if (key === this.lastChampSelect) return;
    this.lastChampSelect = key;
    this.opts.handlers.onChampSelect(state);
  }

  private setStatus(state: ConnectionState): void {
    this.opts.handlers.onStatus(state);
  }
}
