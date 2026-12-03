import { Suspense } from 'react';
import { ConfirmForm } from '@/components/ConfirmForm';
import { SubmitButton } from '@/components/SubmitButton';
import { Badge, Card, CardSkeleton, Empty, fmtDate, Notice } from '@/components/ui';
import { deleteTicketAction, ticketAction } from '@/lib/actions';
import { getTickets, kvCtx } from '@/lib/cached';
import { FEEDBACK_STATES } from '../../../../proxy/src/feedback.js';

export default async function Feedback({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string }>;
}) {
  const { estado } = await searchParams;
  const r = kvCtx();
  if ('error' in r) return <Notice>{r.error}</Notice>;
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Feedback</h1>
      <Suspense key={estado ?? ''} fallback={<CardSkeleton rows={4} />}>
        <Tickets estado={estado} />
      </Suspense>
    </div>
  );
}

async function Tickets({ estado }: { estado: string | undefined }) {
  const all = await getTickets();
  const tickets = estado ? all.filter((t) => t.status === estado) : all;
  return (
    <>
      <div className="flex gap-2 text-sm">
        {[['', 'Todos'], ...FEEDBACK_STATES.map((s) => [s, s])].map(([v, l]) => (
          <a
            key={v}
            href={v ? `?estado=${encodeURIComponent(v!)}` : '?'}
            className={`rounded-lg border px-3 py-1 ${(estado ?? '') === v ? 'border-accent text-accent' : 'border-line text-dim'}`}
          >
            {l} {v ? all.filter((t) => t.status === v).length : all.length}
          </a>
        ))}
      </div>
      {tickets.length === 0 && <Empty>No hay tickets.</Empty>}
      {tickets.map((t) => (
        <Card key={t.id}>
          <div className="flex flex-wrap items-center gap-2 text-xs text-dim">
            <Badge
              tone={t.status === 'abierto' ? 'bad' : t.status === 'en curso' ? 'accent' : 'ok'}
            >
              {t.status}
            </Badge>
            <Badge>{t.category}</Badge>
            <span>{fmtDate(t.at)}</span>
            <span>de {t.from}</span>
            {t.appVersion && <span>v{t.appVersion}</span>}
          </div>
          <p className="mt-2 whitespace-pre-wrap text-sm">{t.text}</p>
          {t.hasScreenshot && (
            <a href={`/api/shot/${t.id}`} target="_blank" rel="noreferrer">
              <img
                src={`/api/shot/${t.id}`}
                alt="Captura del reporte"
                className="mt-2 max-h-48 rounded-lg border border-line"
              />
            </a>
          )}
          {(t.state || t.log) && (
            <details className="mt-2 text-xs text-dim">
              <summary className="cursor-pointer">Estado y log</summary>
              {t.state && <pre className="mt-1 overflow-x-auto">{t.state}</pre>}
              {t.log && <pre className="mt-1 max-h-64 overflow-auto">{t.log}</pre>}
            </details>
          )}
          <form action={ticketAction} className="mt-3 flex flex-wrap items-end gap-2 text-xs">
            <input type="hidden" name="id" value={t.id} />
            <select
              name="status"
              defaultValue={t.status}
              className="rounded-lg border border-line bg-raised px-2 py-1"
            >
              {FEEDBACK_STATES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <input
              name="note"
              defaultValue={t.note ?? ''}
              placeholder="Nota interna"
              className="min-w-48 flex-1 rounded-lg border border-line bg-raised px-2 py-1"
            />
            <SubmitButton
              className="rounded-lg border border-line px-3 py-1 hover:border-accent"
              pendingText="Guardando…"
            >
              Guardar
            </SubmitButton>
          </form>
          <ConfirmForm
            action={deleteTicketAction}
            message="¿Borrar este ticket y su captura?"
            className="mt-2"
          >
            <input type="hidden" name="id" value={t.id} />
            <SubmitButton className="text-xs text-bad hover:underline" pendingText="Borrando…">
              Borrar
            </SubmitButton>
          </ConfirmForm>
        </Card>
      ))}
    </>
  );
}
