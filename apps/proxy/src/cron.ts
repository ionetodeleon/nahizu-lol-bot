/** Disparo externo de la corrida de meta: Vercel Cron llama a `/api/cron/meta` y esto lanza el workflow de GitHub (`workflow_dispatch`), porque el `schedule` de Actions no corrió. */
import { timingSafeEqual } from 'node:crypto';
import type { KV } from './kv.js';

export interface CronEnv {
  /** Vercel manda `Authorization: Bearer <CRON_SECRET>` a sus crons cuando la variable existe. */
  cronSecret: string | undefined;
  /** Token fine-grained con permiso de Actions (lectura y escritura) SOLO sobre el repo del código. */
  token: string | undefined;
  repo: string;
  workflow: string;
  minutes: string;
}

export function loadCronEnv(env: Record<string, string | undefined> = process.env): CronEnv {
  return {
    cronSecret: env.CRON_SECRET || undefined,
    token: env.META_DISPATCH_TOKEN || undefined,
    repo: env.META_DISPATCH_REPO || 'ionetodeleon/nahizu-lol-bot',
    workflow: env.META_DISPATCH_WORKFLOW || 'meta.yml',
    minutes: /^\d{1,3}$/.test(env.META_DISPATCH_MINUTES ?? '') ? env.META_DISPATCH_MINUTES! : '120',
  };
}

/** Quién llamó, a partir del User-Agent (sin datos personales): `vercel-cron`, `cron-job.org` u otro (máx. 40 caracteres). */
export function callerOf(userAgent: string | null): string {
  const ua = (userAgent ?? '').toLowerCase();
  if (ua.includes('vercel-cron')) return 'Vercel Cron';
  if (ua.includes('cron-job.org')) return 'cron-job.org';
  const clean = (userAgent ?? '')
    .replace(/[^\w .\-/]/g, '')
    .slice(0, 40)
    .trim();
  return clean || 'desconocido';
}

export function bearerOk(header: string | null, secret: string | undefined): boolean {
  if (!secret || !header?.startsWith('Bearer ')) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type CronOutcome =
  | { ok: true; action: 'dispatched' | 'skipped-running' }
  | { ok: false; status: number; error: string };

/** Lanza la corrida de meta (120 min, publicando) salvo que ya haya una en curso o en cola (el workflow además serializa con `concurrency`). */
export async function runMetaCron(
  env: CronEnv,
  doFetch: typeof fetch = fetch,
  kv?: KV,
  now = Date.now(),
  by = 'desconocido',
): Promise<CronOutcome> {
  if (!env.token) return { ok: false, status: 503, error: 'Falta META_DISPATCH_TOKEN.' };
  const api = `https://api.github.com/repos/${env.repo}/actions`;
  const headers = {
    Authorization: `Bearer ${env.token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'nahizu-sensei-cron',
  };
  const note = async (value: string, ok = false) => {
    try {
      await kv?.set(
        'cron:meta:last',
        JSON.stringify({ at: now, result: value, ok, by }),
        30 * 86_400,
      );
    } catch {
      /* el registro es opcional */
    }
  };
  try {
    for (const status of ['in_progress', 'queued']) {
      const r = await doFetch(`${api}/workflows/${env.workflow}/runs?status=${status}&per_page=1`, {
        headers,
      });
      if (!r.ok) {
        await note(`error al consultar corridas: HTTP ${r.status}`);
        return {
          ok: false,
          status: 502,
          error: `GitHub respondió ${r.status} al consultar corridas.`,
        };
      }
      const body = (await r.json()) as { total_count?: number };
      if ((body.total_count ?? 0) > 0) {
        await note('hay una corrida en curso: no se lanzó otra', true);
        return { ok: true, action: 'skipped-running' };
      }
    }
    const res = await doFetch(`${api}/workflows/${env.workflow}/dispatches`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ref: 'main', inputs: { minutes: env.minutes, publish: 'true' } }),
    });
    if (res.status !== 204) {
      await note(`error al lanzar: HTTP ${res.status}`);
      return {
        ok: false,
        status: 502,
        error: `GitHub respondió ${res.status} al lanzar el workflow.`,
      };
    }
    await note('lanzada', true);
    return { ok: true, action: 'dispatched' };
  } catch (err) {
    await note(`error: ${String(err).slice(0, 120)}`);
    return { ok: false, status: 502, error: 'No pude hablar con GitHub.' };
  }
}
