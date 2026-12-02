import { healthCheck } from '../src/health.js';

/** `GET /api/health` — sin sesión. Dice si el deploy está sano (variables cargadas y Upstash conectado), sin mostrar ningún valor secreto. */
export async function GET(): Promise<Response> {
  const h = await healthCheck();
  return new Response(JSON.stringify(h, null, 2), {
    status: h.ok ? 200 : 503,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}
