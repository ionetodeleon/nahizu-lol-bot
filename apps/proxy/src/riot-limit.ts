import type { KV } from './kv.js';

/**
 * Límite de Riot compartido por TODOS los usuarios, por región de routing (las keys de Riot limitan por región):
 * ventana deslizante aproximada con dos contadores (el actual y el anterior, este último pesa según cuánto falta).
 * Es atómico (solo `incr`) y alcanza para un grupo chico; los números se ponen un poco por debajo del límite real.
 */
export async function riotWindowOk(
  kv: KV,
  region: string,
  limits: ReadonlyArray<readonly [number, number]>,
  now = Date.now(),
): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  for (const [limit, seconds] of limits) {
    const span = seconds * 1000;
    const bucket = Math.floor(now / span);
    const into = (now % span) / span;
    const prev = Number((await kv.get(`rl:${region}:${seconds}:${bucket - 1}`)) ?? 0);
    const cur = Number((await kv.get(`rl:${region}:${seconds}:${bucket}`)) ?? 0);
    if (cur + prev * (1 - into) >= limit)
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((span - (now % span)) / 1000)) };
  }
  for (const [, seconds] of limits)
    await kv.incr(`rl:${region}:${seconds}:${Math.floor(now / (seconds * 1000))}`, seconds * 3);
  return { ok: true };
}
