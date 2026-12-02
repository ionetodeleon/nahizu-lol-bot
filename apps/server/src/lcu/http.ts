import { Agent, fetch as undiciFetch } from 'undici';
import type { LcuCredentials } from './credentials';

/** La LCU solo escucha en loopback. El host NO es configurable a propósito. */
export const LCU_HOST = '127.0.0.1';

export class LcuHttpError extends Error {
  constructor(
    readonly status: number,
    readonly path: string,
    message?: string,
    /** Cuerpo de la respuesta de error de la LCU (recortado): dice por qué rechazó el pedido. */
    readonly body?: string,
  ) {
    super(message ?? `LCU ${status} en ${path}${body ? `: ${body}` : ''}`);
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

  constructor(
    creds: Pick<LcuCredentials, 'port' | 'password'>,
    /** Se llama con cada pedido que NO es de lectura (PATCH/PUT/POST/DELETE): estado y cuerpo de la respuesta de la LCU, para el log. */
    private readonly trace?: (e: {
      method: string;
      path: string;
      status: number;
      body: string;
    }) => void,
  ) {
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
    const text = await res.text().catch(() => '');
    if (method !== 'GET') {
      try {
        this.trace?.({ method, path, status: res.status, body: text.slice(0, 500) });
      } catch {
        /* el log nunca rompe un pedido */
      }
    }
    if (!res.ok) throw new LcuHttpError(res.status, path, undefined, text.slice(0, 300));
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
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
