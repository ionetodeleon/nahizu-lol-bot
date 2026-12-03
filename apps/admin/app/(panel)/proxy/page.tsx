import { ConfirmForm } from '@/components/ConfirmForm';
import { Badge, Card, Empty, fmtDate, Meter, Notice } from '@/components/ui';
import { killSwitchAction } from '@/lib/actions';
import { ctx } from '@/lib/ctx';
import { loadProxy } from '@/lib/data';
import { env } from '@/lib/env';

export default async function ProxyPage() {
  let c;
  try {
    c = ctx();
  } catch (e) {
    return <Notice>{(e as Error).message}</Notice>;
  }
  const [p, health] = await Promise.all([
    loadProxy(c.kv, c.cfg, env.llmFreePerDay),
    fetch(`${env.proxyUrl}/api/health`, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
      .then(async (r) => ({
        status: r.status,
        body: (await r.json().catch(() => null)) as unknown,
      }))
      .catch(() => null),
  ]);
  const off = p.control.disabled === true;
  const llmPct = Math.round((p.llmToday / p.llmFreeLimit) * 100);
  const alerts = p.windows.filter((w) => w.alert);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Proxy</h1>
      {alerts.length > 0 && (
        <Notice>
          Riot cerca del límite:{' '}
          {alerts.map((a) => `${a.region} ${a.seconds}s (${a.pct}%)`).join(' · ')}
        </Notice>
      )}
      <Card
        title="Kill switch"
        right={<Badge tone={off ? 'bad' : 'ok'}>{off ? 'APAGADO' : 'Encendido'}</Badge>}
      >
        <p className="mb-3 text-sm text-dim">
          Apagado, el proxy contesta 503 a todo sin tocar Riot ni la IA. Rige en segundos, sin
          redeploy.
        </p>
        <ConfirmForm
          action={killSwitchAction}
          message={
            off ? '¿Volver a encender el proxy?' : '¿Apagar el proxy para TODOS los usuarios?'
          }
        >
          <input type="hidden" name="disabled" value={off ? 'no' : 'yes'} />
          <button
            className={`rounded-lg px-4 py-2 text-sm font-semibold ${off ? 'bg-ok text-bg' : 'bg-bad text-bg'}`}
          >
            {off ? 'Encender proxy' : 'Apagar proxy'}
          </button>
        </ConfirmForm>
      </Card>
      <Card title="/api/health">
        <pre className="overflow-x-auto text-xs text-dim">
          {health
            ? `HTTP ${health.status}\n${JSON.stringify(health.body, null, 2)}`
            : 'Sin respuesta'}
        </pre>
      </Card>
      <Card title="Límite de Riot por ventana y región">
        <div className="grid gap-3 sm:grid-cols-2">
          {p.windows.map((w) => (
            <div key={`${w.region}${w.seconds}`}>
              <div className="num mb-1 flex justify-between text-xs">
                <span>
                  {w.region} · {w.seconds}s
                </span>
                <span className={w.alert ? 'text-bad' : 'text-dim'}>
                  {w.used}/{w.limit} ({w.pct}%)
                </span>
              </div>
              <Meter pct={w.pct} label={`${w.region} ${w.seconds} segundos`} />
            </div>
          ))}
        </div>
      </Card>
      <Card title="IA (Groq) hoy">
        <div className="num mb-1 flex justify-between text-xs">
          <span>{p.llmToday} pedidos</span>
          <span className="text-dim">
            límite gratis ≈ {p.llmFreeLimit} · tope del proxy {p.llmGlobalLimit}
          </span>
        </div>
        <Meter pct={llmPct} label="Consumo de IA vs límite gratis" />
        <p className="mt-3 text-xs text-dim">
          Topes alcanzados hoy:{' '}
          {Object.entries(p.denied)
            .map(([k, v]) => `${k} ${v}`)
            .join(' · ')}
        </p>
      </Card>
      <Card title="Errores recientes (7 días)">
        {p.errors.length === 0 ? (
          <Empty>Sin errores.</Empty>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {p.errors.map((e) => (
              <li key={`${e.at}${e.message}`} className="flex gap-2">
                <span className="num shrink-0 text-xs text-dim">{fmtDate(e.at)}</span>
                <Badge>{e.scope}</Badge>
                <span className="min-w-0 break-words">{e.message}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
