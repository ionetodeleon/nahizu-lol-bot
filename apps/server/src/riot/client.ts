import type { z } from 'zod';
import { PLATFORM_ROUTING, type Platform, type RoutingRegion } from '@lolcoach/shared';
import type { RiotCache } from './cache';
import { DEFAULT_LIMITS, HostLimiter, Priority, type RiotLimits } from './limiter';

export class RiotApiError extends Error {
  constructor(
    readonly status: number,
    readonly host: string,
    readonly path: string,
    message?: string,
  ) {
    super(message ?? `Riot API ${status} en ${host}${path}`);
  }
}

/** La key es inválida, venció o no tiene permiso: no se reintenta. */
export class RiotAuthError extends RiotApiError {}

export type RiotStatus = 'connected' | 'disconnected';

export interface RiotClientOptions {
  apiKey: string;
  log?: { debug(o: object, m?: string): void; warn(o: object, m?: string): void };
  cache?: RiotCache;
  fetch?: typeof fetch;
  /** Para tests: arma la URL base de un host. */
  baseUrl?: (host: string) => string;
  limits?: RiotLimits;
  /** Reintentos ante 5xx/red y ante 429. */
  retry?: { maxServerErrors: number; max429: number; baseDelayMs: number };
  timeoutMs?: number;
  onStatus?: (status: RiotStatus) => void;
  /** Cada fallo definitivo (tras los reintentos), con el motivo en palabras: alimenta el tooltip y el Diagnóstico. */
  onError?: (e: { status: number; message: string; host: string; path: string }) => void;
  /** Texto del rechazo 401/403 (por el proxy no es «la key»: es tu código). */
  authMessage?: (status: number) => string;
  now?: () => number;
}

export interface GetOptions<T> {
  schema: z.ZodType<T>;
  priority?: number;
  /** Si se indica, el resultado se cachea (y se lee de la caché) por ese tiempo. */
  ttlMs?: number;
  query?: Record<string, string | number | undefined>;
  /** Qué hacer con un 404: devolver `null` (por defecto) o lanzar. */
  notFound?: 'null' | 'throw';
  /** Deja en el log el 404 con el motivo que dio Riot o el proxy (para los pedidos donde un 404 es un problema, como la cuenta por Riot ID). */
  log404?: boolean;
}

export const platformHost = (platform: Platform): string => `${platform}.api.riotgames.com`;
export const regionalHost = (platform: Platform | RoutingRegion): string =>
  `${platform in PLATFORM_ROUTING ? PLATFORM_ROUTING[platform as Platform] : platform}.api.riotgames.com`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Cliente de la API de Riot compartido por la meta y el scouting:
 * cola por host (20/1 s y 100/2 min), prioridades, `Retry-After` en 429, reintentos con backoff y caché con TTL.
 * La key viaja solo en el header `X-Riot-Token`: nunca en la URL ni en los logs.
 */
export class RiotClient {
  private readonly limiters = new Map<string, HostLimiter>();
  private readonly fetchImpl: typeof fetch;
  private readonly retry;
  private status: RiotStatus | undefined;
  readonly stats = { requests: 0, rateLimited: 0, retries: 0, cacheHits: 0 };

  constructor(private readonly opts: RiotClientOptions) {
    this.fetchImpl = opts.fetch ?? fetch;
    this.retry = opts.retry ?? { maxServerErrors: 3, max429: 6, baseDelayMs: 500 };
  }

  private limiter(host: string): HostLimiter {
    let l = this.limiters.get(host);
    if (!l) {
      l = new HostLimiter(this.opts.limits ?? DEFAULT_LIMITS, this.opts.now);
      this.limiters.set(host, l);
    }
    return l;
  }

  private url(host: string, path: string, query?: GetOptions<unknown>['query']): string {
    const base = this.opts.baseUrl ? this.opts.baseUrl(host) : `https://${host}`;
    const qs = Object.entries(query ?? {})
      .filter((e): e is [string, string | number] => e[1] !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join('&');
    return `${base}${path}${qs ? `?${qs}` : ''}`;
  }

  private setStatus(s: RiotStatus): void {
    if (s === this.status) return;
    this.status = s;
    this.opts.onStatus?.(s);
  }

  async get<T>(host: string, path: string, o: GetOptions<T>): Promise<T | null> {
    const url = this.url(host, path, o.query);
    const cacheKey = url.replace(/^https?:\/\/[^/]+/, host);
    if (o.ttlMs && this.opts.cache) {
      const hit = this.opts.cache.get(cacheKey);
      if (hit !== undefined) {
        this.stats.cacheHits++;
        return o.schema.parse(JSON.parse(hit));
      }
    }

    const limiter = this.limiter(host);
    const priority = o.priority ?? Priority.interactive;
    let serverErrors = 0;
    let rateLimits = 0;
    for (;;) {
      let res: Response | undefined;
      let netErr: unknown;
      try {
        // Cada intento cuenta contra el límite: se vuelve a encolar.
        res = await limiter.schedule(priority, () => {
          this.stats.requests++;
          return this.fetchImpl(url, {
            headers: { 'X-Riot-Token': this.opts.apiKey, Accept: 'application/json' },
            signal: AbortSignal.timeout(this.opts.timeoutMs ?? 15_000),
          });
        });
      } catch (err) {
        netErr = err;
      }

      if (res) {
        if (res.ok) {
          this.setStatus('connected');
          const json: unknown = await res.json();
          const parsed = o.schema.safeParse(json);
          if (!parsed.success)
            throw new RiotApiError(
              200,
              host,
              path,
              `Respuesta inesperada de Riot en ${path}: ${parsed.error.issues[0]?.message ?? '?'}`,
            );
          if (o.ttlMs && this.opts.cache)
            this.opts.cache.set(cacheKey, JSON.stringify(parsed.data), o.ttlMs);
          return parsed.data;
        }
        if (res.status === 404) {
          const why = await this.bodyMessage(res);
          if (o.log404) this.opts.log?.warn({ host, path, message: why }, 'Riot API: 404');
          if (o.notFound === 'throw') throw new RiotApiError(404, host, path, why ?? undefined);
          return null;
        }
        if (res.status === 401 || res.status === 403) {
          this.setStatus('disconnected');
          const message =
            this.opts.authMessage?.(res.status) ??
            `La key de Riot fue rechazada (${res.status}). Revisá RIOT_API_KEY.`;
          this.opts.onError?.({ status: res.status, message, host, path });
          throw new RiotAuthError(res.status, host, path, message);
        }
        if (res.status === 429) {
          this.stats.rateLimited++;
          const retryAfter = Number(res.headers.get('retry-after'));
          const waitMs = (Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 1) * 1000;
          limiter.blockFor(waitMs);
          if (++rateLimits > this.retry.max429)
            throw new RiotApiError(429, host, path, 'Riot sigue limitando los pedidos (429)');
          this.opts.log?.warn({ host, retryAfterMs: waitMs }, 'Riot API: 429, espero Retry-After');
          this.stats.retries++;
          continue;
        }
        if (res.status < 500) {
          const message = await this.bodyMessage(res);
          this.opts.onError?.({
            status: res.status,
            message: message ?? `Riot contestó ${res.status}`,
            host,
            path,
          });
          throw new RiotApiError(res.status, host, path, message ?? undefined);
        }
      }

      // 5xx o error de red: backoff exponencial.
      if (++serverErrors > this.retry.maxServerErrors) {
        const message = res ? await this.bodyMessage(res) : null;
        const text =
          message ??
          (netErr instanceof Error
            ? `No pude conectar (${netErr.message})`
            : `Riot contestó ${res?.status ?? '?'}`);
        // Sin respuesta útil tras los reintentos: la conexión figura caída (antes quedaba «conectando» para siempre).
        this.setStatus('disconnected');
        this.opts.onError?.({ status: res?.status ?? 0, message: text, host, path });
        throw netErr instanceof Error && !res
          ? netErr
          : new RiotApiError(res?.status ?? 0, host, path, text);
      }
      this.stats.retries++;
      await sleep(this.retry.baseDelayMs * 2 ** (serverErrors - 1));
    }
  }

  /** `message` del JSON de error (el proxy explica el motivo en español); `null` si no hay. */
  private async bodyMessage(res: Response): Promise<string | null> {
    try {
      const b = (await res.clone().json()) as { message?: unknown };
      return typeof b.message === 'string' ? b.message : null;
    } catch {
      return null;
    }
  }

  /** Pedidos esperando cupo en todos los hosts. */
  get pending(): number {
    let n = 0;
    for (const l of this.limiters.values()) n += l.pending;
    return n;
  }

  async stop(): Promise<void> {
    await Promise.all([...this.limiters.values()].map((l) => l.stop()));
  }
}
