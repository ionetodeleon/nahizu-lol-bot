import { ConfirmForm } from '@/components/ConfirmForm';
import { Badge, Card, Empty, fmtDate } from '@/components/ui';
import { metaRunAction } from '@/lib/actions';
import { listRuns } from '@/lib/github';
import { releaseJson } from '@/lib/github';

interface Profile {
  profile: string;
  matches: number;
  championsSeen: number;
  championsWithSample: number;
  groupsWithSample: number;
  publish?: string;
}
interface MetaStatus {
  patch: string;
  at: string;
  minSample: number;
  profiles: Profile[];
  lastRun?: Record<string, unknown> | null;
}

export default async function Meta() {
  const [status, runs] = await Promise.all([
    releaseJson<MetaStatus>('meta', 'meta-status.json'),
    listRuns('meta.yml').catch(() => null),
  ]);
  const input = 'w-20 rounded-lg border border-line bg-raised px-2 py-1 text-sm';
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Meta</h1>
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
                    <td className="py-1.5">{p.profile}</td>
                    <td>{p.matches}</td>
                    <td>{p.championsSeen}</td>
                    <td>{p.championsWithSample}</td>
                    <td>{p.groupsWithSample}</td>
                    <td>
                      <Badge
                        tone={
                          p.publish === 'si' || p.publish === 'published'
                            ? 'ok'
                            : p.groupsWithSample === 0
                              ? 'bad'
                              : undefined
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
          <button className="rounded-lg bg-accent px-4 py-1.5 text-sm font-semibold text-bg">
            Lanzar corrida
          </button>
        </ConfirmForm>
        <ConfirmForm
          action={metaRunAction}
          message="¿Publicar la meta ahora (corrida corta + publicación)?"
          className="mt-3"
        >
          <input type="hidden" name="minutes" value="1" />
          <input type="hidden" name="publish" value="yes" />
          <button className="rounded-lg border border-line px-4 py-1.5 text-sm hover:border-accent">
            Publicar ahora
          </button>
        </ConfirmForm>
      </Card>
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
    </div>
  );
}
