import { Suspense } from 'react';
import { BarChart, Card, CardSkeleton, Empty, Notice, Stat, StatSkeleton } from '@/components/ui';
import { getMetrics, kvCtx } from '@/lib/cached';

const List = ({ rows }: { rows: Array<[string, number]> }) =>
  rows.length === 0 ? (
    <Empty>Sin datos todavía.</Empty>
  ) : (
    <ul className="flex flex-col gap-1 text-sm">
      {rows.map(([k, v]) => (
        <li key={k} className="num flex justify-between">
          <span>{k}</span>
          <span className="text-dim">{v}</span>
        </li>
      ))}
    </ul>
  );

export default function Metricas() {
  const r = kvCtx();
  if ('error' in r) return <Notice>{r.error}</Notice>;
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Métricas anónimas</h1>
      <p className="text-sm text-dim">
        Solo contadores: sin Riot ID ni datos personales. Los campeones aparecen por id.
      </p>
      <Suspense
        fallback={
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              <StatSkeleton label="Activos hoy" />
              <StatSkeleton label="Activos en 7 días" />
              <StatSkeleton label="Partidas (14 días)" />
            </div>
            <CardSkeleton title="Usuarios activos por día" rows={4} />
            <CardSkeleton title="Partidas analizadas por día" rows={4} />
          </>
        }
      >
        <Body />
      </Suspense>
    </div>
  );
}

async function Body() {
  const m = await getMetrics(14);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Activos hoy" value={m.today.active} />
        <Stat label="Activos en 7 días" value={m.weekly} />
        <Stat label="Partidas (14 días)" value={m.days.reduce((a, d) => a + d.games, 0)} />
      </div>
      <Card title="Usuarios activos por día">
        <BarChart
          points={m.days.map((d) => ({ day: d.day, value: d.active }))}
          label="Usuarios activos por día"
        />
      </Card>
      <Card title="Partidas analizadas por día">
        <BarChart
          points={m.days.map((d) => ({ day: d.day, value: d.games }))}
          label="Partidas analizadas por día"
        />
      </Card>
      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Modos">
          <List rows={m.top.modes} />
        </Card>
        <Card title="Campeones (id)">
          <List rows={m.top.champions} />
        </Card>
        <Card title="Funciones">
          <List rows={m.top.features} />
        </Card>
      </div>
    </>
  );
}
