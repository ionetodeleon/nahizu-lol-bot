import { Agent, fetch as undiciFetch } from 'undici';
import type { LcuCredentials } from './credentials';

/** La LCU solo escucha en loopback. El host NO es configurable a propósito. */
export const LCU_HOST = '127.0.0.1';

export class LcuHttpError extends Error {
  constructor(
    readonly status: number,
    readonly path: string,
    message?: string,
  ) {
    super(message ?? `LCU ${status} en ${path}`);
  }
}

/**
 * Cliente HTTPS de la LCU. El certificado es autofirmado, así que este `Agent` (y solo este) desactiva
 * la verificación, y únicamente puede hablar con 127.0.0.1. Nunca se toca la configuración global de TLS.
 */
export class LcuHttp {
  private readonly agent = new Agent({ connect: { rejectUnauthorized: false } });
  private readonly auth: string;
  readonly baseUrl: string;

  constructor(creds: Pick<LcuCredentials, 'port' | 'password'>) {
    this.auth = `Basic ${Buffer.from(`riot:${creds.password}`).toString('base64')}`;
    this.baseUrl = `https://${LCU_HOST}:${creds.port}`;
  }

  async request(method: string, path: string, body?: unknown, timeoutMs = 5000): Promise<unknown> {
    if (!path.startsWith('/')) throw new Error(`path inválido: ${path}`);
    const res = await undiciFetch(`${this.baseUrl}${path}`, {
      method,
      dispatcher: this.agent,
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        Authorization: this.auth,
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) throw new LcuHttpError(res.status, path);
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  get(path: string): Promise<unknown> {
    return this.request('GET', path);
  }

  post(path: string, body: unknown): Promise<unknown> {
    return this.request('POST', path, body);
  }
  put(path: string, body: unknown): Promise<unknown> {
    return this.request('PUT', path, body);
  }
  patch(path: string, body: unknown): Promise<unknown> {
    return this.request('PATCH', path, body);
  }
  delete(path: string): Promise<unknown> {
    return this.request('DELETE', path);
  }

  async close(): Promise<void> {
    await this.agent.close();
  }
}
