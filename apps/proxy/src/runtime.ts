import { loadConfig } from './config.js';
import { recordError } from './audit.js';
import * as h from './handlers.js';
import { upstash } from './kv.js';

/** Dependencias reales (Upstash y variables de entorno de Vercel). Se arman una vez por instancia. */
let cached: h.Deps | undefined;
export function deps(): h.Deps {
  if (!cached) {
    const url = process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url || !token)
      throw new Error('Faltan UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN.');
    cached = { kv: upstash(url, token), cfg: loadConfig() };
  }
  return cached;
}

/** Envuelve un handler para que un error interno nunca filtre detalles (se loguea y se contesta 500 genérico). */
export const route =
  (fn: (req: Request, d: h.Deps) => Promise<Response>) =>
  async (req: Request): Promise<Response> => {
    try {
      return await fn(req, deps());
    } catch (err) {
      console.error('proxy:', err instanceof Error ? err.message : String(err));
      await recordError(
        deps().kv,
        'interno',
        err instanceof Error ? err.message : String(err),
      ).catch(() => {});
      return new Response(
        JSON.stringify({ error: 'internal', message: 'Error interno del proxy.' }),
        {
          status: 500,
          headers: { 'content-type': 'application/json' },
        },
      );
    }
  };
export { h as handlers };
