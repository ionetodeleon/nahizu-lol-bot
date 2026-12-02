import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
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
  const v = env.ACCESS_MODE;
  if (v === 'proxy' || v === 'local') return v;
  return env.NAHIZU_SUPERVISED === '1' ? 'proxy' : 'local';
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
}

export type RedeemResult = { ok: true; name: string } | { ok: false; message: string };

/**
 * Sesión del proxy: se canjea el código UNA vez y el token queda en `access.json` (carpeta de datos, junto a las otras keys). Nunca se vuelve a pedir
 * salvo que se cierre la sesión o el dueño revoque el código.
 */
export class AccessStore {
  private data: File;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly file: string,
    readonly mode: AccessMode,
    private readonly url: string = DEFAULT_PROXY_URL,
    private readonly doFetch: typeof fetch = fetch,
  ) {
    this.data = this.load();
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
  status(): AccessStatus {
    return {
      mode: this.mode,
      signedIn: !!this.data.token,
      name: this.data.name ?? null,
      proxyUrl: this.proxyUrl,
    };
  }

  async redeem(code: string): Promise<RedeemResult> {
    let res: Response;
    try {
      res = await this.doFetch(`${this.proxyUrl}/api/auth/redeem`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code, installId: this.data.installId }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      return {
        ok: false,
        message: 'No pude conectar con el servidor de acceso. Revisá tu internet.',
      };
    }
    const body = (await res.json().catch(() => ({}))) as {
      token?: string;
      name?: string;
      message?: string;
    };
    if (res.ok && body.token) {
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

  signOut(): void {
    const { installId } = this.data;
    this.set({ installId });
  }

  /** El proxy rechazó el token (código revocado o vencido): se descarta y la app vuelve a pedir un código. */
  invalidate(): void {
    if (this.data.token) this.signOut();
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
    const res = await doFetch(`${access.proxyUrl}/api/riot/${host}${u.pathname}${u.search}`, {
      ...init,
      headers: { accept: 'application/json', authorization: `Bearer ${token}` },
    });
    if (res.status === 401) access.invalidate();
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
    const res = await doFetch(input, { ...init, headers });
    if (res.status === 401) access.invalidate();
    return res;
  }) as typeof fetch;
}
