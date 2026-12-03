import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { belowMinVersion } from '@lolcoach/shared';
import { z } from 'zod';

/** Dirección del proxy compartido (Vercel). Se cambia con `PROXY_URL`; si ponés otra, editá esta línea para que el instalador la traiga. */
export const DEFAULT_PROXY_URL = 'https://nahizu-lol-bot-proxy.vercel.app';

/**
 * `proxy` = sin keys en la PC: Riot y la IA salen por el proxy con un código de invitación (lo normal en el instalador).
 * `local` = keys propias en esta PC (desarrollo y quien las quiera usar). Por defecto, `proxy` solo en la app instalada.
 */
export type AccessMode = 'proxy' | 'local';
export function accessMode(env: Record<string, string | undefined>, sim: boolean): AccessMode {
  if (sim) return 'local';
  // La app instalada SIEMPRE va por el proxy (sin selector ni variable que lo cambie); el modo local es solo para desarrollo (`pnpm dev`).
  if (env.NAHIZU_SUPERVISED === '1') return 'proxy';
  const v = env.ACCESS_MODE;
  return v === 'proxy' || v === 'local' ? v : 'local';
}

/** Un pedido al proxy, para el log y la pantalla de Diagnóstico (sin tokens ni cuerpos). */
export interface ProxyCall {
  at: number;
  method: string;
  route: string;
  /** `null` = no hubo respuesta (red caída, timeout). */
  status: number | null;
  ms: number;
  /** Motivo en palabras cuando falló. */
  error?: string;
}

/** Últimos pedidos al proxy (en memoria) y, si hay logger, una línea por pedido en `server.log`. */
export class ProxyCallLog {
  private readonly items: ProxyCall[] = [];
  lastError: { at: number; message: string } | null = null;
  constructor(
    private readonly log?: { info(o: object, m?: string): void; warn(o: object, m?: string): void },
    private readonly max = 40,
  ) {}
  record(c: ProxyCall): void {
    this.items.push(c);
    if (this.items.length > this.max) this.items.shift();
    const ok = c.status !== null && c.status < 400;
    if (!ok) this.lastError = { at: c.at, message: c.error ?? `El proxy contestó ${c.status}` };
    (ok ? this.log?.info : this.log?.warn)?.call(
      this.log,
      {
        method: c.method,
        route: c.route,
        status: c.status,
        ms: c.ms,
        ...(c.error ? { error: c.error } : {}),
      },
      'Proxy: pedido',
    );
  }
  recent(n = 30): ProxyCall[] {
    return this.items.slice(-n).reverse();
  }
}

/** Ruta sin parámetros sensibles ni ids (para loguear): `/api/riot/la2/lol/league/v4/entries/by-puuid/…`. */
export function routeOf(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname
      .replace(/\/[\w-]{40,}/g, '/…')
      .replace(/(by-puuid|by-riot-id|ids|matches)\/[^/]+/g, '$1/…');
  } catch {
    return url.slice(0, 80);
  }
}

/** Texto en español para un fallo de red (sin respuesta del proxy). */
export function networkReason(err: unknown): string {
  const m = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  if (/timeout|abort/i.test(m)) return 'El servidor de acceso tardó demasiado en contestar.';
  if (/ENOTFOUND|getaddrinfo/i.test(m))
    return 'No encuentro el servidor de acceso (revisá tu internet o el DNS).';
  if (/ECONNREFUSED|ECONNRESET|fetch failed/i.test(m))
    return 'No llego al servidor de acceso (internet, firewall o antivirus).';
  return `No pude hablar con el servidor de acceso (${m.slice(0, 80)}).`;
}

const File = z.object({
  /** Identifica esta instalación (se genera una vez y queda: sobrevive a las actualizaciones). */
  installId: z.string(),
  token: z.string().optional(),
  name: z.string().optional(),
});
type File = z.infer<typeof File>;

export interface AccessStatus {
  mode: AccessMode;
  signedIn: boolean;
  name: string | null;
  proxyUrl: string;
  /** Versión de la app instalada (la pasa la app de escritorio) y la mínima que acepta el proxy. */
  appVersion: string | null;
  minVersion: string | null;
  /** La app instalada es más vieja que la mínima: pantalla "Actualizá para seguir usando Nahizu Sensei". Solo en modo proxy. */
  blocked: boolean;
  /** Por qué se pide el código otra vez (sesión rechazada por el proxy): se muestra en la pantalla de bienvenida. */
  notice: string | null;
}

export const UPGRADE_MESSAGE = 'Actualizá para seguir usando Nahizu Sensei';

export type RedeemResult = { ok: true; name: string } | { ok: false; message: string };

/**
 * Sesión del proxy: se canjea el código UNA vez y el token queda en `access.json` (carpeta de datos, junto a las otras keys). Nunca se vuelve a pedir
 * salvo que se cierre la sesión o el dueño revoque el código.
 */
export class AccessStore {
  private data: File;
  private readonly listeners = new Set<() => void>();
  private min: string | null = null;
  /** El proxy contestó 426: la versión mínima que pidió. */
  private upgrade: string | null = null;
  private notice: string | null = null;
  /** Registro de cada pedido al proxy (Diagnóstico y `server.log`). */
  readonly calls: ProxyCallLog;

  constructor(
    private readonly file: string,
    readonly mode: AccessMode,
    private readonly url: string = DEFAULT_PROXY_URL,
    private readonly doFetch: typeof fetch = fetch,
    /** Versión de la app instalada (`NAHIZU_APP_VERSION`, la pone la app de escritorio). Sin ella (desarrollo) nunca se bloquea. */
    readonly appVersion: string | null = null,
    log?: { info(o: object, m?: string): void; warn(o: object, m?: string): void },
  ) {
    this.data = this.load();
    this.calls = new ProxyCallLog(log);
  }

  /** Hace un pedido al proxy y lo registra (método, ruta, estado, demora y motivo si falló). Lanza igual que `fetch`. */
  async tracked(
    doFetch: typeof fetch,
    method: string,
    url: string,
    init: RequestInit,
  ): Promise<Response> {
    const t0 = Date.now();
    try {
      const res = await doFetch(url, init);
      this.calls.record({
        at: t0,
        method,
        route: routeOf(url),
        status: res.status,
        ms: Date.now() - t0,
        ...(res.status >= 400 ? { error: await this.errorText(res) } : {}),
      });
      return res;
    } catch (err) {
      this.calls.record({
        at: t0,
        method,
        route: routeOf(url),
        status: null,
        ms: Date.now() - t0,
        error: networkReason(err),
      });
      throw err;
    }
  }

  private async errorText(res: Response): Promise<string> {
    try {
      const b = (await res.clone().json()) as {
        message?: string;
        error?: string | { message?: string };
      };
      const m = b.message ?? (typeof b.error === 'string' ? b.error : b.error?.message);
      if (m) return `El proxy contestó ${res.status}: ${m}`;
    } catch {
      /* sin cuerpo legible */
    }
    return `El proxy contestó ${res.status}.`;
  }

  private load(): File {
    try {
      return File.parse(JSON.parse(fs.readFileSync(this.file, 'utf8')));
    } catch {
      const fresh = { installId: `inst-${crypto.randomBytes(12).toString('hex')}` };
      this.write(fresh);
      return fresh;
    }
  }
  private write(d: File): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
    fs.renameSync(tmp, this.file);
  }
  private set(d: File): void {
    this.data = d;
    this.write(d);
    for (const l of this.listeners) l();
  }

  get proxyUrl(): string {
    return this.url.replace(/\/+$/, '');
  }
  token(): string | null {
    return this.data.token ?? null;
  }
  onChange(cb: () => void): void {
    this.listeners.add(cb);
  }
  /** Encabezados que identifican a esta app ante el proxy (el proxy rechaza con 426 las versiones por debajo de su mínimo). */
  versionHeaders(): Record<string, string> {
    return this.appVersion ? { 'x-nahizu-version': this.appVersion } : {};
  }

  /** El proxy rechazó con 426 (o `/api/health` publicó una mínima mayor a la instalada). */
  requireUpgrade(minVersion: string | null): void {
    if (this.mode !== 'proxy') return;
    const first = this.upgrade === null;
    this.upgrade = minVersion ?? this.min ?? '?';
    if (first) for (const l of this.listeners) l();
  }

  /** Pregunta la versión mínima al proxy (`GET /api/health`, sin sesión). Nunca lanza: sin red simplemente no cambia nada. */
  async refreshMinVersion(): Promise<void> {
    if (this.mode !== 'proxy') return;
    try {
      const res = await this.tracked(this.doFetch, 'GET', `${this.proxyUrl}/api/health`, {
        signal: AbortSignal.timeout(10_000),
        headers: { accept: 'application/json' },
      });
      const body = (await res.json().catch(() => null)) as { minVersion?: string | null } | null;
      const before = this.blocked();
      this.min = typeof body?.minVersion === 'string' ? body.minVersion : null;
      if (this.blocked() !== before) for (const l of this.listeners) l();
    } catch {
      /* sin red: se vuelve a intentar en la próxima revisión */
    }
  }

  blocked(): boolean {
    return (
      this.mode === 'proxy' && (this.upgrade !== null || belowMinVersion(this.appVersion, this.min))
    );
  }

  status(): AccessStatus {
    return {
      mode: this.mode,
      signedIn: !!this.data.token,
      name: this.data.name ?? null,
      proxyUrl: this.proxyUrl,
      appVersion: this.appVersion,
      minVersion: this.upgrade ?? this.min,
      blocked: this.blocked(),
      notice: this.notice,
    };
  }

  async redeem(code: string): Promise<RedeemResult> {
    let res: Response;
    try {
      res = await this.tracked(this.doFetch, 'POST', `${this.proxyUrl}/api/auth/redeem`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...this.versionHeaders() },
        body: JSON.stringify({ code, installId: this.data.installId }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      return { ok: false, message: networkReason(err) };
    }
    const body = (await res.json().catch(() => ({}))) as {
      token?: string;
      name?: string;
      message?: string;
      minVersion?: string;
    };
    if (res.status === 426) {
      this.requireUpgrade(body.minVersion ?? null);
      return { ok: false, message: UPGRADE_MESSAGE };
    }
    if (res.ok && body.token) {
      this.notice = null;
      this.set({ ...this.data, token: body.token, name: body.name ?? 'Invitado' });
      return { ok: true, name: body.name ?? 'Invitado' };
    }
    return {
      ok: false,
      message:
        res.status === 401 || res.status === 400
          ? 'Código inválido o ya usado'
          : (body.message ?? `El servidor de acceso contestó ${res.status}.`),
    };
  }

  /** POST autenticado al proxy (métricas, feedback). Devuelve si salió bien; nunca lanza. */
  async post(route: string, body: unknown): Promise<boolean> {
    const token = this.data.token;
    if (this.mode !== 'proxy' || !token) return false;
    try {
      const res = await this.tracked(this.doFetch, 'POST', `${this.proxyUrl}${route}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
          ...this.versionHeaders(),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status === 401) this.invalidate();
      if (res.status === 426) this.requireUpgrade(null);
      return res.ok;
    } catch {
      return false;
    }
  }

  signOut(): void {
    const { installId } = this.data;
    this.set({ installId });
  }

  /** El proxy rechazó el token (código revocado o vencido): se descarta y la app vuelve a pedir un código. */
  invalidate(
    reason = 'Tu código ya no vale (lo revocaron o venció). Pedí uno nuevo y pegalo acá.',
  ): void {
    if (!this.data.token) return;
    this.notice = reason;
    this.calls.record({
      at: Date.now(),
      method: '—',
      route: 'sesión',
      status: 401,
      ms: 0,
      error: reason,
    });
    this.signOut();
  }

  /** `GET /api/auth/me` con el token: valida la sesión sin gastar cuota de Riot ni de IA. */
  async me(): Promise<
    | { ok: true; name: string; active: boolean; llmToday: number; llmLimit: number }
    | { ok: false; status: number | null; message: string }
  > {
    const token = this.data.token;
    if (!token) return { ok: false, status: null, message: 'Falta tu código de invitación.' };
    try {
      const res = await this.tracked(this.doFetch, 'GET', `${this.proxyUrl}/api/auth/me`, {
        headers: { authorization: `Bearer ${token}`, ...this.versionHeaders() },
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status === 401) {
        this.invalidate();
        return { ok: false, status: 401, message: 'Tu código ya no vale.' };
      }
      if (res.status === 426) {
        await noteUpgrade(this, res);
        return { ok: false, status: 426, message: UPGRADE_MESSAGE };
      }
      const b = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (!res.ok || !b)
        return { ok: false, status: res.status, message: `El proxy contestó ${res.status}.` };
      return {
        ok: true,
        name: String(b.name ?? 'Invitado'),
        active: b.active !== false,
        llmToday: Number(b.llmToday ?? 0),
        llmLimit: Number(b.llmLimit ?? 0),
      };
    } catch (err) {
      return { ok: false, status: null, message: networkReason(err) };
    }
  }

  /** `GET /api/health` completo (para Diagnóstico): qué tiene cargado el proxy. */
  async health(): Promise<
    | {
        ok: true;
        body: {
          ok?: boolean;
          version?: string;
          configured?: { riotKey?: boolean; llmKey?: boolean };
          problems?: string[];
          minVersion?: string | null;
          disabled?: boolean;
        };
      }
    | { ok: false; status: number | null; message: string }
  > {
    try {
      const res = await this.tracked(this.doFetch, 'GET', `${this.proxyUrl}/api/health`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await res.json().catch(() => null)) as never;
      if (!body)
        return {
          ok: false,
          status: res.status,
          message: `El proxy contestó ${res.status} sin datos.`,
        };
      return { ok: true, body };
    } catch (err) {
      return { ok: false, status: null, message: networkReason(err) };
    }
  }
}

/**
 * `fetch` que manda lo que la app le pedía a Riot (`https://la2.api.riotgames.com/lol/...`) al proxy
 * (`<proxy>/api/riot/la2/lol/...`) con el token de la sesión. Sin sesión contesta 401 sin salir a la red.
 */
export function proxyRiotFetch(access: AccessStore, doFetch: typeof fetch = fetch): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const u = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    );
    const token = access.token();
    if (!token) return new Response('{"error":"unauthorized"}', { status: 401 });
    const host = u.hostname.replace(/\.api\.riotgames\.com$/, '');
    const res = await access.tracked(
      doFetch,
      'GET',
      `${access.proxyUrl}/api/riot/${host}${u.pathname}${u.search}`,
      {
        ...init,
        headers: {
          accept: 'application/json',
          authorization: `Bearer ${token}`,
          ...access.versionHeaders(),
        },
      },
    );
    if (res.status === 401) access.invalidate();
    if (res.status === 426) await noteUpgrade(access, res);
    return res;
  }) as typeof fetch;
}

/** `fetch` para el SDK de OpenAI: pone el token de la sesión como `Authorization` en cada pedido (así la sesión puede cambiar sin recrear el cliente). */
export function proxyLlmFetch(access: AccessStore, doFetch: typeof fetch = fetch): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const token = access.token();
    if (!token)
      return new Response(
        JSON.stringify({ error: { code: 'unauthorized', message: 'Falta iniciar sesión.' } }),
        { status: 401, headers: { 'content-type': 'application/json' } },
      );
    const headers = new Headers(init?.headers);
    headers.set('authorization', `Bearer ${token}`);
    for (const [k, v] of Object.entries(access.versionHeaders())) headers.set(k, v);
    const res = await access.tracked(
      doFetch,
      'POST',
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      { ...init, headers },
    );
    if (res.status === 401) access.invalidate();
    if (res.status === 426) await noteUpgrade(access, res);
    return res;
  }) as typeof fetch;
}

async function noteUpgrade(access: AccessStore, res: Response): Promise<void> {
  const body = (await res
    .clone()
    .json()
    .catch(() => null)) as { minVersion?: string } | null;
  access.requireUpgrade(body?.minVersion ?? null);
}
