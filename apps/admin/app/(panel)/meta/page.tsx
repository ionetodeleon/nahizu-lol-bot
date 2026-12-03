import { Suspense } from 'react';
import { ConfirmForm } from '@/components/ConfirmForm';
import { SubmitButton } from '@/components/SubmitButton';
import { Badge, Card, CardSkeleton, Empty, fmtDate } from '@/components/ui';
import { metaRunAction } from '@/lib/actions';
import { profileLabel } from '@/lib/names';
import { getCronLast, getMetaStatus, getRuns, kvCtx } from '@/lib/cached';

const published = (p?: string) => p === 'publicado' || p === 'si' || p === 'published';

export default function Meta() {
  const input = 'w-20 rounded-lg border border-line bg-raised px-2 py-1 text-sm';
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Meta</h1>
      <Suspense fallback={<CardSkeleton title="Última publicación" rows={6} />}>
        <Status />
      </Suspense>
      <Suspense fallback={<CardSkeleton title="Colas vistas por modo" rows={4} />}>
        <Queues />
      </Suspense>
      <Suspense fallback={<CardSkeleton title="Último disparo del cron" rows={2} />}>
        <CronLast />
      </Suspense>
      <Card title="Lanzar corrida">
        <ConfirmForm
          action={metaRunAction}
          message="¿Lanzar la corrida de meta en GitHub Actions?"
          className="flex flex-wrap items-end gap-3"
        >
          <label className="flex flex-col gap-1 text-xs text-dim">
            Minutos
            <input
              name="minutes"
              type="number"
              min={1}
              max={350}
              defaultValue={30}
              className={input}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="publish" value="yes" /> Publicar al terminar
          </label>
          <SubmitButton
            className="rounded-lg bg-accent px-4 py-1.5 text-sm font-semibold text-bg"
            pendingText="Lanzando…"
          >
            Lanzar corrida
          </SubmitButton>
        </ConfirmForm>
        <ConfirmForm
          action={metaRunAction}
          message="¿Publicar la meta ahora (corrida corta + publicación)?"
          className="mt-3"
        >
          <input type="hidden" name="minutes" value="1" />
          <input type="hidden" name="publish" value="yes" />
          <SubmitButton
            className="rounded-lg border border-line px-4 py-1.5 text-sm hover:border-accent"
            pendingText="Publicando…"
          >
            Publicar ahora
          </SubmitButton>
        </ConfirmForm>
      </Card>
      <Suspense fallback={<CardSkeleton title="Últimas corridas del workflow" rows={5} />}>
        <Runs />
      </Suspense>
    </div>
  );
}

async function Status() {
  const status = await getMetaStatus();
  return (
    <Card
      title={
        status
          ? `Parche ${status.patch} · publicada ${fmtDate(Date.parse(status.at))}`
          : 'Última publicación'
      }
    >
      {!status ? (
        <Empty>No pude leer meta-status.json.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-dim">
              <tr>
                <th className="py-1">Perfil / modo</th>
                <th>Partidas</th>
                <th>Campeones</th>
                <th>Con muestra</th>
                <th>Cobertura campeón+rol</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {status.profiles.map((p) => (
                <tr key={p.profile} className="num border-t border-line">
                  <td className="py-1.5">{profileLabel(p.profile)}</td>
                  <td>{p.matches}</td>
                  <td>{p.championsSeen}</td>
                  <td>{p.championsWithSample}</td>
                  <td>{p.groupsWithSample}</td>
                  <td>
                    <Badge
                      tone={
                        published(p.publish) ? 'ok' : p.groupsWithSample === 0 ? 'bad' : undefined
                      }
                    >
                      {p.publish ?? (p.groupsWithSample ? 'ok' : 'sin muestra')}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

const MODES = ['aram', 'mayhem', 'urf', 'arena'] as const;

/** Colas que el descubrimiento vio jugar en la última corrida, agrupadas por modo, más las que se sumaron solas y cuándo se vio cada modo. */
async function Queues() {
  const status = await getMetaStatus();
  const run = status?.lastRun;
  const seen = run?.queuesSeen ?? {};
  const rows = Object.entries(seen).sort((a, b) => b[1].n - a[1].n);
  const extra = run?.extraQueues ?? {};
  const lastSeen = run?.lastSeen ?? {};
  return (
    <Card title="Colas vistas por modo">
      {!run ? (
        <Empty>La última corrida publicada no trae colas (es anterior al descubrimiento).</Empty>
      ) : (
        <div className="flex flex-col gap-3 text-sm">
          <div className="grid gap-2 sm:grid-cols-2">
            {MODES.map((m) => (
              <div
                key={m}
                className="rounded-lg border border-line p-2"
                data-testid={`queues-${m}`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{profileLabel(m)}</span>
                  <Badge tone={lastSeen[m] ? 'ok' : 'bad'}>
                    {lastSeen[m] ? `visto ${fmtDate(lastSeen[m])}` : 'sin partidas'}
                  </Badge>
                </div>
                <div className="num mt-1 text-xs text-dim">
                  {rows.filter(([, v]) => v.profile === m).length === 0
                    ? 'Sin colas vistas en esta corrida'
                    : rows
                        .filter(([, v]) => v.profile === m)
                        .map(([q, v]) => `${q} (${v.mode}) ×${v.n}`)
                        .join(' · ')}
                  {extra[m]?.length ? ` · colas sumadas solas: ${extra[m]!.join(', ')}` : ''}
                </div>
              </div>
            ))}
          </div>
          {rows.some(([, v]) => !v.profile) && (
            <p className="text-xs text-dim">
              Otras colas vistas (sin modo de meta):{' '}
              {rows
                .filter(([, v]) => !v.profile)
                .map(([q, v]) => `${q} (${v.mode}) ×${v.n}`)
                .join(' · ')}
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

/** Último disparo externo (cron-job.org o Vercel Cron): cuándo, qué pasó y quién lo llamó. */
async function CronLast() {
  const r = kvCtx();
  const last = 'error' in r ? null : await getCronLast();
  return (
    <Card title="Último disparo del cron">
      {!last ? (
        <Empty>Todavía no hubo ningún disparo (o venció el registro de 30 días).</Empty>
      ) : (
        <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="cron-last">
          <Badge tone={last.ok ? 'ok' : 'bad'}>{last.ok ? 'OK' : 'Falló'}</Badge>
          <span className="num text-xs text-dim">{fmtDate(last.at)}</span>
          <span>{last.result}</span>
          <span className="text-dim">· lo disparó {last.by}</span>
        </div>
      )}
    </Card>
  );
}

async function Runs() {
  const runs = await getRuns('meta.yml');
  return (
    <Card title="Últimas corridas del workflow">
      {!runs ? (
        <Empty>Sin acceso a GitHub (falta GITHUB_TOKEN).</Empty>
      ) : runs.length === 0 ? (
        <Empty>Sin corridas.</Empty>
      ) : (
        <ul className="flex flex-col gap-1.5 text-sm">
          {runs.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2">
              <Badge tone={r.conclusion === 'success' ? 'ok' : r.conclusion ? 'bad' : 'accent'}>
                {r.conclusion ?? r.status}
              </Badge>
              <span className="num text-xs text-dim">{fmtDate(Date.parse(r.createdAt))}</span>
              <span>{r.event}</span>
              <a
                href={r.url}
                target="_blank"
                rel="noreferrer"
                className="text-accent hover:underline"
              >
                ver
              </a>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
