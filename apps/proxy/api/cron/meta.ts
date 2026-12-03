import { bearerOk, callerOf, loadCronEnv, runMetaCron } from '../../src/cron.js';
import { deps } from '../../src/runtime.js';

/** `GET /api/cron/meta` — lo llama Vercel Cron cada 6 h (ver `vercel.json`) con `Authorization: Bearer $CRON_SECRET`. */
export async function GET(req: Request): Promise<Response> {
  const env = loadCronEnv();
  if (!env.cronSecret)
    return json({ error: 'Falta CRON_SECRET.' }, 503);
  if (!bearerOk(req.headers.get('authorization'), env.cronSecret))
    return json({ error: 'No autorizado.' }, 401);
  const out = await runMetaCron(env, fetch, deps().kv, Date.now(), callerOf(req.headers.get('user-agent')));
  return json(out, out.ok ? 200 : out.status);
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}
