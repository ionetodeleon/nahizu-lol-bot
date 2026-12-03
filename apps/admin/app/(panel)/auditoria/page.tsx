import { Suspense } from 'react';
import { Card, CardSkeleton, Empty, fmtDate, Notice } from '@/components/ui';
import { kvCtx } from '@/lib/cached';
import { loadAudit } from '@/lib/data';

export default function Auditoria() {
  const r = kvCtx();
  if ('error' in r) return <Notice>{r.error}</Notice>;
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Auditoría</h1>
      <Suspense fallback={<CardSkeleton rows={8} />}>
        <Rows kv={r.c.kv} />
      </Suspense>
    </div>
  );
}

async function Rows({ kv }: { kv: Parameters<typeof loadAudit>[0] }) {
  const rows = await loadAudit(kv);
  return (
    <>
      <Card>
        {rows.length === 0 ? (
          <Empty>Todavía no hay acciones registradas.</Empty>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-dim">
              <tr>
                <th className="py-1">Cuándo</th>
                <th>Quién</th>
                <th>Qué</th>
                <th>Detalle</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={`${r.at}${r.action}${r.detail}`}
                  className="border-t border-line align-top"
                >
                  <td className="num py-1.5 pr-3 text-xs text-dim">{fmtDate(r.at)}</td>
                  <td className="pr-3">{r.who}</td>
                  <td className="pr-3 font-mono text-xs">{r.action}</td>
                  <td className="break-words text-dim">{r.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
