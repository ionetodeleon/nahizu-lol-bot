import { cache } from 'react';
import { readControl } from '../../proxy/src/control.js';
import { ctx } from './ctx';
import { loadMetrics, loadProxy, loadTickets, loadVersions } from './data';
import { env } from './env';
import { listRuns, releaseJson } from './github';

/**
 * Lecturas compartidas dentro de UN pedido (`React.cache`): si dos tarjetas de la misma página piden lo mismo, se consulta una sola vez.
 * Lo que viene de afuera (GitHub, health del proxy) además se guarda unos segundos entre pedidos (ver `github.ts` y `getHealth`).
 */
export const kvCtx = cache((): { c: ReturnType<typeof ctx> } | { error: string } => {
  try {
    return { c: ctx() };
  } catch (e) {
    return { error: (e as Error).message };
  }
});
const need = () => {
  const r = kvCtx();
  if ('error' in r) throw new Error(r.error);
  return r.c;
};

export const getMetrics = cache((days: number) => {
  const c = need();
  return loadMetrics(c.kv, c.cfg, days);
});
export const getTickets = cache(() => loadTickets(need().kv));
export const getControl = cache(() => readControl(need().kv));
export const getProxy = cache(() => {
  const c = need();
  return loadProxy(c.kv, c.cfg, env.llmFreePerDay);
});
export const getVersions = cache(() => loadVersions(need().kv));

export const getMetaStatus = cache(() => releaseJson<MetaStatusFile>('meta', 'meta-status.json'));
export const getLatest = cache(() =>
  releaseJson<{ version: string; pub_date?: string; notes?: string }>('latest', 'latest.json'),
);
export const getRuns = cache((workflow: string) => listRuns(workflow).catch(() => null));

/** `/api/health` del proxy: se reutiliza 30 s entre pedidos (el panel no necesita el segundo exacto). */
export const getHealth = cache(async () => {
  try {
    const r = await fetch(`${env.proxyUrl}/api/health`, {
      next: { revalidate: 30 },
      signal: AbortSignal.timeout(8000),
    });
    return { status: r.status, body: (await r.json().catch(() => null)) as unknown };
  } catch {
    return null;
  }
});

export interface MetaStatusFile {
  patch: string;
  at: string;
  minSample: number;
  profiles: Array<{
    profile: string;
    matches: number;
    championsSeen: number;
    championsWithSample: number;
    groupsWithSample: number;
    publish?: string;
  }>;
  lastRun?: {
    queuesSeen?: Record<string, { mode: string; n: number; profile: string | null }>;
    extraQueues?: Record<string, number[]>;
    huntSkipped?: string[];
    lastSeen?: Record<string, number>;
  } | null;
}

export interface CronLast {
  at: number;
  result: string;
  ok: boolean;
  by: string;
}
export const getCronLast = cache(async (): Promise<CronLast | null> => {
  const raw = await need().kv.get('cron:meta:last');
  if (!raw) return null;
  try {
    return JSON.parse(raw) as CronLast;
  } catch {
    return null;
  }
});
