import { Suspense } from 'react';
import { ConfirmForm } from '@/components/ConfirmForm';
import { SubmitButton } from '@/components/SubmitButton';
import { Badge, Card, CardSkeleton, Empty, fmtDate, Meter, Notice } from '@/components/ui';
import { killSwitchAction } from '@/lib/actions';
import { getControl, getHealth, getProxy, kvCtx } from '@/lib/cached';
import { count } from '@/lib/plural';

export default function ProxyPage() {
  const r = kvCtx();
  if ('error' in r) return <Notice>{r.error}</Notice>;
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Proxy</h1>
      <Suspense fallback={null}>
        <Alerts />
      </Suspense>
      <Suspense fallback={<CardSkeleton title="Kill switch" rows={2} />}>
        <KillSwitch />
      </Suspense>
      <Suspense fallback={<CardSkeleton title="/api/health" rows={3} />}>
        <Health />
      </Suspense>
      <Suspense fallback={<CardSkeleton title="Límite de Riot por ventana y región" rows={4} />}>
        <Windows />
      </Suspense>
      <Suspense fallback={<CardSkeleton title="IA (Groq) hoy" rows={3} />}>
        <Llm />
      </Suspense>
      <Suspense fallback={<CardSkeleton title="Errores recientes (7 días)" rows={4} />}>
        <Errors />
      </Suspense>
    </div>
  );
}

async function Alerts() {
  const alerts = (await getProxy()).windows.filter((w) => w.alert);
  if (alerts.length === 0) return null;
  return (
    <Notice>
      Riot cerca del límite:{' '}
      {alerts.map((a) => `${a.region} ${a.seconds}s (${a.pct}%)`).join(' · ')}
    </Notice>
  );
}

async function KillSwitch() {
  const off = (await getControl()).disabled === true;
  return (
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
        message={off ? '¿Volver a encender el proxy?' : '¿Apagar el proxy para TODOS los usuarios?'}
      >
        <input type="hidden" name="disabled" value={off ? 'no' : 'yes'} />
        <SubmitButton
          className={`rounded-lg px-4 py-2 text-sm font-semibold ${off ? 'bg-ok text-bg' : 'bg-bad text-bg'}`}
          pendingText={off ? 'Encendiendo…' : 'Apagando…'}
        >
          {off ? 'Encender proxy' : 'Apagar proxy'}
        </SubmitButton>
      </ConfirmForm>
    </Card>
  );
}

async function Health() {
  const health = await getHealth();
  return (
    <Card title="/api/health">
      <pre className="overflow-x-auto text-xs text-dim">
        {health
          ? `HTTP ${health.status}\n${JSON.stringify(health.body, null, 2)}`
          : 'Sin respuesta'}
      </pre>
    </Card>
  );
}

async function Windows() {
  const p = await getProxy();
  return (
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
            <Meter pct={w.pct} label={`${w.region} ${count(w.seconds, 'segundo', 'segundos')}`} />
          </div>
        ))}
      </div>
    </Card>
  );
}

async function Llm() {
  const p = await getProxy();
  const llmPct = Math.round((p.llmToday / p.llmFreeLimit) * 100);
  return (
    <Card title="IA (Groq) hoy">
      <div className="num mb-1 flex justify-between text-xs">
        <span>{count(p.llmToday, 'pedido', 'pedidos')}</span>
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
  );
}

async function Errors() {
  const { errors } = await getProxy();
  return (
    <Card title="Errores recientes (7 días)">
      {errors.length === 0 ? (
        <Empty>Sin errores.</Empty>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {errors.map((e) => (
            <li key={`${e.at}${e.message}`} className="flex gap-2">
              <span className="num shrink-0 text-xs text-dim">{fmtDate(e.at)}</span>
              <Badge>{e.scope}</Badge>
              <span className="min-w-0 break-words">{e.message}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
