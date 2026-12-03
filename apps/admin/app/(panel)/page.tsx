import { Suspense } from 'react';
import { fmtDate, Notice, Stat, StatSkeleton } from '@/components/ui';
import {
  getControl,
  getHealth,
  getLatest,
  getMetaStatus,
  getMetrics,
  getTickets,
  kvCtx,
} from '@/lib/cached';
import { count } from '@/lib/plural';

/** Cada tarjeta carga por su cuenta (streaming): el título y el resto aparecen apenas llega su dato. */
export default function Inicio() {
  const r = kvCtx();
  if ('error' in r) return <Notice>{r.error}</Notice>;
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Inicio</h1>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Suspense fallback={<StatSkeleton label="Usuarios activos hoy" />}>
          <ActiveToday />
        </Suspense>
        <Suspense fallback={<StatSkeleton label="Partidas analizadas hoy" />}>
          <GamesToday />
        </Suspense>
        <Suspense fallback={<StatSkeleton label="Estado del proxy" />}>
          <ProxyState />
        </Suspense>
        <Suspense fallback={<StatSkeleton label="Última meta publicada" />}>
          <LastMeta />
        </Suspense>
        <Suspense fallback={<StatSkeleton label="Última versión" />}>
          <LastVersion />
        </Suspense>
        <Suspense fallback={<StatSkeleton label="Tickets abiertos" />}>
          <OpenTickets />
        </Suspense>
      </div>
    </div>
  );
}

async function ActiveToday() {
  const m = await getMetrics(7);
  return (
    <Stat label="Usuarios activos hoy" value={m.today.active} hint={`${m.weekly} en 7 días`} />
  );
}
async function GamesToday() {
  const m = await getMetrics(7);
  return <Stat label="Partidas analizadas hoy" value={m.today.counters['game:analyzed'] ?? 0} />;
}
async function ProxyState() {
  const [control, health] = await Promise.all([getControl(), getHealth()]);
  const ok = health?.status === 200 && !control.disabled;
  return (
    <Stat
      label="Estado del proxy"
      value={control.disabled ? 'Apagado (kill switch)' : ok ? 'Funcionando' : 'Con problemas'}
      tone={ok ? 'ok' : 'bad'}
    />
  );
}
async function LastMeta() {
  const meta = await getMetaStatus();
  const total = meta?.profiles.reduce((a, p) => a + p.matches, 0) ?? 0;
  return (
    <Stat
      label="Última meta publicada"
      value={meta ? `Parche ${meta.patch}` : '—'}
      hint={
        meta
          ? `${count(total, 'partida', 'partidas')} · ${fmtDate(Date.parse(meta.at))}`
          : 'Sin datos'
      }
    />
  );
}
async function LastVersion() {
  const latest = await getLatest();
  return (
    <Stat
      label="Última versión"
      value={latest?.version ?? '—'}
      hint={latest?.pub_date ? fmtDate(Date.parse(latest.pub_date)) : undefined}
    />
  );
}
async function OpenTickets() {
  const open = (await getTickets()).filter((t) => t.status === 'abierto').length;
  return <Stat label="Tickets abiertos" value={open} tone={open > 0 ? 'bad' : 'ok'} />;
}
