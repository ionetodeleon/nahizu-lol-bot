import { env } from '@/lib/env';
import { ctx } from '@/lib/ctx';
import { loadMetrics, loadTickets } from '@/lib/data';
import { releaseJson } from '@/lib/github';
import { fmtDate, Notice, Stat } from '@/components/ui';
import { readControl } from '../../../proxy/src/control.js';

interface MetaStatus {
  patch: string;
  at: string;
  profiles: Array<{ profile: string; matches: number }>;
}
interface Latest {
  version: string;
  pub_date?: string;
}

export default async function Inicio() {
  let c;
  try {
    c = ctx();
  } catch (e) {
    return <Notice>{(e as Error).message}</Notice>;
  }
  const [metrics, tickets, control, meta, latest, health] = await Promise.all([
    loadMetrics(c.kv, c.cfg, 7),
    loadTickets(c.kv),
    readControl(c.kv),
    releaseJson<MetaStatus>('meta', 'meta-status.json'),
    releaseJson<Latest>('latest', 'latest.json'),
    fetch(`${env.proxyUrl}/api/health`, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
      .then((r) => r.json() as Promise<{ ok?: boolean; error?: string }>)
      .catch(() => null),
  ]);
  const open = tickets.filter((t) => t.status === 'abierto').length;
  const proxyOk = !!health?.ok && !control.disabled;
  const total = meta?.profiles.reduce((a, p) => a + p.matches, 0) ?? 0;
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Inicio</h1>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat
          label="Usuarios activos hoy"
          value={metrics.today.active}
          hint={`${metrics.weekly} en 7 días`}
        />
        <Stat
          label="Partidas analizadas hoy"
          value={metrics.today.counters['game:analyzed'] ?? 0}
        />
        <Stat
          label="Estado del proxy"
          value={
            control.disabled ? 'Apagado (kill switch)' : proxyOk ? 'Funcionando' : 'Con problemas'
          }
          tone={proxyOk ? 'ok' : 'bad'}
        />
        <Stat
          label="Última meta publicada"
          value={meta ? `Parche ${meta.patch}` : '—'}
          hint={meta ? `${total} partidas · ${fmtDate(Date.parse(meta.at))}` : 'Sin datos'}
        />
        <Stat
          label="Última versión"
          value={latest?.version ?? '—'}
          hint={latest?.pub_date ? fmtDate(Date.parse(latest.pub_date)) : undefined}
        />
        <Stat label="Tickets abiertos" value={open} tone={open > 0 ? 'bad' : 'ok'} />
      </div>
    </div>
  );
}
