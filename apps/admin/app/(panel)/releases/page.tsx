import { ConfirmForm } from '@/components/ConfirmForm';
import { Badge, Card, Empty, fmtDate } from '@/components/ui';
import { minVersionAction, releaseAction } from '@/lib/actions';
import { ctx } from '@/lib/ctx';
import { loadVersions } from '@/lib/data';
import { listRuns, releaseJson } from '@/lib/github';
import { readControl } from '../../../../proxy/src/control.js';

export default async function Releases() {
  const c = ctx();
  const [latest, versions, control, runs] = await Promise.all([
    releaseJson<{ version: string; notes?: string }>('latest', 'latest.json'),
    loadVersions(c.kv),
    readControl(c.kv),
    listRuns('release.yml').catch(() => null),
  ]);
  const min =
    control.minVersion === undefined ? (c.cfg.minAppVersion ?? '') : (control.minVersion ?? '');
  const total = versions.reduce((a, v) => a + v.installs, 0) || 1;
  const input = 'w-28 rounded-lg border border-line bg-raised px-2 py-1 text-sm';
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Releases</h1>
      <Card title="Última versión publicada">
        <div className="text-2xl font-semibold">{latest?.version ?? '—'}</div>
        {latest?.notes && (
          <pre className="mt-2 whitespace-pre-wrap text-xs text-dim">{latest.notes}</pre>
        )}
      </Card>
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
          <button className="rounded-lg bg-accent px-4 py-1.5 text-sm font-semibold text-bg">
            Guardar
          </button>
        </ConfirmForm>
      </Card>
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
          <button className="rounded-lg bg-accent px-4 py-1.5 text-sm font-semibold text-bg">
            Sacar release
          </button>
        </ConfirmForm>
        {runs && (
          <ul className="mt-3 flex flex-col gap-1 text-sm">
            {runs.slice(0, 5).map((r) => (
              <li key={r.id} className="flex items-center gap-2">
                <Badge tone={r.conclusion === 'success' ? 'ok' : r.conclusion ? 'bad' : 'accent'}>
                  {r.conclusion ?? r.status}
                </Badge>
                <span className="num text-xs text-dim">{fmtDate(Date.parse(r.createdAt))}</span>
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
    </div>
  );
}
