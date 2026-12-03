import { Suspense } from 'react';
import { ConfirmForm } from '@/components/ConfirmForm';
import { CreateInvite } from '@/components/CreateInvite';
import { SubmitButton } from '@/components/SubmitButton';
import { BarChart, Badge, Card, CardSkeleton, Empty, fmtDate, Notice } from '@/components/ui';
import { editQuotaAction, revokeInviteAction } from '@/lib/actions';
import { ctx } from '@/lib/ctx';
import { loadInvites } from '@/lib/data';

const tone = (s: string) => (s === 'activo' ? 'ok' : s === 'sin usar' ? 'accent' : 'bad');
const input = 'w-20 rounded-lg border border-line bg-raised px-2 py-1 text-xs';

export default function Codigos() {
  try {
    ctx();
  } catch (e) {
    return <Notice>{(e as Error).message}</Notice>;
  }
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Códigos de invitación</h1>
      <Card title="Crear código">
        <CreateInvite />
      </Card>
      <Suspense
        fallback={
          <>
            <CardSkeleton rows={3} />
            <CardSkeleton rows={3} />
          </>
        }
      >
        <List />
      </Suspense>
    </div>
  );
}

async function List() {
  const c = ctx();
  const invites = await loadInvites(c.kv, c.cfg);
  return (
    <>
      {invites.length === 0 && <Empty>Todavía no hay códigos.</Empty>}
      {invites.map((i) => (
        <Card key={i.code}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold">{i.name}</span>
                <Badge tone={tone(i.status)}>{i.status}</Badge>
              </div>
              <div className="num mt-1 font-mono text-xs text-dim">{i.code}</div>
              <div className="mt-1 text-xs text-dim">
                Versión: {i.versions.join(', ') || '—'} · Instalaciones {i.installs} · Último uso{' '}
                {fmtDate(i.lastUsedAt)}
                {i.expiresAt ? ` · Vence ${fmtDate(i.expiresAt)}` : ''}
              </div>
              <div className="num mt-1 text-xs">
                Hoy: IA {i.llmToday}/{i.llmPerDay ?? c.cfg.defaultLlmPerDay} · Riot {i.riotToday}{' '}
                (tope {i.riotPerMin ?? c.cfg.defaultRiotPerMin}/min)
              </div>
            </div>
            <div className="grid w-full max-w-xs grid-cols-2 gap-3">
              <div>
                <div className="text-xs text-dim">Pedidos IA (7 días)</div>
                <BarChart points={i.llmSeries} label={`Pedidos de IA de ${i.name}`} />
              </div>
              <div>
                <div className="text-xs text-dim">Pedidos Riot (7 días)</div>
                <BarChart points={i.riotSeries} label={`Pedidos de Riot de ${i.name}`} />
              </div>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-4 border-t border-line pt-3">
            <form
              action={editQuotaAction}
              className="flex flex-wrap items-end gap-2 text-xs text-dim"
            >
              <input type="hidden" name="code" value={i.code} />
              <label className="flex flex-col gap-1">
                IA/día
                <input
                  name="llmPerDay"
                  type="number"
                  min={0}
                  defaultValue={i.llmPerDay ?? ''}
                  placeholder="por defecto"
                  className={input}
                />
              </label>
              <label className="flex flex-col gap-1">
                Riot/min
                <input
                  name="riotPerMin"
                  type="number"
                  min={0}
                  defaultValue={i.riotPerMin ?? ''}
                  placeholder="por defecto"
                  className={input}
                />
              </label>
              <SubmitButton
                className="rounded-lg border border-line px-3 py-1 hover:border-accent"
                pendingText="Guardando…"
              >
                Guardar cuotas
              </SubmitButton>
            </form>
            {i.status !== 'revocado' && (
              <ConfirmForm
                action={revokeInviteAction}
                message={`¿Revocar el código de ${i.name}? Su app va a dejar de funcionar.`}
              >
                <input type="hidden" name="code" value={i.code} />
                <SubmitButton
                  className="rounded-lg border border-bad/50 px-3 py-1 text-xs text-bad hover:bg-bad/10"
                  pendingText="Revocando…"
                >
                  Revocar
                </SubmitButton>
              </ConfirmForm>
            )}
          </div>
        </Card>
      ))}
    </>
  );
}
