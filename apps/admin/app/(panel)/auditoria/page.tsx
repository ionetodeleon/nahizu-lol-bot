import { Card, Empty, fmtDate } from '@/components/ui';
import { ctx } from '@/lib/ctx';
import { loadAudit } from '@/lib/data';

export default async function Auditoria() {
  const rows = await loadAudit(ctx().kv);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Auditoría</h1>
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
    </div>
  );
}
