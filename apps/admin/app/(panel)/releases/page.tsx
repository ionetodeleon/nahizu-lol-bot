import { Suspense } from 'react';
import { ConfirmForm } from '@/components/ConfirmForm';
import { SubmitButton } from '@/components/SubmitButton';
import { Badge, Card, CardSkeleton, Empty, fmtDate } from '@/components/ui';
import { minVersionAction, releaseAction } from '@/lib/actions';
import { getControl, getLatest, getRuns, getVersions, kvCtx } from '@/lib/cached';

const input = 'w-28 rounded-lg border border-line bg-raised px-2 py-1 text-sm';

export default function Releases() {
  const r = kvCtx();
  const minDefault = 'error' in r ? '' : (r.c.cfg.minAppVersion ?? '');
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Releases</h1>
      <Suspense fallback={<CardSkeleton title="Última versión publicada" rows={2} />}>
        <Latest />
      </Suspense>
      <Suspense fallback={<CardSkeleton title="Versión mínima obligatoria" rows={2} />}>
        <MinVersion fallback={minDefault} />
      </Suspense>
      <Suspense fallback={<CardSkeleton title="Instalaciones por versión" rows={3} />}>
        <Versions />
      </Suspense>
      <Card title="Sacar release">
        <p className="mb-3 text-sm text-dim">
          Lanza el workflow de release con la versión que ya está en el repo (el tag tiene que
          existir en <code>docs/releases/</code>). No se pisa una versión ya publicada.
        </p>
        <ConfirmForm
          action={releaseAction}
          message="¿Lanzar el release? Genera instaladores y publica la actualización a todos."
          className="flex items-end gap-3"
        >
          <input
            name="tag"
            placeholder="v0.8.2"
            pattern="v\d+\.\d+\.\d+"
            required
            className={input}
          />
          <SubmitButton
            className="rounded-lg bg-accent px-4 py-1.5 text-sm font-semibold text-bg"
            pendingText="Lanzando…"
          >
            Sacar release
          </SubmitButton>
        </ConfirmForm>
        <Suspense fallback={<CardSkeleton rows={3} />}>
          <ReleaseRuns />
        </Suspense>
      </Card>
    </div>
  );
}

async function Latest() {
  const latest = await getLatest();
  return (
    <Card title="Última versión publicada">
      <div className="text-2xl font-semibold">{latest?.version ?? '—'}</div>
      {latest?.notes && (
        <pre className="mt-2 whitespace-pre-wrap text-xs text-dim">{latest.notes}</pre>
      )}
    </Card>
  );
}

async function MinVersion({ fallback }: { fallback: string }) {
  const control = await getControl();
  const min = control.minVersion === undefined ? fallback : (control.minVersion ?? '');
  return (
    <Card title="Versión mínima obligatoria">
      <p className="mb-3 text-sm text-dim">
        Las apps por debajo ven «Actualizá para seguir usando Nahizu Sensei». Vacío = sin mínimo.
        Actual: <strong className="text-ink">{min || 'ninguna'}</strong>
      </p>
      <ConfirmForm
        action={minVersionAction}
        message="¿Cambiar la versión mínima? Las apps más viejas se bloquean."
        className="flex items-end gap-3"
      >
        <input name="version" defaultValue={min} placeholder="0.8.1" className={input} />
        <SubmitButton
          className="rounded-lg bg-accent px-4 py-1.5 text-sm font-semibold text-bg"
          pendingText="Guardando…"
        >
          Guardar
        </SubmitButton>
      </ConfirmForm>
    </Card>
  );
}

async function Versions() {
  const versions = await getVersions();
  const total = versions.reduce((a, v) => a + v.installs, 0) || 1;
  return (
    <Card title="Instalaciones por versión">
      {versions.length === 0 ? (
        <Empty>Aún no hay instalaciones registradas.</Empty>
      ) : (
        <ul className="flex flex-col gap-2">
          {versions.map((v) => (
            <li key={v.version} className="num flex items-center gap-3 text-sm">
              <span className="w-16 font-mono">{v.version}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-raised">
                <div
                  className="h-full bg-accent"
                  style={{ width: `${(v.installs / total) * 100}%` }}
                />
              </div>
              <span className="w-8 text-right">{v.installs}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

async function ReleaseRuns() {
  const runs = await getRuns('release.yml');
  if (!runs) return null;
  return (
    <ul className="mt-3 flex flex-col gap-1 text-sm">
      {runs.slice(0, 5).map((r) => (
        <li key={r.id} className="flex items-center gap-2">
          <Badge tone={r.conclusion === 'success' ? 'ok' : r.conclusion ? 'bad' : 'accent'}>
            {r.conclusion ?? r.status}
          </Badge>
          <span className="num text-xs text-dim">{fmtDate(Date.parse(r.createdAt))}</span>
          <a href={r.url} target="_blank" rel="noreferrer" className="text-accent hover:underline">
            ver
          </a>
        </li>
      ))}
    </ul>
  );
}
